import { MsEdgeTTS, OUTPUT_FORMAT, type ProsodyOptions } from 'msedge-tts';
import { ProviderError } from '../../../shared/domain/errors.js';
import { DEFAULT_EDGE_VOICE } from '../../../shared/domain/settings.js';
import type {
  ITtsSynthesizerPort,
  SynthesizeSpeechRequest,
  SynthesizeSpeechResult,
} from '../../domain/ports/tts-synthesizer.port.js';

interface PooledEdgeClient {
  tts: MsEdgeTTS;
  readyPromise: Promise<void>;
  lastUsedAt: number;
}

const CLIENT_IDLE_TTL_MS = 55_000;
const voiceClientPool = new Map<string, PooledEdgeClient>();

// Periodically close idle Edge WebSockets so Cloud Run never holds stale sockets open
const poolCleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [voice, entry] of voiceClientPool.entries()) {
    if (now - entry.lastUsedAt > CLIENT_IDLE_TTL_MS) {
      voiceClientPool.delete(voice);
      try {
        entry.tts.close();
      } catch {
        // Ignore teardown errors
      }
    }
  }
}, 20_000);
poolCleanupTimer.unref();

function getOrCreatePooledClient(voice: string): PooledEdgeClient {
  const existing = voiceClientPool.get(voice);
  if (existing) {
    existing.lastUsedAt = Date.now();
    return existing;
  }

  const tts = new MsEdgeTTS({
    connectionTimeoutMs: 12_000,
    synthesisTimeoutMs: 30_000,
  });

  const readyPromise = tts
    .setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3)
    .catch((err) => {
      evictPooledClient(voice, tts);
      throw err;
    });

  const entry: PooledEdgeClient = {
    tts,
    readyPromise,
    lastUsedAt: Date.now(),
  };
  voiceClientPool.set(voice, entry);
  return entry;
}

function evictPooledClient(voice: string, expectedTts?: MsEdgeTTS): void {
  const current = voiceClientPool.get(voice);
  if (!current) return;
  if (expectedTts && current.tts !== expectedTts) return;
  voiceClientPool.delete(voice);
  try {
    current.tts.close();
  } catch {
    // Ignore teardown errors
  }
}

/**
 * Escapes XML special characters so arbitrary book punctuation (&, <, >) never breaks SSML.
 */
export function escapeSsmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Ensures the requested voice matches Microsoft Edge's Neural ShortName format (e.g. pt-BR-AntonioNeural).
 * Falls back gracefully to DEFAULT_EDGE_VOICE if a Gemini voice name like "Aoede" was still cached.
 */
export function resolveEdgeVoiceName(voiceName?: string): string {
  const trimmed = voiceName?.trim() ?? '';
  if (/^[a-z]{2,3}-[A-Z]{2}-[A-Za-z0-9]+Neural$/.test(trimmed)) {
    return trimmed;
  }
  return DEFAULT_EDGE_VOICE;
}

/**
 * Translates AI Director style cues (in Portuguese or English) into subtle, natural SSML prosody shifts
 * so even zero-cost Edge Neural narration reflects mood, pacing, and dialogue dynamics.
 */
export function deriveEdgeProsody(
  styleHint?: string,
  speaker?: 'narrator' | 'dialogue'
): ProsodyOptions {
  const hint = (styleHint ?? '').toLowerCase();
  const prosody: ProsodyOptions = {};

  if (/sussurr|suave|calmo|seren|íntim|melanc|reflexiv|pausad|lento|triste|whisper|calm|slow/.test(hint)) {
    prosody.rate = '-6%';
    prosody.pitch = '-2%';
  } else if (/empolg|animad|entusiasm|alegre|rápid|urgent|tenso|excit|cheerful|fast/.test(hint)) {
    prosody.rate = '+5%';
    prosody.pitch = '+3%';
  } else if (/grave|sério|solene|dramátic|sombri|tensão|conclusiv|serious|dramatic/.test(hint)) {
    prosody.rate = '-4%';
    prosody.pitch = '-4%';
  } else if (/irônic|bem-humorado|leve|conversacional|playful|light/.test(hint)) {
    prosody.rate = '+2%';
    prosody.pitch = '+2%';
  } else if (speaker === 'dialogue') {
    prosody.pitch = '+1%';
  }

  return prosody;
}

/**
 * Free unlimited Microsoft Edge Neural TTS adapter with persistent per-voice WebSocket pooling.
 * Reusing the live WebSocket eliminates ~500-800ms handshake overhead per segment and supports
 * multiplexed requests for fast multi-segment prefetching.
 */
export class EdgeTtsAdapter implements ITtsSynthesizerPort {
  public readonly providerName = 'edge';

  public async synthesize(request: SynthesizeSpeechRequest): Promise<SynthesizeSpeechResult> {
    const voice = resolveEdgeVoiceName(request.voiceName);
    const safeText = escapeSsmlText(request.text.trim());
    const prosody = deriveEdgeProsody(request.styleHint, request.speaker);

    let lastError: unknown = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const entry = getOrCreatePooledClient(voice);
      try {
        await entry.readyPromise;
        entry.lastUsedAt = Date.now();
        const audioBuffer = await this.collectStream(entry.tts, safeText, prosody);
        entry.lastUsedAt = Date.now();

        if (audioBuffer.length === 0) {
          throw new Error('Áudio vazio retornado pelo serviço Edge Neural.');
        }
        return {
          audioBuffer,
          mimeType: 'audio/mpeg',
          sampleRate: 24000,
          resolvedModel: `edge-neural:${voice}`,
        };
      } catch (err) {
        lastError = err;
        evictPooledClient(voice, entry.tts);
      }
    }

    const detail = lastError instanceof Error ? lastError.message : 'erro desconhecido';
    console.warn(`[EdgeTtsAdapter] Failed after retries for voice "${voice}": ${detail}`);
    throw new ProviderError(
      'A voz online está instável neste momento. Tente novamente ou escolha outra voz em Vozes e narração.',
      502,
      true
    );
  }

  public async testConnection(
    _model: string,
    voiceName: string
  ): Promise<{ ok: boolean; detail: string }> {
    const voice = resolveEdgeVoiceName(voiceName);
    try {
      const result = await this.synthesize({
        text: 'Olá! A voz neural gratuita está pronta para narrar seus livros.',
        voiceName: voice,
        model: 'edge-neural',
        language: 'pt-BR',
        styleHint: 'Tom acolhedor e natural.',
      });
      return {
        ok: true,
        detail: `Edge Neural conectado com ${voice} (${Math.round(result.audioBuffer.length / 1024)} KB, custo R$ 0,00).`,
      };
    } catch (error) {
      return {
        ok: false,
        detail: error instanceof Error ? error.message : 'Falha ao testar Edge Neural TTS.',
      };
    }
  }

  private async collectStream(
    tts: MsEdgeTTS,
    escapedText: string,
    prosody: ProsodyOptions
  ): Promise<Buffer> {
    const { audioStream } = tts.toStream(escapedText, prosody);
    const chunks: Buffer[] = [];

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      const fail = (err: Error) => {
        if (settled) return;
        settled = true;
        reject(err);
      };

      audioStream.on('data', (chunk: Buffer | Uint8Array) => {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      });
      audioStream.on('end', done);
      audioStream.on('close', done);
      audioStream.on('error', fail);
    });

    return Buffer.concat(chunks);
  }
}
