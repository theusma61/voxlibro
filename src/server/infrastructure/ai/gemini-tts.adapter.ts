import { ProviderError } from '../../../shared/domain/errors.js';
import {
  DEFAULT_GEMINI_TTS_MODEL,
  migrateLegacyGeminiModel,
} from '../../../shared/domain/settings.js';
import { encodePcmToWav } from '../../application/services/wav-encoder.js';
import type {
  ITtsSynthesizerPort,
  SynthesizeSpeechRequest,
  SynthesizeSpeechResult,
} from '../../domain/ports/tts-synthesizer.port.js';
import { extractErrorMessage } from './gemini-director.adapter.js';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

const FALLBACK_TTS_MODELS = [
  'gemini-3.8-flash-tts',
  'gemini-3.8-flash-lite-tts',
] as const;

export interface GeminiTtsRequestBody {
  contents: Array<{
    role: 'user';
    parts: Array<{
      text: string;
      speechMetadata?: {
        style: string;
      };
    }>;
  }>;
  generationConfig: {
    responseModalities: ['AUDIO'];
    responseFormat?: Array<{
      audio: {
        mimeType: 'AUDIO_MP3' | 'AUDIO_WAV';
      };
    }>;
    speechConfig: {
      voiceConfig: {
        prebuiltVoiceConfig: {
          voiceName: string;
        };
      };
    };
  };
}

export interface BuildTtsBodyOptions {
  includeSpeechMetadata?: boolean;
  preferCompressedMp3?: boolean;
}

/**
 * Builds the Gemini 3.8 TTS request body.
 * - `parts[0].text` ALWAYS contains only the verbatim book text so instructions are never spoken aloud.
 * - Emotional direction and pacing live strictly inside `parts[0].speechMetadata.style`.
 * - Requests compressed AUDIO_MP3 (~3x smaller than WAV) for fast mobile streaming and prefetching.
 */
export function buildGeminiTtsRequestBody(
  request: SynthesizeSpeechRequest,
  options: BuildTtsBodyOptions = {}
): GeminiTtsRequestBody {
  const includeSpeechMetadata = options.includeSpeechMetadata ?? true;
  const preferCompressedMp3 = options.preferCompressedMp3 ?? true;

  const styleParts: string[] = [];
  if (request.globalStyle?.trim()) {
    styleParts.push(request.globalStyle.trim());
  }
  if (request.styleHint?.trim()) {
    styleParts.push(request.styleHint.trim());
  }
  if (request.speaker === 'dialogue') {
    styleParts.push('Interprete como fala direta de personagem com entonação natural.');
  }
  const combinedStyle = styleParts.join(' ').trim().slice(0, 420);

  return {
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: request.text.trim(),
            ...(includeSpeechMetadata && combinedStyle
              ? { speechMetadata: { style: combinedStyle } }
              : {}),
          },
        ],
      },
    ],
    generationConfig: {
      responseModalities: ['AUDIO'],
      ...(preferCompressedMp3
        ? { responseFormat: [{ audio: { mimeType: 'AUDIO_MP3' } }] }
        : {}),
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName: request.voiceName || 'Aoede',
          },
        },
      },
    },
  };
}

export class GeminiTtsAdapter implements ITtsSynthesizerPort {
  public readonly providerName = 'gemini';

  constructor(private readonly apiKey: string) {}

