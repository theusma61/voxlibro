export interface ExportAudioClip {
  blob: Blob;
  pauseAfterMs: number;
  chapterTitle?: string;
}

export interface CompiledAudiobookResult {
  wavBlob: Blob;
  durationSeconds: number;
  chapterMarkers: Array<{ title: string; startSeconds: number }>;
}

const TARGET_SAMPLE_RATE = 24000;

/**
 * Decodes any browser-playable audio blobs (WAV, MP3, OGG) into uniform 24kHz mono PCM,
 * inserts natural pauses between segments, and compiles a single lossless WAV audiobook
 * plus a chapter timestamp cue list.
 */
export async function compileAudiobookWav(
  clips: ExportAudioClip[]
): Promise<CompiledAudiobookResult> {
  const audioCtx = new AudioContext({ sampleRate: TARGET_SAMPLE_RATE });
  const pcmChunks: Int16Array[] = [];
  const chapterMarkers: Array<{ title: string; startSeconds: number }> = [];
  let totalSamples = 0;

  try {
    for (let i = 0; i < clips.length; i += 1) {
      const clip = clips[i];
      if (clip.chapterTitle) {
        chapterMarkers.push({
          title: clip.chapterTitle,
          startSeconds: totalSamples / TARGET_SAMPLE_RATE,
        });
      }

      const arrayBuf = await clip.blob.arrayBuffer();
      const decoded = await audioCtx.decodeAudioData(arrayBuf.slice(0));
      const monoFloat = mixToMonoAndResample(decoded, TARGET_SAMPLE_RATE);
      const pcm16 = float32ToInt16(monoFloat);
      pcmChunks.push(pcm16);
      totalSamples += pcm16.length;

      if (clip.pauseAfterMs > 0 && i < clips.length - 1) {
        const silenceSamples = Math.floor((TARGET_SAMPLE_RATE * clip.pauseAfterMs) / 1000);
        if (silenceSamples > 0) {
          pcmChunks.push(new Int16Array(silenceSamples));
          totalSamples += silenceSamples;
        }
      }
    }
  } finally {
    await audioCtx.close().catch(() => undefined);
  }

  const wavBlob = buildWavBlobFromInt16(pcmChunks, totalSamples, TARGET_SAMPLE_RATE);
  return {
    wavBlob,
    durationSeconds: totalSamples / TARGET_SAMPLE_RATE,
    chapterMarkers,
  };
}

export function formatCueSheet(
  bookTitle: string,
  markers: Array<{ title: string; startSeconds: number }>
): string {
  const lines = [`# Capítulos — ${bookTitle}`, ''];
  for (const marker of markers) {
    lines.push(`${formatTimestamp(marker.startSeconds)}  ${marker.title}`);
  }
  return lines.join('\n');
}

export function formatTimestamp(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return hrs > 0 ? `${String(hrs).padStart(2, '0')}:${mm}:${ss}` : `${mm}:${ss}`;
}

function mixToMonoAndResample(buffer: AudioBuffer, targetRate: number): Float32Array {
  const channels = buffer.numberOfChannels;
  const sourceLen = buffer.length;
  const mono = new Float32Array(sourceLen);

  for (let c = 0; c < channels; c += 1) {
    const channelData = buffer.getChannelData(c);
    for (let i = 0; i < sourceLen; i += 1) {
      mono[i] += channelData[i] / channels;
    }
  }

  if (buffer.sampleRate === targetRate) return mono;

  const ratio = buffer.sampleRate / targetRate;
  const outputLen = Math.max(1, Math.round(sourceLen / ratio));
  const resampled = new Float32Array(outputLen);
  for (let i = 0; i < outputLen; i += 1) {
    const srcIdx = i * ratio;
    const low = Math.floor(srcIdx);
    const high = Math.min(sourceLen - 1, low + 1);
    const frac = srcIdx - low;
    resampled[i] = mono[low] * (1 - frac) + mono[high] * frac;
  }
  return resampled;
}

function float32ToInt16(input: Float32Array): Int16Array {
  const out = new Int16Array(input.length);
  for (let i = 0; i < input.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, input[i]));
    out[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  return out;
}

function buildWavBlobFromInt16(
  chunks: Int16Array[],
  totalSamples: number,
  sampleRate: number
): Blob {
  const dataByteLength = totalSamples * 2;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataByteLength, true);

  let offset = 44;
  for (const chunk of chunks) {
    const bytes = new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength);
    new Uint8Array(buffer, offset, bytes.byteLength).set(bytes);
    offset += bytes.byteLength;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i += 1) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}
