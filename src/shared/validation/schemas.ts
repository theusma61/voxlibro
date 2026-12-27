import type { BookRecord, ChapterRecord, SourceFormat } from '../domain/book.js';
import {
  DEFAULT_EDGE_SECONDARY_VOICE,
  DEFAULT_EDGE_VOICE,
  DEFAULT_GEMINI_LLM_MODEL,
  DEFAULT_GEMINI_TTS_MODEL,
  type LlmProviderId,
  type ReaderTheme,
  type TtsProviderId,
  type UserAiSettings,
} from '../domain/settings.js';
import { ValidationError } from '../domain/errors.js';

const VALID_FORMATS = new Set<SourceFormat>(['epub', 'pdf', 'txt', 'md']);
const VALID_TTS_PROVIDERS = new Set<TtsProviderId>(['gemini', 'edge', 'openai-compatible', 'browser']);
const VALID_LLM_PROVIDERS = new Set<LlmProviderId>(['gemini', 'ollama', 'none']);
const VALID_THEMES = new Set<ReaderTheme>(['paper', 'sepia', 'ink']);

export const LIMITS = {
  MAX_UPLOAD_BYTES: 20 * 1024 * 1024, // 20 MB per book upload
  MAX_BOOK_TITLE: 240,
  MAX_AUTHOR_NAME: 160,
  MAX_CHAPTERS: 500,
  MAX_SEGMENTS_PER_CHAPTER: 600,
  MAX_SEGMENT_TEXT: 1200,
  MAX_STYLE_HINT: 240,
  MAX_URL_LENGTH: 240,
  MAX_COVER_DATA_URL: 200_000, // ~150 KB image as base64 data URL (safe for Firestore & Media Session)
  MIN_FONT_SIZE: 14,
  MAX_FONT_SIZE: 28,
  MIN_PLAYBACK_RATE: 0.5,
  MAX_PLAYBACK_RATE: 2.5,
} as const;

const VALID_COVER_DATA_URL_PREFIX = /^data:image\/(jpeg|png|webp|gif);base64,/i;

export function isValidCoverDataUrl(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= LIMITS.MAX_COVER_DATA_URL &&
    VALID_COVER_DATA_URL_PREFIX.test(value)
  );
}

export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function sanitizeString(value: unknown, maxLength: number, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  return value.trim().slice(0, maxLength);
}

