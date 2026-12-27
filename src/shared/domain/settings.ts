export type TtsProviderId = 'gemini' | 'edge' | 'openai-compatible' | 'browser';
export type LlmProviderId = 'gemini' | 'ollama' | 'none';
export type ReaderTheme = 'paper' | 'sepia' | 'ink';

export type VoiceLocaleGroup = 'pt-BR' | 'pt-PT' | 'en-US' | 'es-ES' | 'multi';

export interface VoiceOption {
  id: string;
  label: string;
  shortName: string;
  locale: VoiceLocaleGroup;
  localeLabel: string;
  tone: string;
  recommendedFor: string;
  sampleText: string;
}

export interface NarrationStylePreset {
  id: string;
  label: string;
  summary: string;
  prompt: string;
  sampleDirectionNote: string;
}

export interface VoicePreviewScene {
  id: string;
  label: string;
  narratorText: string;
  narratorHint: string;
  dialogueText: string;
  dialogueHint: string;
}

export const GEMINI_VOICES: readonly VoiceOption[] = [
  {
    id: 'Kore',
    label: 'Kore',
    shortName: 'Kore',
    locale: 'multi',
    localeLabel: 'Multilíngue',
    tone: 'Firme e expressiva',
    recommendedFor: 'Ficção literária e romances',
    sampleText: 'A chuva tamborilava nas vidraças enquanto ela abria o caderno pela primeira vez.',
  },
  {
    id: 'Aoede',
    label: 'Aoede',
    shortName: 'Aoede',
    locale: 'multi',
    localeLabel: 'Multilíngue',
    tone: 'Calorosa e fluida',
    recommendedFor: 'Narrativas envolventes e crônicas',
    sampleText: 'Uma noite destas, vindo da cidade, encontrei no trem um rapaz que eu conhecia de vista.',
  },
  {
    id: 'Charon',
    label: 'Charon',
    shortName: 'Charon',
    locale: 'multi',
    localeLabel: 'Multilíngue',
    tone: 'Grave e informativa',
    recommendedFor: 'Não-ficção, história e ensaios',
    sampleText: 'Ao longo dos séculos, cada biblioteca preservou mais do que papel: guardou vozes inteiras.',
  },
  {
    id: 'Puck',
    label: 'Puck',
    shortName: 'Puck',
    locale: 'multi',
    localeLabel: 'Multilíngue',
    tone: 'Leve e animada',
    recommendedFor: 'Diálogos vibrantes e contos',
    sampleText: '— Não me diga que você realmente acreditou nessa história toda! — riu ele, fechando o mapa.',
  },
  {
    id: 'Fenrir',
    label: 'Fenrir',
    shortName: 'Fenrir',
    locale: 'multi',
    localeLabel: 'Multilíngue',
    tone: 'Intensa e dramática',
    recommendedFor: 'Suspense, mistério e aventura',
    sampleText: 'No corredor silencioso, o relógio parou exatamente quando a última luz se apagou.',
  },
  {
    id: 'Orus',
    label: 'Orus',
    shortName: 'Orus',
    locale: 'multi',
    localeLabel: 'Multilíngue',
    tone: 'Estável e serena',
    recommendedFor: 'Estudo, técnicos e leitura longa',
    sampleText: 'Compreender o ritmo de uma boa leitura depende tanto das pausas quanto das palavras.',
  },
  {
    id: 'Leda',
    label: 'Leda',
    shortName: 'Leda',
    locale: 'multi',
    localeLabel: 'Multilíngue',
    tone: 'Suave e intimista',
    recommendedFor: 'Poesia e leitura noturna',
    sampleText: 'A casa inteira descansava sob a luz baixa da varanda, entre lembranças antigas.',
  },
  {
    id: 'Zephyr',
    label: 'Zephyr',
    shortName: 'Zephyr',
    locale: 'multi',
    localeLabel: 'Multilíngue',
    tone: 'Clara e contemporânea',
    recommendedFor: 'Artigos e livros de negócios',
    sampleText: 'Pequenas decisões consistentes transformam projetos complexos em resultados duradouros.',
  },
] as const;

