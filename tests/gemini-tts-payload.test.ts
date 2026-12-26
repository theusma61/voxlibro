import { describe, expect, it } from 'vitest';
import { buildGeminiTtsRequestBody } from '../src/server/infrastructure/ai/gemini-tts.adapter.js';

describe('buildGeminiTtsRequestBody', () => {
  it('keeps parts[0].text strictly verbatim, isolates style in speechMetadata, and requests compact AUDIO_MP3', () => {
    const body = buildGeminiTtsRequestBody({
      text: 'Uma noite destas, vindo da cidade para o Engenho Novo.',
      voiceName: 'Aoede',
      model: 'gemini-3.8-flash-tts',
      language: 'pt-BR',
      globalStyle: 'Narração literária natural.',
      styleHint: 'Tom reflexivo e cadência pausada.',
      speaker: 'narrator',
    });

    const part = body.contents[0].parts[0];
    expect(part.text).toBe('Uma noite destas, vindo da cidade para o Engenho Novo.');
    expect(part.text).not.toContain('Instrução');
    expect(part.text).not.toContain('reflexivo');
    expect(part.speechMetadata?.style).toContain('Narração literária natural.');
    expect(part.speechMetadata?.style).toContain('Tom reflexivo e cadência pausada.');
    expect(body.generationConfig.responseFormat?.[0]?.audio.mimeType).toBe('AUDIO_MP3');
  });

  it('omits speechMetadata and responseFormat cleanly when fallback disables them', () => {
    const body = buildGeminiTtsRequestBody(
      {
        text: '— Continue — disse eu acordando.',
        voiceName: 'Charon',
        model: 'gemini-3.8-flash-tts',
        language: 'pt-BR',
        styleHint: 'Voz educada.',
        speaker: 'dialogue',
      },
      { includeSpeechMetadata: false, preferCompressedMp3: false }
    );

    const part = body.contents[0].parts[0];
    expect(part.text).toBe('— Continue — disse eu acordando.');
    expect(part.speechMetadata).toBeUndefined();
    expect(body.generationConfig.responseFormat).toBeUndefined();
  });
});
