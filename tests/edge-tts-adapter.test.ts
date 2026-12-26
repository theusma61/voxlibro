import { describe, expect, it } from 'vitest';
import {
  deriveEdgeProsody,
  escapeSsmlText,
  resolveEdgeVoiceName,
} from '../src/server/infrastructure/ai/edge-tts.adapter.js';
import { DEFAULT_EDGE_VOICE } from '../src/shared/domain/settings.js';

describe('edge-tts.adapter helpers', () => {
  it('escapes XML special characters safely for SSML', () => {
    expect(escapeSsmlText('A & B < "teste" > \'ok\'')).toBe(
      'A &amp; B &lt; &quot;teste&quot; &gt; &apos;ok&apos;'
    );
  });

  it('validates Microsoft Neural voice names and falls back cleanly for non-Edge names', () => {
    expect(resolveEdgeVoiceName('pt-BR-AntonioNeural')).toBe('pt-BR-AntonioNeural');
    expect(resolveEdgeVoiceName('pt-BR-ThalitaMultilingualNeural')).toBe(
      'pt-BR-ThalitaMultilingualNeural'
    );
    expect(resolveEdgeVoiceName('Aoede')).toBe(DEFAULT_EDGE_VOICE);
    expect(resolveEdgeVoiceName('')).toBe(DEFAULT_EDGE_VOICE);
  });

  it('derives natural SSML prosody adjustments from AI director cues', () => {
    expect(deriveEdgeProsody('Tom calmo, reflexivo e pausado.', 'narrator')).toEqual({
      rate: '-6%',
      pitch: '-2%',
    });
    expect(deriveEdgeProsody('Fala empolgada e rápida!', 'dialogue')).toEqual({
      rate: '+5%',
      pitch: '+3%',
    });
    expect(deriveEdgeProsody('Tom grave e dramático.', 'narrator')).toEqual({
      rate: '-4%',
      pitch: '-4%',
    });
  });
});