export const EDGE_NEURAL_VOICES: readonly VoiceOption[] = [
  {
    id: 'pt-BR-ThalitaMultilingualNeural',
    label: 'Thalita (PT-BR · Multilíngue)',
    shortName: 'Thalita',
    locale: 'pt-BR',
    localeLabel: 'PT-BR · Multilíngue',
    tone: 'Muito natural e expressiva',
    recommendedFor: 'Melhor voz gratuita para livros em português',
    sampleText: 'Uma noite destas, vindo da cidade, encontrei no trem um rapaz que eu conhecia de vista.',
  },
  {
    id: 'pt-BR-AntonioNeural',
    label: 'Antonio (PT-BR)',
    shortName: 'Antonio',
    locale: 'pt-BR',
    localeLabel: 'PT-BR',
    tone: 'Masculina grave e equilibrada',
    recommendedFor: 'Audiolivros longos, não-ficção e diálogos masculinos',
    sampleText: 'O meu fim evidente era atar as duas pontas da vida e restaurar na velhice a adolescência.',
  },
  {
    id: 'pt-BR-FranciscaNeural',
    label: 'Francisca (PT-BR)',
    shortName: 'Francisca',
    locale: 'pt-BR',
    localeLabel: 'PT-BR',
    tone: 'Feminina calorosa e clara',
    recommendedFor: 'Ficção, crônicas e leitura diária',
    sampleText: 'Na tarde tranquila da varanda, cada página virada trazia um novo detalhe daquela memória.',
  },
  {
    id: 'pt-PT-RaquelNeural',
    label: 'Raquel (PT-PT)',
    shortName: 'Raquel',
    locale: 'pt-PT',
    localeLabel: 'PT-PT',
    tone: 'Português europeu suave',
    recommendedFor: 'Obras em português de Portugal',
    sampleText: 'Pela janela aberta entrava a brisa do rio, enquanto o livro repousava sobre a mesa.',
  },
  {
    id: 'pt-PT-DuarteNeural',
    label: 'Duarte (PT-PT)',
    shortName: 'Duarte',
    locale: 'pt-PT',
    localeLabel: 'PT-PT',
    tone: 'Português europeu firme',
    recommendedFor: 'Clássicos e ensaios em PT-PT',
    sampleText: 'Há livros que nos acompanham pela vida inteira e mudam de sentido a cada nova leitura.',
  },
  {
    id: 'en-US-AndrewMultilingualNeural',
    label: 'Andrew (EN-US · Multilíngue)',
    shortName: 'Andrew',
    locale: 'en-US',
    localeLabel: 'EN-US · Multilíngue',
    tone: 'Masculina natural',
    recommendedFor: 'Livros em inglês e termos técnicos',
    sampleText: 'The evening train slowed down as the city lights began to shimmer across the river.',
  },
  {
    id: 'en-US-AvaMultilingualNeural',
    label: 'Ava (EN-US · Multilíngue)',
    shortName: 'Ava',
    locale: 'en-US',
    localeLabel: 'EN-US · Multilíngue',
    tone: 'Feminina fluida',
    recommendedFor: 'Ficção e artigos em inglês',
    sampleText: 'She turned the page slowly, listening to the quiet hum of rain against the window.',
  },
  {
    id: 'es-ES-ElviraNeural',
    label: 'Elvira (ES-ES)',
    shortName: 'Elvira',
    locale: 'es-ES',
    localeLabel: 'ES-ES',
    tone: 'Espanhol natural',
    recommendedFor: 'Livros em espanhol',
    sampleText: 'Aquella noche de verano, las páginas del viejo cuaderno volvieron a cobrar vida.',
  },
] as const;

export const DEFAULT_NARRATION_STYLE =
  'Narração de audiolivro literário em português brasileiro natural, com pausas dramáticas sutis, respiração realista e variação orgânica de entonação em diálogos.';

export const NARRATION_STYLE_PRESETS: readonly NarrationStylePreset[] = [
  {
    id: 'literary',
    label: 'Literário natural',
    summary: 'Pausas sutis e variação orgânica em diálogos',
    prompt: DEFAULT_NARRATION_STYLE,
    sampleDirectionNote: 'Tom reflexivo, cadência pausada e íntima',
  },
  {
    id: 'night',
    label: 'Íntimo e noturno',
    summary: 'Cadência calma e suave para leitura à noite',
    prompt:
      'Narração calma, suave e acolhedora para leitura noturna, com ritmo pausado, transições delicadas e entonação serena sem sobressaltos.',
    sampleDirectionNote: 'Voz baixa e serena, desacelerando no final da frase',
  },
  {
    id: 'theatrical',
    label: 'Teatral e expressivo',
    summary: 'Contraste marcado entre narrador e personagens',
    prompt:
      'Narração expressiva de audiolivro dramatizado, com forte contraste emocional entre narrador e personagens, pausas de suspense e ênfase viva nos diálogos.',
    sampleDirectionNote: 'Ênfase dramática com pausa breve antes da resposta',
  },
  {
    id: 'didactic',
    label: 'Claro e didático',
    summary: 'Dicção limpa para estudo, ensaios e não-ficção',
    prompt:
      'Narração clara, articulada e equilibrada para não-ficção e estudo, com cadência constante, ênfase nos conceitos-chave e pausas breves entre ideias.',
    sampleDirectionNote: 'Ritmo estável e articulado destacando a ideia central',
  },
  {
    id: 'brisk',
    label: 'Ritmo ágil',
    summary: 'Fluidez contínua e pausas enxutas',
    prompt:
      'Narração fluida, contemporânea e dinâmica, com pausas enxutas e energia constante para manter o ritmo envolvente sem perder a clareza.',
    sampleDirectionNote: 'Cadência leve e conversacional, ritmo fluido',
  },
] as const;