  public async synthesize(request: SynthesizeSpeechRequest): Promise<SynthesizeSpeechResult> {
    const modelsToTry = this.buildModelFallbackOrder(request.model);
    let lastError: ProviderError | null = null;

    for (const model of modelsToTry) {
      let includeSpeechMetadata = true;
      let preferCompressedMp3 = true;

      let response = await this.postGenerateContent(
        model,
        buildGeminiTtsRequestBody(request, { includeSpeechMetadata, preferCompressedMp3 })
      );

      // Progressive 400 fallback if a specific model variant rejects responseFormat or speechMetadata
      for (let retry = 0; retry < 2 && response.status === 400; retry += 1) {
        const errBody = await response.text().catch(() => '');
        let adjusted = false;
        if (preferCompressedMp3 && /responseFormat|response_format|AUDIO_MP3/i.test(errBody)) {
          preferCompressedMp3 = false;
          adjusted = true;
        }
        if (includeSpeechMetadata && /speechMetadata|speech_metadata/i.test(errBody)) {
          includeSpeechMetadata = false;
          adjusted = true;
        }
        if (!adjusted) {
          throw new ProviderError(
            `Gemini TTS retornou erro (400): ${extractErrorMessage(errBody)}`,
            502,
            false
          );
        }
        response = await this.postGenerateContent(
          model,
          buildGeminiTtsRequestBody(request, { includeSpeechMetadata, preferCompressedMp3 })
        );
      }

      if (response.status === 404) {
        const errBody = await response.text().catch(() => '');
        lastError = new ProviderError(
          `Modelo TTS "${model}" indisponível (${extractErrorMessage(errBody)}).`,
          404,
          false
        );
        continue;
      }

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        const isQuota = response.status === 429;
        throw new ProviderError(
          isQuota
            ? 'Limite temporário da API do Gemini atingido. Aguarde alguns segundos e tente novamente.'
            : `Gemini TTS retornou erro (${response.status}): ${extractErrorMessage(errBody)}`,
          isQuota ? 429 : 502,
          isQuota || response.status >= 500
        );
      }

      const payload = (await response.json()) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{
              inlineData?: { mimeType?: string; data?: string };
            }>;
          };
        }>;
      };

      const audioPart = payload.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
      if (!audioPart?.inlineData?.data) {
        throw new ProviderError(
          'O Gemini não retornou áudio para este trecho. Tente novamente ou troque o modelo TTS.',
          502,
          true
        );
      }

      const rawBytes = Buffer.from(audioPart.inlineData.data, 'base64');
      const mime = (audioPart.inlineData.mimeType ?? 'audio/L16;codec=pcm;rate=24000').toLowerCase();
      const sampleRate = parseSampleRate(mime) ?? 24000;

      const hasRiffHeader =
        rawBytes.length >= 12 &&
        rawBytes.toString('ascii', 0, 4) === 'RIFF' &&
        rawBytes.toString('ascii', 8, 12) === 'WAVE';

      if (
        hasRiffHeader ||
        mime.includes('wav') ||
        mime.includes('mpeg') ||
        mime.includes('mp3') ||
        mime.includes('ogg')
      ) {
        return {
          audioBuffer: rawBytes,
          mimeType: hasRiffHeader ? 'audio/wav' : mime.split(';')[0],
          sampleRate,
          resolvedModel: model,
        };
      }

      const wavBuffer = encodePcmToWav(rawBytes, { sampleRate, channels: 1, bitsPerSample: 16 });
      return {
        audioBuffer: wavBuffer,
        mimeType: 'audio/wav',
        sampleRate,
        resolvedModel: model,
      };
    }

    throw (
      lastError ??
      new ProviderError('Nenhum modelo Gemini TTS disponível respondeu. Verifique sua chave da API.', 502, false)
    );
  }

  public async testConnection(
    model: string,
    voiceName: string
  ): Promise<{ ok: boolean; detail: string }> {
    try {
      const result = await this.synthesize({
        text: 'Olá! Sua voz de narração está pronta para leitura.',
        voiceName: voiceName || 'Aoede',
        model: model || DEFAULT_GEMINI_TTS_MODEL,
        language: 'pt-BR',
        styleHint: 'Tom acolhedor e natural.',
      });
      return {
        ok: true,
        detail: `Áudio gerado com sucesso via ${result.resolvedModel} (${result.mimeType}, ${Math.round(result.audioBuffer.length / 1024)} KB).`,
      };
    } catch (error) {
      return {
        ok: false,
        detail: error instanceof Error ? error.message : 'Falha ao testar Gemini TTS.',
      };
    }
  }

  private postGenerateContent(model: string, body: GeminiTtsRequestBody): Promise<Response> {
    return fetch(`${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': this.apiKey,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(55_000),
    });
  }

  private buildModelFallbackOrder(requestedModel?: string): string[] {
    const migrated = migrateLegacyGeminiModel('tts', requestedModel || DEFAULT_GEMINI_TTS_MODEL);
    const ordered: string[] = [migrated];
    for (const candidate of FALLBACK_TTS_MODELS) {
      if (!ordered.includes(candidate)) ordered.push(candidate);
    }
    return ordered;
  }
}

function parseSampleRate(mime: string): number | null {
  const match = mime.match(/rate=(\d+)/i);
  if (!match) return null;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) && parsed >= 8000 && parsed <= 96000 ? parsed : null;
}
