import { describe, expect, it } from 'vitest';
import {
  createDefaultSettings,
  DEFAULT_EDGE_SECONDARY_VOICE,
  DEFAULT_EDGE_VOICE,
  DEFAULT_ENGLISH_EDGE_VOICE,
  DEFAULT_MULTILINGUAL_EDGE_SECONDARY_VOICE,
  DEFAULT_SPANISH_EDGE_VOICE,
  EDGE_NEURAL_VOICES,
  findVoiceOption,
  GEMINI_VOICES,
  isDirectionEnabled,
  NARRATION_STYLE_PRESETS,
  resolveVoiceForSegment,
  VOICE_PREVIEW_SCENES,
} from '../src/shared/domain/settings.js';
import { validateSettingsForPersistence } from '../src/shared/validation/schemas.js';

describe('free-first default settings', () => {
  it('defaults to Edge Neural TTS with AI direction disabled and no Gemini dependency', () => {
    const defaults = createDefaultSettings('user-1');
    expect(defaults.ttsProvider).toBe('edge');
    expect(defaults.ttsModel).toBe('edge-neural');
    expect(defaults.voiceName).toBe(DEFAULT_EDGE_VOICE);
    expect(defaults.secondaryVoiceName).toBe(DEFAULT_EDGE_SECONDARY_VOICE);
    expect(defaults.llmProvider).toBe('none');
    expect(defaults.enableDirection).toBe(false);
    expect(isDirectionEnabled(defaults)).toBe(false);
  });

  it('evaluates isDirectionEnabled strictly from both toggle and provider', () => {
    expect(isDirectionEnabled({ enableDirection: true, llmProvider: 'gemini' })).toBe(true);
    expect(isDirectionEnabled({ enableDirection: true, llmProvider: 'ollama' })).toBe(true);
    expect(isDirectionEnabled({ enableDirection: true, llmProvider: 'none' })).toBe(false);
    expect(isDirectionEnabled({ enableDirection: false, llmProvider: 'gemini' })).toBe(false);
  });

  it('normalizes invalid providers to free-first fallbacks and keeps enableDirection false for none', () => {
    const base = createDefaultSettings('user-1');
    const validated = validateSettingsForPersistence({
      ...base,
      ttsProvider: 'invalid' as unknown as typeof base.ttsProvider,
      llmProvider: 'invalid' as unknown as typeof base.llmProvider,
      enableDirection: true,
    });

    expect(validated.ttsProvider).toBe('edge');
    expect(validated.llmProvider).toBe('none');
    expect(validated.enableDirection).toBe(false);
  });

  it('preserves explicit Gemini or Ollama direction settings when enabled', () => {
    const base = createDefaultSettings('user-1');
    const validated = validateSettingsForPersistence({
      ...base,
      llmProvider: 'ollama',
      enableDirection: true,
    });

    expect(validated.llmProvider).toBe('ollama');
    expect(validated.enableDirection).toBe(true);
  });

  it('provides complete audition metadata, presets, and scenes for interactive voice selection', () => {
    const defaults = createDefaultSettings('user-1');
    expect(findVoiceOption('edge', DEFAULT_EDGE_VOICE)?.shortName).toBe('Thalita');
    expect(findVoiceOption('gemini', 'Aoede')?.shortName).toBe('Aoede');
    expect(findVoiceOption('browser', 'any')).toBeUndefined();

    for (const voice of [...EDGE_NEURAL_VOICES, ...GEMINI_VOICES]) {
      expect(voice.shortName.length).toBeGreaterThan(0);
      expect(voice.sampleText.length).toBeGreaterThan(10);
      expect(voice.recommendedFor.length).toBeGreaterThan(0);
    }

    expect(NARRATION_STYLE_PRESETS.some((p) => p.prompt === defaults.narrationStyle)).toBe(true);
    expect(VOICE_PREVIEW_SCENES.length).toBeGreaterThanOrEqual(3);
  });

  it('adapts default PT-BR Edge voices automatically for non-Portuguese books while preserving custom choices', () => {
    const defaults = createDefaultSettings('user-1');

    expect(resolveVoiceForSegment(defaults, 'narrator', 'pt-BR')).toBe(DEFAULT_EDGE_VOICE);
    expect(resolveVoiceForSegment(defaults, 'dialogue', 'pt-BR')).toBe(DEFAULT_EDGE_SECONDARY_VOICE);

    expect(resolveVoiceForSegment(defaults, 'narrator', 'en-US')).toBe(DEFAULT_ENGLISH_EDGE_VOICE);
    expect(resolveVoiceForSegment(defaults, 'dialogue', 'en-US')).toBe(
      DEFAULT_MULTILINGUAL_EDGE_SECONDARY_VOICE
    );

    expect(resolveVoiceForSegment(defaults, 'narrator', 'es-ES')).toBe(DEFAULT_SPANISH_EDGE_VOICE);
    expect(resolveVoiceForSegment(defaults, 'dialogue', 'es-ES')).toBe(
      DEFAULT_MULTILINGUAL_EDGE_SECONDARY_VOICE
    );

    // Other languages use multilingual Thalita + multilingual Andrew
    expect(resolveVoiceForSegment(defaults, 'narrator', 'fr-FR')).toBe(DEFAULT_EDGE_VOICE);
    expect(resolveVoiceForSegment(defaults, 'dialogue', 'fr-FR')).toBe(
      DEFAULT_MULTILINGUAL_EDGE_SECONDARY_VOICE
    );

    // Explicit non-default user voice selection is preserved
    const custom = { ...defaults, voiceName: 'pt-PT-DuarteNeural', secondaryVoiceName: 'pt-PT-RaquelNeural' };
    expect(resolveVoiceForSegment(custom, 'narrator', 'en-US')).toBe('pt-PT-DuarteNeural');
    expect(resolveVoiceForSegment(custom, 'dialogue', 'en-US')).toBe('pt-PT-RaquelNeural');
  });
});
