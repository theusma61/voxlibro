import { useCallback, useEffect, useRef, useState } from 'react';
import type { LocalSecretCredentials, UserAiSettings } from '../../shared/domain/settings';
import { synthesizeSegmentAudio } from '../services/api-client';

export type PreviewPlaybackStatus = 'idle' | 'loading' | 'playing';
export type SceneRole = 'narrator' | 'dialogue';

export interface SingleVoicePreviewParams {
  previewId: string;
  voiceName: string;
  text: string;
  language?: string;
  styleHint?: string;
  speaker?: SceneRole;
  settings: UserAiSettings;
  credentials: LocalSecretCredentials;
}

export interface ScenePreviewParams {
  narratorVoice: string;
  dialogueVoice: string;
  narratorText: string;
  narratorHint?: string;
  dialogueText: string;
  dialogueHint?: string;
  language?: string;
  settings: UserAiSettings;
  credentials: LocalSecretCredentials;
}

const MAX_CACHED_PREVIEWS = 32;

function buildPreviewCacheKey(params: {
  settings: UserAiSettings;
  voiceName: string;
  text: string;
  speaker: SceneRole;
  styleHint?: string;
  language: string;
}): string {
  const { settings, voiceName, text, speaker, styleHint, language } = params;
  return [
    settings.ttsProvider,
    settings.ttsModel,
    settings.customTtsBaseUrl,
    voiceName,
    speaker,
    language,
    styleHint ?? '',
    settings.narrationStyle,
    text,
  ].join('::');
}

function speakWithBrowser(
  text: string,
  voiceName: string,
  language: string,
  onStart: () => void
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      reject(new Error('Este navegador não suporta síntese de voz offline.'));
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = language || 'pt-BR';

    const voices = window.speechSynthesis.getVoices();
    const matched =
      voices.find((v) => v.voiceURI === voiceName || v.name === voiceName) ||
      voices.find(
        (v) =>
          v.lang.toLowerCase().startsWith('pt-br') &&
          /google|natural|luciana|francisca/i.test(v.name)
      ) ||
      voices.find((v) => v.lang.toLowerCase().startsWith('pt'));

    if (matched) {
      utterance.voice = matched;
      utterance.lang = matched.lang;
    }

    let settled = false;
    utterance.onstart = () => onStart();
    utterance.onend = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    utterance.onerror = (event) => {
      if (settled) return;
      settled = true;
      if (event.error === 'canceled' || event.error === 'interrupted') {
        resolve();
        return;
      }
      reject(new Error('Não foi possível reproduzir esta voz do navegador.'));
    };

    window.speechSynthesis.speak(utterance);
  });
}

