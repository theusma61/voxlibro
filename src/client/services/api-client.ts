import type { DirectedSegmentCue, NarrationSegment, ParsedBookDraft } from '../../shared/domain/book';
import {
  resolveVoiceForSegment,
  type LocalSecretCredentials,
  type UserAiSettings,
} from '../../shared/domain/settings';
import { auth } from '../firebase/firebase';

async function buildAuthHeaders(creds?: LocalSecretCredentials): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  const user = auth.currentUser;
  if (user) {
    try {
      const token = await user.getIdToken();
      headers.Authorization = `Bearer ${token}`;
    } catch {
      // Allow unauthenticated demo fallback when token retrieval fails
    }
  }
  if (creds?.geminiApiKey?.trim()) {
    headers['X-Gemini-Api-Key'] = creds.geminiApiKey.trim();
  }
  if (creds?.customTtsApiKey?.trim()) {
    headers['X-Custom-Tts-Api-Key'] = creds.customTtsApiKey.trim();
  }
  if (creds?.ollamaApiKey?.trim()) {
    headers['X-Ollama-Api-Key'] = creds.ollamaApiKey.trim();
  }
  return headers;
}

async function parseErrorResponse(response: Response): Promise<Error> {
  try {
    const body = (await response.json()) as { error?: { message?: string } };
    return new Error(body.error?.message || `Erro HTTP ${response.status}`);
  } catch {
    return new Error(`Erro HTTP ${response.status}`);
  }
}

export async function fetchServerHealth(): Promise<{ hasServerGeminiKey: boolean }> {
  const res = await fetch('/api/health');
  if (!res.ok) return { hasServerGeminiKey: false };
  const data = (await res.json()) as { hasServerGeminiKey?: boolean };
  return { hasServerGeminiKey: Boolean(data.hasServerGeminiKey) };
}

export async function parseUploadedDocument(
  file: File,
  language = 'pt-BR'
): Promise<ParsedBookDraft> {
  const headers = await buildAuthHeaders();
  const formData = new FormData();
  formData.append('file', file);
  formData.append('language', language);

  const response = await fetch('/api/documents/parse', {
    method: 'POST',
    headers,
    body: formData,
  });

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  return (await response.json()) as ParsedBookDraft;
}

export async function requestNarrationDirection(params: {
  segments: NarrationSegment[];
  bookTitle: string;
  language: string;
  settings: UserAiSettings;
  credentials: LocalSecretCredentials;
}): Promise<DirectedSegmentCue[]> {
  const headers = await buildAuthHeaders(params.credentials);
  headers['Content-Type'] = 'application/json';

  const response = await fetch('/api/narration/direct', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      provider: params.settings.llmProvider,
      model: params.settings.llmModel,
      ollamaBaseUrl: params.settings.ollamaBaseUrl,
      language: params.language,
      bookTitle: params.bookTitle,
      globalStyle: params.settings.narrationStyle,
      segments: params.segments,
    }),
  });

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const data = (await response.json()) as { cues: DirectedSegmentCue[] };
  return data.cues;
}

export async function synthesizeSegmentAudio(params: {
  segment: NarrationSegment;
  language: string;
  settings: UserAiSettings;
  credentials: LocalSecretCredentials;
  explicitVoiceName?: string;
  signal?: AbortSignal;
}): Promise<Blob> {
  const headers = await buildAuthHeaders(params.credentials);
  headers['Content-Type'] = 'application/json';

  const chosenVoice =
    params.explicitVoiceName ||
    resolveVoiceForSegment(params.settings, params.segment.speaker, params.language);

  const response = await fetch('/api/narration/synthesize', {
    method: 'POST',
    headers,
    signal: params.signal,
    body: JSON.stringify({
      provider: params.settings.ttsProvider,
      model: params.settings.ttsModel,
      voiceName: chosenVoice,
      customTtsBaseUrl: params.settings.customTtsBaseUrl,
      text: params.segment.text,
      language: params.language,
      styleHint: params.segment.styleHint,
      globalStyle: params.settings.narrationStyle,
      speaker: params.segment.speaker,
      speed: 1.0,
    }),
  });

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return response.blob();
}

export async function testAiProvider(params: {
  kind: 'tts' | 'llm';
  settings: UserAiSettings;
  credentials: LocalSecretCredentials;
}): Promise<{ ok: boolean; detail: string }> {
  const headers = await buildAuthHeaders(params.credentials);
  headers['Content-Type'] = 'application/json';

  const response = await fetch('/api/narration/test-provider', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      kind: params.kind,
      provider: params.kind === 'tts' ? params.settings.ttsProvider : params.settings.llmProvider,
      model: params.kind === 'tts' ? params.settings.ttsModel : params.settings.llmModel,
      voiceName: params.settings.voiceName,
      ollamaBaseUrl: params.settings.ollamaBaseUrl,
      customTtsBaseUrl: params.settings.customTtsBaseUrl,
    }),
  });

  if (!response.ok) {
    const err = await parseErrorResponse(response);
    return { ok: false, detail: err.message };
  }
  return (await response.json()) as { ok: boolean; detail: string };
}

export async function fetchAvailableGeminiModels(
  credentials: LocalSecretCredentials
): Promise<{
  ttsModels: Array<{ id: string; label: string }>;
  llmModels: Array<{ id: string; label: string }>;
}> {
  const headers = await buildAuthHeaders(credentials);
  const response = await fetch('/api/narration/gemini-models', { headers });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  return (await response.json()) as {
    ttsModels: Array<{ id: string; label: string }>;
    llmModels: Array<{ id: string; label: string }>;
  };
}
