export type TtsProviderId = 'gemini' | 'edge' | 'openai-compatible' | 'browser';
export type LlmProviderId = 'gemini' | 'ollama' | 'none';
export type ReaderTheme = 'paper' | 'sepia' | 'ink';

export interface VoiceOption {
  id: string;
  label: string;
  tone: string;
  recommendedFor: string;
}

export const GEMINI_VOICES: readonly VoiceOption[] = [
  { id: 'Kore', label: 'Kore', tone: 'Firme e expressiva', recommendedFor: 'Ficção literária e romances' },
  { id: 'Aoede', label: 'Aoede', tone: 'Calorosa e fluida', recommendedFor: 'Narrativas envolventes e crônicas' },
  { id: 'Charon', label: 'Charon', tone: 'Grave e informativa', recommendedFor: 'Não-ficção, história e ensaios' },
  { id: 'Puck', label: 'Puck', tone: 'Leve e animada', recommendedFor: 'Diálogos vibrantes e contos' },
  { id: 'Fenrir', label: 'Fenrir', tone: 'Intensa e dramática', recommendedFor: 'Suspense, mistério e aventura' },
  { id: 'Orus', label: 'Orus', tone: 'Estável e serena', recommendedFor: 'Estudo, técnicos e leitura longa' },
  { id: 'Leda', label: 'Leda', tone: 'Suave e intimista', recommendedFor: 'Poesia e leitura noturna' },
  { id: 'Zephyr', label: 'Zephyr', tone: 'Clara e contemporânea', recommendedFor: 'Artigos e livros de negócios' },
] as const;

export const EDGE_NEURAL_VOICES: readonly VoiceOption[] = [
  {
    id: 'pt-BR-ThalitaMultilingualNeural',
    label: 'Thalita (PT-BR · Multilíngue)',
    tone: 'Muito natural e expressiva',
    recommendedFor: 'Melhor voz gratuita para livros em português',
  },
  {
    id: 'pt-BR-AntonioNeural',
    label: 'Antonio (PT-BR)',
    tone: 'Masculina grave e equilibrada',
    recommendedFor: 'Audiolivros longos, não-ficção e diálogos masculinos',
  },
  {
    id: 'pt-BR-FranciscaNeural',
    label: 'Francisca (PT-BR)',
    tone: 'Feminina calorosa e clara',
    recommendedFor: 'Ficção, crônicas e leitura diária',
  },
  {
    id: 'pt-PT-RaquelNeural',
    label: 'Raquel (PT-PT)',
    tone: 'Português europeu suave',
    recommendedFor: 'Obras em português de Portugal',
  },
  {
    id: 'pt-PT-DuarteNeural',
    label: 'Duarte (PT-PT)',
    tone: 'Português europeu firme',
    recommendedFor: 'Clássicos e ensaios em PT-PT',
  },
  {
    id: 'en-US-AndrewMultilingualNeural',
    label: 'Andrew (EN-US · Multilíngue)',
    tone: 'Masculina natural',
    recommendedFor: 'Livros em inglês e termos técnicos',
  },
  {
    id: 'en-US-AvaMultilingualNeural',
    label: 'Ava (EN-US · Multilíngue)',
    tone: 'Feminina fluida',
    recommendedFor: 'Ficção e artigos em inglês',
  },
  {
    id: 'es-ES-ElviraNeural',
    label: 'Elvira (ES-ES)',
    tone: 'Espanhol natural',
    recommendedFor: 'Livros em espanhol',
  },
] as const;

export const DEFAULT_GEMINI_TTS_MODEL = 'gemini-3.8-flash-tts';
export const DEFAULT_GEMINI_LLM_MODEL = 'gemini-3.5-flash-lite';
export const DEFAULT_EDGE_VOICE = 'pt-BR-ThalitaMultilingualNeural';
export const DEFAULT_EDGE_SECONDARY_VOICE = 'pt-BR-AntonioNeural';

