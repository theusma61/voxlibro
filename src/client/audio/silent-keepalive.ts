/**
 * Generates a tiny valid RIFF/WAVE silent audio buffer (8kHz, 16-bit mono).
 * Used as a short keep-alive hold loop on the same unlocked <audio> element whenever
 * the mobile screen is locked and the next TTS segment is still finishing its network fetch,
 * preventing iOS Safari / Android Chrome from suspending the background audio session.
 */
export function buildSilentWavBytes(durationMs = 800, sampleRate = 8000): Uint8Array {
  const safeMs = Math.max(100, Math.min(3000, durationMs));
  const numSamples = Math.floor((sampleRate * safeMs) / 1000);
  const dataSize = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // Linear PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  // Remaining bytes are zero-initialized (digital silence)
  return new Uint8Array(buffer);
}

export function createSilentWavBlobUrl(durationMs = 800): string {
  const bytes = buildSilentWavBytes(durationMs);
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'audio/wav' });
  return URL.createObjectURL(blob);
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i += 1) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}
