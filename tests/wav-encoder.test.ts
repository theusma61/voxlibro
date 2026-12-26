import { describe, expect, it } from 'vitest';
import {
  concatenateWavBuffers,
  createSilencePcm,
  encodePcmToWav,
  parseWavBuffer,
} from '../src/server/application/services/wav-encoder.js';

describe('wav-encoder', () => {
  it('wraps raw 16-bit PCM into a valid RIFF/WAVE header', () => {
    const pcm = Buffer.alloc(4800, 1); // 100ms at 24kHz mono 16-bit
    const wav = encodePcmToWav(pcm, { sampleRate: 24000, channels: 1, bitsPerSample: 16 });

    expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
    expect(wav.toString('ascii', 8, 12)).toBe('WAVE');
    expect(wav.readUInt32LE(24)).toBe(24000);
    expect(wav.length).toBe(44 + 4800);

    const parsed = parseWavBuffer(wav);
    expect(parsed.sampleRate).toBe(24000);
    expect(parsed.pcm.length).toBe(4800);
  });

  it('concatenates multiple WAV segments with silence gaps', () => {
    const clipA = encodePcmToWav(createSilencePcm(100, 24000), { sampleRate: 24000 });
    const clipB = encodePcmToWav(createSilencePcm(100, 24000), { sampleRate: 24000 });

    const combined = concatenateWavBuffers([
      { wav: clipA, pauseAfterMs: 250 },
      { wav: clipB, pauseAfterMs: 0 },
    ]);

    const parsed = parseWavBuffer(combined);
    // 100ms + 250ms + 100ms = 450ms * 24000 * 2 bytes = 21600 bytes
    expect(parsed.pcm.length).toBe(21600);
  });
});