export const VOICE_PREVIEW_SCENES: readonly VoicePreviewScene[] = [
  {
    id: 'romance',
    label: 'Romance',
    narratorText:
      'Uma noite destas, vindo da cidade para o Engenho Novo, encontrei no trem um rapaz que eu conhecia de vista.',
    narratorHint: 'Tom reflexivo e caloroso, cadência literária natural.',
    dialogueText: '— Continue — disse ele, fechando o caderno com um sorriso discreto.',
    dialogueHint: 'Fala direta educada e natural.',
  },
  {
    id: 'suspense',
    label: 'Suspense',
    narratorText:
      'A lanterna tremeu sobre a escrivaninha antiga quando o envelope sem remetente deslizou do livro.',
    narratorHint: 'Tom grave e contido, criando tensão suave.',
    dialogueText: '— Ninguém deveria ter encontrado esta carta hoje — murmurou ela.',
    dialogueHint: 'Voz baixa, tensa e urgente.',
  },
  {
    id: 'nonfiction',
    label: 'Não-ficção',
    narratorText:
      'Ouvir uma obra bem narrada transforma deslocamentos comuns em horas tranquilas de imersão.',
    narratorHint: 'Tom claro, informativo e equilibrado.',
    dialogueText: '— E cada capítulo ganha novo ritmo quando a voz acompanha o sentido do texto.',
    dialogueHint: 'Tom conversacional e sereno.',
  },
] as const;

export const DEFAULT_GEMINI_TTS_MODEL = 'gemini-3.8-flash-tts';
export const DEFAULT_GEMINI_LLM_MODEL = 'gemini-3.5-flash-lite';
export const DEFAULT_EDGE_VOICE = 'pt-BR-ThalitaMultilingualNeural';
export const DEFAULT_EDGE_SECONDARY_VOICE = 'pt-BR-AntonioNeural';
export const DEFAULT_MULTILINGUAL_EDGE_SECONDARY_VOICE = 'en-US-AndrewMultilingualNeural';
export const DEFAULT_ENGLISH_EDGE_VOICE = 'en-US-AvaMultilingualNeural';
export const DEFAULT_SPANISH_EDGE_VOICE = 'es-ES-ElviraNeural';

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

export function findVoiceOption(
  provider: TtsProviderId,
  voiceId: string
): VoiceOption | undefined {
  const list =
    provider === 'edge' ? EDGE_NEURAL_VOICES : provider === 'gemini' ? GEMINI_VOICES : [];
  return list.find((v) => v.id === voiceId);
}

/**
 * Resolves the effective voice ID for a segment. When the user is on the default PT-BR
 * Edge Neural voices and opens a book in English, Spanish, or another non-Portuguese
 * language, automatically adapts to compatible multilingual voices so new users get
 * natural narration and dialogues without touching settings.
 */
export function resolveVoiceForSegment(
  settings: Pick<UserAiSettings, 'ttsProvider' | 'voiceName' | 'secondaryVoiceName'>,
  speaker: 'narrator' | 'dialogue',
  bookLanguage?: string
): string {
  const rawVoice =
    speaker === 'dialogue' && settings.secondaryVoiceName
      ? settings.secondaryVoiceName
      : settings.voiceName;

  if (settings.ttsProvider !== 'edge') {
    return rawVoice;
  }

  const lang = (bookLanguage ?? '').trim().toLowerCase();
  if (!lang || lang.startsWith('pt')) {
    return rawVoice;
  }

  if (speaker === 'dialogue' && rawVoice === DEFAULT_EDGE_SECONDARY_VOICE) {
    return DEFAULT_MULTILINGUAL_EDGE_SECONDARY_VOICE;
  }
  if (speaker === 'narrator' && rawVoice === DEFAULT_EDGE_VOICE) {
    if (lang.startsWith('en')) return DEFAULT_ENGLISH_EDGE_VOICE;
    if (lang.startsWith('es')) return DEFAULT_SPANISH_EDGE_VOICE;
  }

  return rawVoice;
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
    narrationStyle: DEFAULT_NARRATION_STYLE,
    theme: 'paper',
    fontSize: 20,
    playbackRate: 1.0,
    updatedAt: new Date().toISOString(),
  };
}