export function isAllowedCustomEndpoint(rawUrl: string): boolean {
  if (!rawUrl) return true;
  if (rawUrl.length > LIMITS.MAX_URL_LENGTH) return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function assertSafeExternalUrl(rawUrl: string, label: string): string {
  const trimmed = rawUrl.trim();
  if (!isAllowedCustomEndpoint(trimmed) || !trimmed) {
    throw new ValidationError(`${label} precisa ser uma URL válida (http:// ou https://).`);
  }
  const parsed = new URL(trimmed);
  const host = parsed.hostname.toLowerCase();
  // Prevent cloud metadata SSRF inside hosted environments
  if (
    host === '169.254.169.254' ||
    host === 'metadata.google.internal' ||
    host === 'metadata.goog' ||
    host.endsWith('.internal')
  ) {
    throw new ValidationError(`${label} aponta para um endereço de rede bloqueado por segurança.`);
  }
  return trimmed.replace(/\/+$/, '');
}

export function validateBookForPersistence(book: Omit<BookRecord, 'id'>): Omit<BookRecord, 'id'> {
  if (!book.ownerId || book.ownerId.length > 128) {
    throw new ValidationError('Identificador de usuário inválido.');
  }
  if (!VALID_FORMATS.has(book.sourceFormat)) {
    throw new ValidationError('Formato de arquivo não suportado.');
  }
  const coverImage = isValidCoverDataUrl(book.coverImage) ? book.coverImage : undefined;
  return {
    ownerId: book.ownerId,
    title: sanitizeString(book.title, LIMITS.MAX_BOOK_TITLE, 'Livro sem título'),
    author: sanitizeString(book.author, LIMITS.MAX_AUTHOR_NAME, 'Autor desconhecido'),
    sourceFormat: book.sourceFormat,
    language: sanitizeString(book.language, 20, 'pt-BR'),
    chapterCount: clampNumber(Math.round(book.chapterCount), 1, LIMITS.MAX_CHAPTERS),
    totalSegments: clampNumber(Math.round(book.totalSegments), 1, 50000),
    totalWords: clampNumber(Math.round(book.totalWords), 1, 2000000),
    coverHue: clampNumber(Math.round(book.coverHue), 0, 360),
    ...(coverImage ? { coverImage } : {}),
    currentChapterIndex: clampNumber(Math.round(book.currentChapterIndex), 0, LIMITS.MAX_CHAPTERS - 1),
    currentSegmentIndex: clampNumber(Math.round(book.currentSegmentIndex), 0, 50000),
    playbackRate: clampNumber(book.playbackRate, LIMITS.MIN_PLAYBACK_RATE, LIMITS.MAX_PLAYBACK_RATE),
    createdAt: sanitizeString(book.createdAt, 40, new Date().toISOString()),
    updatedAt: sanitizeString(book.updatedAt, 40, new Date().toISOString()),
  };
}

export function validateChapterForPersistence(chapter: Omit<ChapterRecord, 'id'>): Omit<ChapterRecord, 'id'> {
  if (!chapter.ownerId || !chapter.bookId) {
    throw new ValidationError('Capítulo inválido: ownerId e bookId são obrigatórios.');
  }
  const safeSegments = chapter.segments.slice(0, LIMITS.MAX_SEGMENTS_PER_CHAPTER).map((seg, idx) => ({
    id: sanitizeString(seg.id, 64, `seg-${idx}`),
    text: sanitizeString(seg.text, LIMITS.MAX_SEGMENT_TEXT),
    speaker: seg.speaker === 'dialogue' ? ('dialogue' as const) : ('narrator' as const),
    ...(seg.speakerName ? { speakerName: sanitizeString(seg.speakerName, 60) } : {}),
    ...(seg.styleHint ? { styleHint: sanitizeString(seg.styleHint, LIMITS.MAX_STYLE_HINT) } : {}),
    ...(typeof seg.pauseAfterMs === 'number'
      ? { pauseAfterMs: clampNumber(Math.round(seg.pauseAfterMs), 0, 2000) }
      : {}),
  })).filter((seg) => seg.text.length > 0);

  return {
    ownerId: chapter.ownerId,
    bookId: chapter.bookId,
    index: clampNumber(Math.round(chapter.index), 0, LIMITS.MAX_CHAPTERS - 1),
    title: sanitizeString(chapter.title, LIMITS.MAX_BOOK_TITLE, `Capítulo ${chapter.index + 1}`),
    segments: safeSegments,
    directed: Boolean(chapter.directed),
    createdAt: sanitizeString(chapter.createdAt, 40, new Date().toISOString()),
    updatedAt: sanitizeString(chapter.updatedAt, 40, new Date().toISOString()),
  };
}

export function validateSettingsForPersistence(settings: UserAiSettings): UserAiSettings {
  if (!settings.ownerId || settings.ownerId.length > 128) {
    throw new ValidationError('ownerId inválido para configurações.');
  }
  const ttsProvider: TtsProviderId = VALID_TTS_PROVIDERS.has(settings.ttsProvider)
    ? settings.ttsProvider
    : 'edge';
  const llmProvider: LlmProviderId = VALID_LLM_PROVIDERS.has(settings.llmProvider)
    ? settings.llmProvider
    : 'none';
  const theme: ReaderTheme = VALID_THEMES.has(settings.theme) ? settings.theme : 'paper';

  const ollamaBaseUrl = sanitizeString(settings.ollamaBaseUrl, LIMITS.MAX_URL_LENGTH);
  const customTtsBaseUrl = sanitizeString(settings.customTtsBaseUrl, LIMITS.MAX_URL_LENGTH);

  if (ollamaBaseUrl && !isAllowedCustomEndpoint(ollamaBaseUrl)) {
    throw new ValidationError('URL do Ollama inválida. Use http:// ou https://.');
  }
  if (customTtsBaseUrl && !isAllowedCustomEndpoint(customTtsBaseUrl)) {
    throw new ValidationError('URL do servidor TTS local inválida. Use http:// ou https://.');
  }

  return {
    ownerId: settings.ownerId,
    ttsProvider,
    ttsModel: sanitizeString(
      settings.ttsModel,
      120,
      ttsProvider === 'edge' ? 'edge-neural' : DEFAULT_GEMINI_TTS_MODEL
    ),
    voiceName: sanitizeString(
      settings.voiceName,
      80,
      ttsProvider === 'edge' ? DEFAULT_EDGE_VOICE : 'Aoede'
    ),
    secondaryVoiceName: sanitizeString(
      settings.secondaryVoiceName,
      80,
      ttsProvider === 'edge' ? DEFAULT_EDGE_SECONDARY_VOICE : 'Charon'
    ),
    llmProvider,
    llmModel: sanitizeString(settings.llmModel, 120, DEFAULT_GEMINI_LLM_MODEL),
    ollamaBaseUrl,
    customTtsBaseUrl,
    enableDirection: llmProvider !== 'none' && Boolean(settings.enableDirection),
    narrationStyle: sanitizeString(settings.narrationStyle, LIMITS.MAX_STYLE_HINT),
    theme,
    fontSize: clampNumber(Math.round(settings.fontSize), LIMITS.MIN_FONT_SIZE, LIMITS.MAX_FONT_SIZE),
    playbackRate: clampNumber(settings.playbackRate, LIMITS.MIN_PLAYBACK_RATE, LIMITS.MAX_PLAYBACK_RATE),
    updatedAt: new Date().toISOString(),
  };
}
