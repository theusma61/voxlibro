export interface WavFormatOptions {
  sampleRate?: number;
  channels?: number;
  bitsPerSample?: number;
}

const DEFAULT_SAMPLE_RATE = 24000;
const DEFAULT_CHANNELS = 1;
const DEFAULT_BITS_PER_SAMPLE = 16;

/**
 * Wraps raw signed 16-bit little-endian PCM bytes into a standard RIFF/WAVE buffer.
 */
export function encodePcmToWav(pcmBuffer: Buffer, options: WavFormatOptions = {}): Buffer {
  const sampleRate = options.sampleRate ?? DEFAULT_SAMPLE_RATE;
  const channels = options.channels ?? DEFAULT_CHANNELS;
  const bitsPerSample = options.bitsPerSample ?? DEFAULT_BITS_PER_SAMPLE;
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  const dataSize = pcmBuffer.length;

  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // PCM linear format
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, pcmBuffer]);
}

/**
 * Generates silence PCM bytes for natural pauses between sentences or chapters.
 */
export function createSilencePcm(durationMs: number, sampleRate = DEFAULT_SAMPLE_RATE): Buffer {
  const safeMs = Math.max(0, Math.min(5000, durationMs));
  const samples = Math.floor((sampleRate * safeMs) / 1000);
  return Buffer.alloc(samples * 2); // 16-bit mono = 2 bytes per sample
}

/**
 * Extracts raw PCM payload and sample rate from a standard WAV buffer.
 */
export function parseWavBuffer(wav: Buffer): { pcm: Buffer; sampleRate: number; channels: number } {
  if (wav.length < 44 || wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') {
    return { pcm: wav, sampleRate: DEFAULT_SAMPLE_RATE, channels: DEFAULT_CHANNELS };
  }
  const channels = wav.readUInt16LE(22) || DEFAULT_CHANNELS;
  const sampleRate = wav.readUInt32LE(24) || DEFAULT_SAMPLE_RATE;

  let offset = 12;
  while (offset + 8 <= wav.length) {
    const chunkId = wav.toString('ascii', offset, offset + 4);
    const chunkSize = wav.readUInt32LE(offset + 4);
    if (chunkId === 'data') {
      const start = offset + 8;
      const end = Math.min(wav.length, start + chunkSize);
      return { pcm: wav.subarray(start, end), sampleRate, channels };
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }

  return { pcm: wav.subarray(44), sampleRate, channels };
}

/**
 * Losslessly concatenates multiple WAV buffers with optional silence gaps.
 */
export function concatenateWavBuffers(
  items: Array<{ wav: Buffer; pauseAfterMs?: number }>
): Buffer {
  if (items.length === 0) {
    return encodePcmToWav(Buffer.alloc(0));
  }

  let sampleRate = DEFAULT_SAMPLE_RATE;
  let channels = DEFAULT_CHANNELS;
  const pcmParts: Buffer[] = [];

  for (let i = 0; i < items.length; i += 1) {
    const parsed = parseWavBuffer(items[i].wav);
    if (i === 0) {
      sampleRate = parsed.sampleRate;
      channels = parsed.channels;
    }
    pcmParts.push(parsed.pcm);
    const pauseMs = items[i].pauseAfterMs ?? 0;
    if (pauseMs > 0 && i < items.length - 1) {
      pcmParts.push(createSilencePcm(pauseMs, sampleRate));
    }
  }

  return encodePcmToWav(Buffer.concat(pcmParts), { sampleRate, channels, bitsPerSample: 16 });
}