export const GEMINI_TTS_MODELS: readonly { id: string; label: string; description: string }[] = [
  {
    id: 'gemini-3.8-flash-tts',
    label: 'Gemini 3.8 Flash TTS (Recomendado)',
    description: 'Máxima expressividade e direção de emoção para audiolivros',
  },
  {
    id: 'gemini-3.8-flash-lite-tts',
    label: 'Gemini 3.8 Flash-Lite TTS (Mais econômico)',
    description: 'Rápido e econômico para livros longos e exportação em lote',
  },
] as const;

export const GEMINI_LLM_MODELS: readonly { id: string; label: string }[] = [
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (Recomendado · Rápido)' },
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash (Alta expressividade)' },
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon (Nova geração)' },
] as const;

const LEGACY_TTS_MODEL_MAP: Record<string, string> = {
  'gemini-2.5-flash-tts': DEFAULT_GEMINI_TTS_MODEL,
  'gemini-2.5-flash-preview-tts': DEFAULT_GEMINI_TTS_MODEL,
  'gemini-2.5-pro-tts': DEFAULT_GEMINI_TTS_MODEL,
  'gemini-2.5-pro-preview-tts': DEFAULT_GEMINI_TTS_MODEL,
  'gemini-3.1-flash-tts-preview': DEFAULT_GEMINI_TTS_MODEL,
};

const LEGACY_LLM_MODEL_MAP: Record<string, string> = {
  'gemini-2.5-flash': DEFAULT_GEMINI_LLM_MODEL,
  'gemini-2.5-flash-lite': DEFAULT_GEMINI_LLM_MODEL,
  'gemini-2.5-pro': 'gemini-3.8-flash',
  'gemini-2.0-flash': DEFAULT_GEMINI_LLM_MODEL,
};

export function migrateLegacyGeminiModel(kind: 'tts' | 'llm', model: string): string {
  const trimmed = model.trim();
  if (!trimmed) {
    return kind === 'tts' ? DEFAULT_GEMINI_TTS_MODEL : DEFAULT_GEMINI_LLM_MODEL;
  }
  const map = kind === 'tts' ? LEGACY_TTS_MODEL_MAP : LEGACY_LLM_MODEL_MAP;
  return map[trimmed] ?? trimmed;
}

export interface UserAiSettings {
  ownerId: string;
  ttsProvider: TtsProviderId;
  ttsModel: string;
  voiceName: string;
  secondaryVoiceName: string;
  llmProvider: LlmProviderId;
  llmModel: string;
  ollamaBaseUrl: string;
  customTtsBaseUrl: string;
  enableDirection: boolean;
  narrationStyle: string;
  theme: ReaderTheme;
  fontSize: number;
  playbackRate: number;
  updatedAt: string;
}

/**
 * Secrets remain strictly on the user's device and are sent only via HTTPS headers per request.
 * They are never persisted in the cloud database.
 */
export interface LocalSecretCredentials {
  geminiApiKey: string;
  customTtsApiKey: string;
  ollamaApiKey: string;
}

export function isDirectionEnabled(
  settings: Pick<UserAiSettings, 'enableDirection' | 'llmProvider'>
): boolean {
  return Boolean(settings.enableDirection) && settings.llmProvider !== 'none';
}

export function createDefaultSettings(ownerId = ''): UserAiSettings {
  return {
    ownerId,
    ttsProvider: 'edge',
    ttsModel: 'edge-neural',
    voiceName: DEFAULT_EDGE_VOICE,
    secondaryVoiceName: DEFAULT_EDGE_SECONDARY_VOICE,
    llmProvider: 'none',
    llmModel: DEFAULT_GEMINI_LLM_MODEL,
    ollamaBaseUrl: 'http://localhost:11434',
    customTtsBaseUrl: 'http://localhost:3900/v1',
    enableDirection: false,
    narrationStyle:
      'Narração de audiolivro literário em português brasileiro natural, com pausas dramáticas sutis, respiração realista e variação orgânica de entonação em diálogos.',
    theme: 'paper',
    fontSize: 20,
    playbackRate: 1.0,
    updatedAt: new Date().toISOString(),
  };
}
