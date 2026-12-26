import { ProviderError } from '../../../shared/domain/errors.js';
import { assertSafeExternalUrl } from '../../../shared/validation/schemas.js';
import type {
  ITtsSynthesizerPort,
  SynthesizeSpeechRequest,
  SynthesizeSpeechResult,
} from '../../domain/ports/tts-synthesizer.port.js';
import { extractErrorMessage } from './gemini-director.adapter.js';

/**
 * OpenAI-compatible TTS adapter (/v1/audio/speech).
 * Connects to self-hosted VoiceStudio, Kokoro-FastAPI, Orpheus-FastAPI, or OpenAI TTS.
 */
export class OpenAiCompatibleTtsAdapter implements ITtsSynthesizerPort {
  public readonly providerName = 'openai-compatible';
  private readonly baseUrl: string;

  constructor(baseUrl: string, private readonly apiKey?: string) {
    this.baseUrl = assertSafeExternalUrl(baseUrl, 'URL do servidor TTS');
  }

  public async synthesize(request: SynthesizeSpeechRequest): Promise<SynthesizeSpeechResult> {
    const endpoint = this.baseUrl.endsWith('/audio/speech')
      ? this.baseUrl
      : `${this.baseUrl}/audio/speech`;

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.apiKey) {
      headers.Authorization = `Bearer ${this.apiKey}`;
    }

    const instructions = [request.globalStyle, request.styleHint].filter(Boolean).join(' ').trim();

    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: request.model || 'kokoro',
          voice: request.voiceName || 'pf_dora',
          input: request.text,
          response_format: 'wav',
          speed: request.speed ?? 1.0,
          ...(instructions ? { instructions } : {}),
        }),
        signal: AbortSignal.timeout(60_000),
      });
    } catch {
      throw new ProviderError(
        `Não foi possível conectar ao servidor TTS em ${endpoint}. Em ambiente hospedado, use uma URL acessível por túnel HTTPS ou alterne para Gemini.`,
        502,
        true
      );
    }

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      throw new ProviderError(
        `Servidor TTS retornou erro (${response.status}): ${extractErrorMessage(errBody)}`,
        response.status === 429 ? 429 : 502,
        response.status === 429 || response.status >= 500
      );
    }

    const arrayBuffer = await response.arrayBuffer();
    const audioBuffer = Buffer.from(arrayBuffer);
    const mimeType = response.headers.get('content-type')?.split(';')[0] || 'audio/wav';

    return {
      audioBuffer,
      mimeType,
      sampleRate: 24000,
      resolvedModel: request.model || 'custom-tts',
    };
  }

  public async testConnection(
    model: string,
    voiceName: string
  ): Promise<{ ok: boolean; detail: string }> {
    try {
      const result = await this.synthesize({
        text: 'Teste de voz concluído com sucesso.',
        voiceName: voiceName || 'pf_dora',
        model: model || 'kokoro',
        language: 'pt-BR',
      });
      return {
        ok: true,
        detail: `Servidor TTS respondeu (${Math.round(result.audioBuffer.length / 1024)} KB de áudio).`,
      };
    } catch (error) {
      return {
        ok: false,
        detail: error instanceof Error ? error.message : 'Falha ao testar servidor TTS customizado.',
      };
    }
  }
}
