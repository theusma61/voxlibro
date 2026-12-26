import { describe, expect, it } from 'vitest';
import { buildSilentWavBytes } from '../src/client/audio/silent-keepalive.js';

describe('silent-keepalive', () => {
  it('generates a valid RIFF/WAVE silent keep-alive buffer', () => {
    const bytes = buildSilentWavBytes(500, 8000);
    const header = Buffer.from(bytes.slice(0, 12)).toString('ascii');
    expect(header.slice(0, 4)).toBe('RIFF');
    expect(header.slice(8, 12)).toBe('WAVE');
    // 500ms * 8000 samples/sec * 2 bytes/sample = 8000 bytes + 44 header
    expect(bytes.length).toBe(8044);
  });
});