export function useVoicePreview() {
  const [activePreviewId, setActivePreviewId] = useState<string | null>(null);
  const [activeSceneRole, setActiveSceneRole] = useState<SceneRole | null>(null);
  const [status, setStatus] = useState<PreviewPlaybackStatus>('idle');
  const [error, setError] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const runIdRef = useRef(0);
  const cacheRef = useRef<Map<string, string>>(new Map());
  const activePreviewIdRef = useRef<string | null>(null);
  const statusRef = useRef<PreviewPlaybackStatus>('idle');

  activePreviewIdRef.current = activePreviewId;
  statusRef.current = status;

  const getAudioElement = useCallback((): HTMLAudioElement => {
    if (!audioRef.current) {
      const el = new Audio();
      el.preload = 'auto';
      audioRef.current = el;
    }
    return audioRef.current;
  }, []);

  const stopInternal = useCallback((clearErr = false) => {
    runIdRef.current += 1;

    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }

    const audio = audioRef.current;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }

    setActivePreviewId(null);
    setActiveSceneRole(null);
    setStatus('idle');
    if (clearErr) setError(null);
  }, []);

  const stop = useCallback(() => {
    stopInternal(false);
  }, [stopInternal]);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  useEffect(() => {
    const cache = cacheRef.current;
    return () => {
      stopInternal(false);
      for (const url of cache.values()) {
        URL.revokeObjectURL(url);
      }
      cache.clear();
    };
  }, [stopInternal]);

  const fetchPreviewUrl = useCallback(
    async (params: {
      voiceName: string;
      text: string;
      speaker: SceneRole;
      styleHint?: string;
      language: string;
      settings: UserAiSettings;
      credentials: LocalSecretCredentials;
      signal: AbortSignal;
    }): Promise<string> => {
      const key = buildPreviewCacheKey(params);
      const cached = cacheRef.current.get(key);
      if (cached) return cached;

      const effectiveSettings: UserAiSettings = {
        ...params.settings,
        voiceName: params.voiceName,
        secondaryVoiceName: params.voiceName,
      };

      const blob = await synthesizeSegmentAudio({
        segment: {
          id: `preview-${params.speaker}`,
          text: params.text,
          speaker: params.speaker,
          styleHint: params.styleHint,
        },
        language: params.language,
        settings: effectiveSettings,
        credentials: params.credentials,
        explicitVoiceName: params.voiceName,
        signal: params.signal,
      });

      const objectUrl = URL.createObjectURL(blob);
      if (cacheRef.current.size >= MAX_CACHED_PREVIEWS) {
        const oldestKey = cacheRef.current.keys().next().value;
        if (oldestKey) {
          const oldestUrl = cacheRef.current.get(oldestKey);
          if (oldestUrl) URL.revokeObjectURL(oldestUrl);
          cacheRef.current.delete(oldestKey);
        }
      }
      cacheRef.current.set(key, objectUrl);
      return objectUrl;
    },
    []
  );

  const playAudioUrl = useCallback(
    (url: string, runId: number): Promise<void> => {
      return new Promise<void>((resolve, reject) => {
        if (runIdRef.current !== runId) {
          resolve();
          return;
        }
        const audio = getAudioElement();
        audio.onended = () => {
          audio.onended = null;
          audio.onerror = null;
          resolve();
        };
        audio.onerror = () => {
          audio.onended = null;
          audio.onerror = null;
          reject(new Error('Não foi possível reproduzir o áudio de prévia.'));
        };
        audio.src = url;
        void audio
          .play()
          .then(() => {
            if (runIdRef.current === runId) {
              setStatus('playing');
            }
          })
          .catch((err) => {
            reject(
              err instanceof Error
                ? err
                : new Error('Toque novamente para liberar a reprodução de áudio.')
            );
          });
      });
    },
    [getAudioElement]
  );

  const playSingleVoice = useCallback(
    async (params: SingleVoicePreviewParams): Promise<void> => {
      if (activePreviewIdRef.current === params.previewId && statusRef.current !== 'idle') {
        stopInternal(false);
        return;
      }

      stopInternal(true);
      const runId = runIdRef.current;
      const controller = new AbortController();
      abortRef.current = controller;

      setActivePreviewId(params.previewId);
      setActiveSceneRole(null);
      setStatus('loading');

      const language = params.language || 'pt-BR';
      const speaker: SceneRole = params.speaker ?? 'narrator';

      try {
        if (params.settings.ttsProvider === 'browser') {
          await speakWithBrowser(params.text, params.voiceName, language, () => {
            if (runIdRef.current === runId) setStatus('playing');
          });
        } else {
          const url = await fetchPreviewUrl({
            voiceName: params.voiceName,
            text: params.text,
            speaker,
            styleHint: params.styleHint,
            language,
            settings: params.settings,
            credentials: params.credentials,
            signal: controller.signal,
          });
          if (runIdRef.current !== runId) return;
          await playAudioUrl(url, runId);
        }

        if (runIdRef.current === runId) {
          setActivePreviewId(null);
          setActiveSceneRole(null);
          setStatus('idle');
        }
      } catch (err) {
        if (runIdRef.current !== runId) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setActivePreviewId(null);
        setActiveSceneRole(null);
        setStatus('idle');
        setError(err instanceof Error ? err.message : 'Erro ao gerar prévia da voz.');
      }
    },
    [fetchPreviewUrl, playAudioUrl, stopInternal]
  );

  const playScene = useCallback(
    async (params: ScenePreviewParams): Promise<void> => {
      if (activePreviewIdRef.current === 'scene' && statusRef.current !== 'idle') {
        stopInternal(false);
        return;
      }

      stopInternal(true);
      const runId = runIdRef.current;
      const controller = new AbortController();
      abortRef.current = controller;

      const language = params.language || 'pt-BR';
      const resolvedDialogueVoice = params.dialogueVoice || params.narratorVoice;

      setActivePreviewId('scene');
      setActiveSceneRole('narrator');
      setStatus('loading');

      try {
        if (params.settings.ttsProvider === 'browser') {
          await speakWithBrowser(params.narratorText, params.narratorVoice, language, () => {
            if (runIdRef.current === runId) {
              setActiveSceneRole('narrator');
              setStatus('playing');
            }
          });
          if (runIdRef.current !== runId) return;

          setActiveSceneRole('dialogue');
          setStatus('loading');
          await speakWithBrowser(params.dialogueText, resolvedDialogueVoice, language, () => {
            if (runIdRef.current === runId) {
              setActiveSceneRole('dialogue');
              setStatus('playing');
            }
          });
        } else {
          const narratorUrl = await fetchPreviewUrl({
            voiceName: params.narratorVoice,
            text: params.narratorText,
            speaker: 'narrator',
            styleHint: params.narratorHint,
            language,
            settings: params.settings,
            credentials: params.credentials,
            signal: controller.signal,
          });
          if (runIdRef.current !== runId) return;

          // Prefetch dialogue turn in parallel while narrator speaks for a seamless transition
          const dialogueUrlPromise = fetchPreviewUrl({
            voiceName: resolvedDialogueVoice,
            text: params.dialogueText,
            speaker: 'dialogue',
            styleHint: params.dialogueHint,
            language,
            settings: params.settings,
            credentials: params.credentials,
            signal: controller.signal,
          });

          await playAudioUrl(narratorUrl, runId);
          if (runIdRef.current !== runId) return;

          setActiveSceneRole('dialogue');
          setStatus('loading');
          const dialogueUrl = await dialogueUrlPromise;
          if (runIdRef.current !== runId) return;

          await playAudioUrl(dialogueUrl, runId);
        }

        if (runIdRef.current === runId) {
          setActivePreviewId(null);
          setActiveSceneRole(null);
          setStatus('idle');
        }
      } catch (err) {
        if (runIdRef.current !== runId) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setActivePreviewId(null);
        setActiveSceneRole(null);
        setStatus('idle');
        setError(err instanceof Error ? err.message : 'Erro ao reproduzir cena de prévia.');
      }
    },
    [fetchPreviewUrl, playAudioUrl, stopInternal]
  );

  return {
    activePreviewId,
    activeSceneRole,
    status,
    error,
    playSingleVoice,
    playScene,
    stop,
    clearError,
  };
}
