export interface StitchInputSegment {
  chapterIndex: number;
  segmentIndex: number;
  segmentId: string;
  speaker: 'narrator' | 'dialogue';
  blob: Blob;
}

export interface SegmentTimeRange {
  chapterIndex: number;
  segmentIndex: number;
  segmentId: string;
  startSec: number;
  endSec: number;
}

export interface StitchedAudioTrack {
  id: string;
  objectUrl: string;
  durationSec: number;
  ranges: SegmentTimeRange[];
}

const TARGET_SAMPLE_RATE = 24000;
const SILENCE_THRESHOLD = 0.008; // ~ -42 dB: trims dead encoder padding while preserving quiet speech
const LEAD_IN_PAD_MS = 35;
const TAIL_OUT_PAD_MS = 65;
const SAME_SPEAKER_BREATH_MS = 135;
const DIALOGUE_BREATH_MS = 210;
const CHAPTER_BREATH_MS = 480;

/**
 * Pure helper locating the active speech window [startSample, endSample) inside a mono PCM array,
 * trimming excessive leading/trailing encoder silence while retaining natural consonant lead-in/tail-out.
 */
export function findSpeechBounds(
  samples: Float32Array,
  sampleRate: number
): { start: number; end: number } {
  const len = samples.length;
  if (len === 0) return { start: 0, end: 0 };

  let firstActive = -1;
  for (let i = 0; i < len; i += 1) {
    if (Math.abs(samples[i]) > SILENCE_THRESHOLD) {
      firstActive = i;
      break;
    }
  }

  // Entire clip is near-silent: keep as-is
  if (firstActive === -1) {
    return { start: 0, end: len };
  }

  let lastActive = firstActive;
  for (let i = len - 1; i >= firstActive; i -= 1) {
    if (Math.abs(samples[i]) > SILENCE_THRESHOLD) {
      lastActive = i;
      break;
    }
  }

  const leadPad = Math.floor((sampleRate * LEAD_IN_PAD_MS) / 1000);
  const tailPad = Math.floor((sampleRate * TAIL_OUT_PAD_MS) / 1000);

  return {
    start: Math.max(0, firstActive - leadPad),
    end: Math.min(len, lastActive + tailPad),
  };
}

/**
 * Decodes multiple TTS clips (MP3/WAV), trims each clip's leading/trailing encoder silence,
 * inserts natural audiobook breath gaps, and compiles ONE continuous seamless WAV track
 * with exact per-segment timestamps for real-time highlighting and zero-gap playback.
 */
export async function stitchSegmentsToContinuousTrack(
  items: StitchInputSegment[],
  audioCtx: AudioContext
): Promise<StitchedAudioTrack> {
  const pcmChunks: Int16Array[] = [];
  const ranges: SegmentTimeRange[] = [];
  let totalSamples = 0;

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    const startSec = totalSamples / TARGET_SAMPLE_RATE;

    const rawBytes = await item.blob.arrayBuffer();
    const decoded = await audioCtx.decodeAudioData(rawBytes.slice(0));
    const mono = mixToMonoAndResample(decoded, TARGET_SAMPLE_RATE);
    const { start, end } = findSpeechBounds(mono, TARGET_SAMPLE_RATE);
    const trimmed = mono.subarray(start, end);
    const pcm16 = float32ToInt16(trimmed);

    pcmChunks.push(pcm16);
    totalSamples += pcm16.length;

    const nextItem = items[i + 1];
    if (nextItem) {
      const gapMs =
        nextItem.chapterIndex !== item.chapterIndex
          ? CHAPTER_BREATH_MS
          : nextItem.speaker !== item.speaker
            ? DIALOGUE_BREATH_MS
            : SAME_SPEAKER_BREATH_MS;
      const gapSamples = Math.floor((TARGET_SAMPLE_RATE * gapMs) / 1000);
      if (gapSamples > 0) {
        pcmChunks.push(new Int16Array(gapSamples));
        totalSamples += gapSamples;
      }
    }

    const endSec = totalSamples / TARGET_SAMPLE_RATE;
    ranges.push({
      chapterIndex: item.chapterIndex,
      segmentIndex: item.segmentIndex,
      segmentId: item.segmentId,
      startSec,
      endSec,
    });
  }

  const wavBlob = buildWavBlob(pcmChunks, totalSamples, TARGET_SAMPLE_RATE);
  const objectUrl = URL.createObjectURL(wavBlob);
  const id = items.map((x) => `${x.chapterIndex}:${x.segmentIndex}`).join(',');

  return {
    id,
    objectUrl,
    durationSec: totalSamples / TARGET_SAMPLE_RATE,
    ranges,
  };
}

function mixToMonoAndResample(buffer: AudioBuffer, targetRate: number): Float32Array {
  const channels = buffer.numberOfChannels;
  const sourceLen = buffer.length;
  const mono = new Float32Array(sourceLen);

  for (let c = 0; c < channels; c += 1) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < sourceLen; i += 1) {
      mono[i] += data[i] / channels;
    }
  }

  if (buffer.sampleRate === targetRate) return mono;

  const ratio = buffer.sampleRate / targetRate;
  const outputLen = Math.max(1, Math.round(sourceLen / ratio));
  const out = new Float32Array(outputLen);
  for (let i = 0; i < outputLen; i += 1) {
    const srcIdx = i * ratio;
    const low = Math.floor(srcIdx);
    const high = Math.min(sourceLen - 1, low + 1);
    const frac = srcIdx - low;
    out[i] = mono[low] * (1 - frac) + mono[high] * frac;
  }
  return out;
}

function float32ToInt16(input: Float32Array): Int16Array {
  const out = new Int16Array(input.length);
  for (let i = 0; i < input.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, input[i]));
    out[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  return out;
}

function buildWavBlob(chunks: Int16Array[], totalSamples: number, sampleRate: number): Blob {
  const dataByteLength = totalSamples * 2;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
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
