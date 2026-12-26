import { describe, expect, it } from 'vitest';
import { findSpeechBounds } from '../src/client/audio/seamless-stitcher.js';

describe('seamless-stitcher findSpeechBounds', () => {
  it('trims excessive leading and trailing silence while preserving lead-in and tail-out margins', () => {
    const sampleRate = 24000;
    // 500ms silence + 1000ms speech + 600ms silence
    const leadSilence = Math.floor(sampleRate * 0.5);
    const speechLen = Math.floor(sampleRate * 1.0);
    const tailSilence = Math.floor(sampleRate * 0.6);
    const samples = new Float32Array(leadSilence + speechLen + tailSilence);

    for (let i = leadSilence; i < leadSilence + speechLen; i += 1) {
      samples[i] = 0.25;
    }

    const { start, end } = findSpeechBounds(samples, sampleRate);

    // Must trim > 400ms of leading dead air and > 450ms of trailing dead air
    expect(start).toBeGreaterThan(sampleRate * 0.4);
    expect(start).toBeLessThan(leadSilence);
    expect(end).toBeGreaterThan(leadSilence + speechLen);
    expect(end).toBeLessThan(samples.length - sampleRate * 0.45);
  });

  it('keeps silent buffers intact instead of collapsing to zero length', () => {
    const samples = new Float32Array(2400);
    expect(findSpeechBounds(samples, 24000)).toEqual({ start: 0, end: 2400 });
  });
});
