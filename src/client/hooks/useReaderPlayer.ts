import { useCallback, useEffect, useRef, useState } from 'react';
import type { BookRecord, ChapterRecord, NarrationSegment } from '../../shared/domain/book';
import {
  resolveVoiceForSegment,
  type LocalSecretCredentials,
  type UserAiSettings,
} from '../../shared/domain/settings';
import {
  buildAudioCacheKey,
  getCachedAudioBlob,
  putCachedAudioBlob,
} from '../audio/audio-cache';
import {
  stitchSegmentsToContinuousTrack,
  type StitchedAudioTrack,
} from '../audio/seamless-stitcher';
import { createSilentWavBlobUrl } from '../audio/silent-keepalive';
import { getCoverMimeType } from '../lib/cover-image';
import { formatFriendlyError } from '../lib/error-messages';
import { synthesizeSegmentAudio } from '../services/api-client';

export type PlaybackStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error';

export interface ReaderPlayerState {
  chapterIndex: number;
  segmentIndex: number;
  status: PlaybackStatus;
  errorMessage: string | null;
  cachedSegmentIds: ReadonlySet<string>;
  bufferedAheadCount: number;
  playbackRate: number;
  lockScreenSpeedEnabled: boolean;
  playSegment: (chapterIdx: number, segmentIdx: number) => void;
  unlockForAutoPlay: (bookId: string) => void;
  cancelAutoPlay: () => void;
  togglePlayPause: () => void;
  stepSegment: (delta: number) => void;
  stepChapter: (delta: number) => void;
  selectChapter: (chapterIdx: number) => void;
  cyclePlaybackRate: () => void;
  adjustPlaybackRate: (deltaSteps: number) => void;
  toggleLockScreenSpeed: () => void;
  stop: () => void;
}

const SPEED_PRESETS = [0.75, 0.85, 1.0, 1.15, 1.25, 1.5, 1.75, 2.0];
const STITCH_BLOCK_SIZE = 6;
const MAX_MEMORY_BLOBS = 50;

interface SegmentPointer {
  chapterIndex: number;
  segmentIndex: number;
  segment: NarrationSegment;
}

/**
 * Studio-fluid, mobile-lock-screen-safe continuous audiobook player:
 * - Single persistent blessed <audio> element (keeps playing when phone screen is locked)
 * - Trims leading/trailing encoder silence and stitches upcoming blocks of 6 segments into
 *   ONE continuous audio track with exact per-segment timestamps -> 0ms hardware gap between bubbles!
 * - Syncs highlighted bubble, auto-scroll, lock-screen title, and cloud progress via `timeupdate`
 * - Silent hold-loop keep-alive on the SAME <audio> element if network lags while locked
 * - Lock-screen speed control via MediaSession `seekbackward`/`seekforward`
 */
export function useReaderPlayer(params: {
  book: BookRecord | null;
  chapters: ChapterRecord[];
  settings: UserAiSettings;
  credentials: LocalSecretCredentials;
  hasServerGeminiKey: boolean;
  onProgressChange?: (chapterIndex: number, segmentIndex: number, playbackRate: number) => void;
  onNotice?: (message: string) => void;
}): ReaderPlayerState {
  const { book, chapters, settings, credentials, hasServerGeminiKey, onProgressChange, onNotice } =
    params;

  const [chapterIndex, setChapterIndex] = useState(book?.currentChapterIndex ?? 0);
  const [segmentIndex, setSegmentIndex] = useState(book?.currentSegmentIndex ?? 0);
  const [status, setStatus] = useState<PlaybackStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [cachedSegmentIds, setCachedSegmentIds] = useState<Set<string>>(() => new Set());
  const [bufferedAheadCount, setBufferedAheadCount] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(book?.playbackRate ?? settings.playbackRate ?? 1.0);
  const [lockScreenSpeedEnabled, setLockScreenSpeedEnabled] = useState(true);

  // Single persistent unlocked <audio> element + unlocked AudioContext for silence trimming/stitching
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const silentLoopUrlRef = useRef<string | null>(null);
  const isHoldingSilenceRef = useRef(false);

  // Active & next pre-stitched continuous tracks
  const activeTrackRef = useRef<StitchedAudioTrack | null>(null);
  const nextTrackRef = useRef<StitchedAudioTrack | null>(null);
  const nextTrackPromiseRef = useRef<{ startKey: string; promise: Promise<StitchedAudioTrack | null> } | null>(
    null
  );

  // RAM Blob cache + in-flight deduplication map
  const memoryBlobsRef = useRef<Map<string, Blob>>(new Map());
  const inFlightRef = useRef<Map<string, Promise<Blob>>>(new Map());

  const playTokenRef = useRef(0);
  const chapterIndexRef = useRef(chapterIndex);
  const segmentIndexRef = useRef(segmentIndex);
  const playbackRateRef = useRef(playbackRate);
  const statusRef = useRef(status);
  const bookRef = useRef(book);
  const chaptersRef = useRef(chapters);
  const pendingAutoPlayBookIdRef = useRef<string | null>(null);
  const edgeFallbackToBrowserRef = useRef(false);
  const playSegmentRef = useRef<(chIdx: number, segIdx: number) => void>(() => undefined);

  chapterIndexRef.current = chapterIndex;
  segmentIndexRef.current = segmentIndex;
  playbackRateRef.current = playbackRate;
  statusRef.current = status;
  bookRef.current = book;
  chaptersRef.current = chapters;

  const getAudioElement = useCallback((): HTMLAudioElement => {
    if (!audioRef.current) {
      const el = new Audio();
      el.preload = 'auto';
      el.setAttribute('playsinline', 'true');
      el.setAttribute('webkit-playsinline', 'true');
      audioRef.current = el;
    }
    return audioRef.current;
  }, []);

  const getAudioContext = useCallback((): AudioContext | null => {
    if (typeof window === 'undefined') return null;
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      audioCtxRef.current = new Ctor();
    }
    if (audioCtxRef.current.state === 'suspended') {
      void audioCtxRef.current.resume().catch(() => undefined);
    }
    return audioCtxRef.current;
  }, []);

  const getSilentLoopUrl = useCallback((): string => {
    if (!silentLoopUrlRef.current) {
      silentLoopUrlRef.current = createSilentWavBlobUrl(800);
    }
    return silentLoopUrlRef.current;
  }, []);

  const revokeTrack = useCallback((track: StitchedAudioTrack | null) => {
    if (track?.objectUrl) {
      URL.revokeObjectURL(track.objectUrl);
    }
  }, []);

  const syncMediaSessionPosition = useCallback((el?: HTMLAudioElement | null) => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const audio = el ?? audioRef.current;
    if (!audio || isHoldingSilenceRef.current) return;
    if (!('setPositionState' in navigator.mediaSession)) return;
    const duration = audio.duration;
    if (!Number.isFinite(duration) || duration <= 0) return;
    try {
      navigator.mediaSession.setPositionState({
        duration,
        playbackRate: playbackRateRef.current,
        position: Math.min(duration, Math.max(0, audio.currentTime || 0)),
      });
    } catch {
      // Ignore transient position state errors
    }
  }, []);

  const syncMediaSessionMetadata = useCallback(
    (targetBook: BookRecord | null, chIdx: number, segIdx: number, rate: number) => {
      if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !targetBook) return;
      const ch = chaptersRef.current[chIdx];
      const totalInChapter = ch?.segments.length ?? 0;
      const rateLabel = `${rate.toFixed(2).replace(/\.00$/, '.0')}x`;
      try {
        const artwork: MediaImage[] = targetBook.coverImage
          ? [
              {
                src: targetBook.coverImage,
                type: getCoverMimeType(targetBook.coverImage),
              },
            ]
          : [
              {
                src: `${window.location.origin}/icon.svg`,
                sizes: '128x128',
                type: 'image/svg+xml',
              },
            ];
        navigator.mediaSession.metadata = new MediaMetadata({
          title: ch ? `${ch.title} (${segIdx + 1}/${totalInChapter})` : targetBook.title,
          artist: `${targetBook.author} · ${rateLabel}`,
          album: targetBook.title,
          artwork,
        });
      } catch {
        // Ignore browsers without full MediaMetadata artwork support
      }
    },
    []
  );

  const setMediaSessionState = useCallback((state: 'none' | 'paused' | 'playing') => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.playbackState = state;
    } catch {
      // Ignore
    }
  }, []);

  const clearTracksAndMemory = useCallback(() => {
    revokeTrack(activeTrackRef.current);
    revokeTrack(nextTrackRef.current);
    activeTrackRef.current = null;
    nextTrackRef.current = null;
    nextTrackPromiseRef.current = null;
    memoryBlobsRef.current.clear();
    inFlightRef.current.clear();
  }, [revokeTrack]);

  const stopPlayback = useCallback(() => {
    playTokenRef.current += 1;
    isHoldingSilenceRef.current = false;
    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.onloadedmetadata = null;
      audioRef.current.ontimeupdate = null;
      audioRef.current.loop = false;
      audioRef.current.pause();
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setMediaSessionState('paused');
  }, [setMediaSessionState]);

  // Reset Edge -> Browser session fallback whenever user explicitly changes TTS settings
  useEffect(() => {
    edgeFallbackToBrowserRef.current = false;
  }, [
    settings.ttsProvider,
    settings.ttsModel,
    settings.voiceName,
    settings.secondaryVoiceName,
  ]);

  // Reset when switching books or changing provider/voice
  useEffect(() => {
    const isAutoPlayingThisBook =
      Boolean(book?.id) && pendingAutoPlayBookIdRef.current === book?.id;
    if (isAutoPlayingThisBook) {
      playTokenRef.current += 1;
      clearTracksAndMemory();
      setBufferedAheadCount(0);
      setErrorMessage(null);
      setStatus('loading');
      return;
    }
    stopPlayback();
    clearTracksAndMemory();
    setBufferedAheadCount(0);
    setErrorMessage(null);
    setStatus('idle');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    book?.id,
    settings.ttsProvider,
    settings.ttsModel,
    settings.voiceName,
    settings.secondaryVoiceName,
  ]);

  useEffect(() => {
    setChapterIndex(book?.currentChapterIndex ?? 0);
    setSegmentIndex(book?.currentSegmentIndex ?? 0);
    setPlaybackRate(book?.playbackRate ?? settings.playbackRate ?? 1.0);
    setMediaSessionState('none');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book?.id]);

  // Keep active <audio> playbackRate and lock-screen metadata/position synced
  useEffect(() => {
    if (audioRef.current && !isHoldingSilenceRef.current) {
      audioRef.current.playbackRate = playbackRate;
      syncMediaSessionPosition(audioRef.current);
    }
    syncMediaSessionMetadata(
      bookRef.current,
      chapterIndexRef.current,
      segmentIndexRef.current,
      playbackRate
    );
  }, [playbackRate, syncMediaSessionMetadata, syncMediaSessionPosition]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopPlayback();
      clearTracksAndMemory();
      if (silentLoopUrlRef.current) {
        URL.revokeObjectURL(silentLoopUrlRef.current);
        silentLoopUrlRef.current = null;
      }
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        void audioCtxRef.current.close().catch(() => undefined);
      }
    };
  }, [clearTracksAndMemory, stopPlayback]);

  const resolveEffectiveProvider = useCallback((): UserAiSettings['ttsProvider'] => {
    if (settings.ttsProvider === 'gemini') {
      if (credentials.geminiApiKey.trim() || hasServerGeminiKey) return 'gemini';
      return 'browser';
    }
    if (settings.ttsProvider === 'edge' && edgeFallbackToBrowserRef.current) {
      return 'browser';
    }
    return settings.ttsProvider;
  }, [settings.ttsProvider, credentials.geminiApiKey, hasServerGeminiKey]);

  const getCacheKey = useCallback(
    (targetBook: BookRecord, segment: NarrationSegment): string => {
      const voice = resolveVoiceForSegment(settings, segment.speaker, targetBook.language);
      return buildAudioCacheKey({
        bookId: targetBook.id,
        segmentId: segment.id,
        provider: settings.ttsProvider,
        model: settings.ttsModel,
        voiceName: voice,
        styleHint: segment.styleHint,
      });
    },
    [settings]
  );

  const collectPointersFrom = useCallback(
    (startCh: number, startSeg: number, count: number): SegmentPointer[] => {
      const list = chaptersRef.current;
      const result: SegmentPointer[] = [];
      let c = startCh;
      let s = startSeg;
      while (result.length < count) {
        while (c < list.length && s >= list[c].segments.length) {
          c += 1;
          s = 0;
        }
        const seg = list[c]?.segments[s];
        if (!seg) break;
        result.push({ chapterIndex: c, segmentIndex: s, segment: seg });
        s += 1;
      }
      return result;
    },
    []
  );

  const getNextPointerAfter = useCallback(
    (chIdx: number, segIdx: number): SegmentPointer | null => {
      const next = collectPointersFrom(chIdx, segIdx + 1, 1);
      return next[0] ?? null;
    },
    [collectPointersFrom]
  );

  const storeMemoryBlob = useCallback((cacheKey: string, blob: Blob): void => {
    if (memoryBlobsRef.current.has(cacheKey)) return;
    if (memoryBlobsRef.current.size >= MAX_MEMORY_BLOBS) {
      const firstKey = memoryBlobsRef.current.keys().next().value;
      if (firstKey) memoryBlobsRef.current.delete(firstKey);
    }
    memoryBlobsRef.current.set(cacheKey, blob);
  }, []);

  const resolveSegmentBlob = useCallback(
    (targetBook: BookRecord, segment: NarrationSegment): Promise<Blob> => {
      const cacheKey = getCacheKey(targetBook, segment);

      const ramBlob = memoryBlobsRef.current.get(cacheKey);
      if (ramBlob) return Promise.resolve(ramBlob);

      const existingFlight = inFlightRef.current.get(cacheKey);
      if (existingFlight) return existingFlight;

      const promise = (async () => {
        const cachedBlob = await getCachedAudioBlob(cacheKey);
        if (cachedBlob) {
          storeMemoryBlob(cacheKey, cachedBlob);
          setCachedSegmentIds((prev) => {
            if (prev.has(segment.id)) return prev;
            const next = new Set(prev);
            next.add(segment.id);
            return next;
          });
          return cachedBlob;
        }

        const synthesizedBlob = await synthesizeSegmentAudio({
          segment,
          language: targetBook.language,
          settings,
          credentials,
        });

        void putCachedAudioBlob(cacheKey, targetBook.id, synthesizedBlob);
        storeMemoryBlob(cacheKey, synthesizedBlob);
        setCachedSegmentIds((prev) => {
          if (prev.has(segment.id)) return prev;
          const next = new Set(prev);
          next.add(segment.id);
          return next;
        });
        return synthesizedBlob;
      })();

      inFlightRef.current.set(cacheKey, promise);
      promise.finally(() => {
        inFlightRef.current.delete(cacheKey);
      });

      return promise;
    },
    [credentials, getCacheKey, settings, storeMemoryBlob]
  );

  const recomputeBufferedCount = useCallback(
    (targetBook: BookRecord, chIdx: number, segIdx: number) => {
      const upcoming = collectPointersFrom(chIdx, segIdx + 1, STITCH_BLOCK_SIZE);
      let count = 0;
      for (const ptr of upcoming) {
        if (memoryBlobsRef.current.has(getCacheKey(targetBook, ptr.segment))) {
          count += 1;
        } else {
          break;
        }
      }
      setBufferedAheadCount(count);
    },
    [collectPointersFrom, getCacheKey]
  );

  /**
   * Builds a silence-trimmed, seamlessly stitched continuous audio track for up to `count` segments.
   * Falls back cleanly to a single raw Blob ObjectURL if Web Audio decoding is unavailable.
   */
  const buildStitchedTrack = useCallback(
    async (
      targetBook: BookRecord,
      pointers: SegmentPointer[]
    ): Promise<StitchedAudioTrack | null> => {
      if (pointers.length === 0) return null;

      // Fetch segments in parallel (deduplicated via inFlightRef)
      const blobs = await Promise.all(
        pointers.map((ptr) => resolveSegmentBlob(targetBook, ptr.segment))
      );

      const audioCtx = getAudioContext();
      if (audioCtx) {
        try {
          return await stitchSegmentsToContinuousTrack(
            pointers.map((ptr, idx) => ({
              chapterIndex: ptr.chapterIndex,
              segmentIndex: ptr.segmentIndex,
              segmentId: ptr.segment.id,
              speaker: ptr.segment.speaker,
              blob: blobs[idx],
            })),
            audioCtx
          );
        } catch {
          // Graceful fallback to direct single-clip playback if decodeAudioData fails in background
        }
      }

      const first = pointers[0];
      const fallbackUrl = URL.createObjectURL(blobs[0]);
      return {
        id: `${first.chapterIndex}:${first.segmentIndex}`,
        objectUrl: fallbackUrl,
        durationSec: 0,
        ranges: [
          {
            chapterIndex: first.chapterIndex,
            segmentIndex: first.segmentIndex,
            segmentId: first.segment.id,
            startSec: 0,
            endSec: Number.POSITIVE_INFINITY,
          },
        ],
      };
    },
    [getAudioContext, resolveSegmentBlob]
  );

  const primeNextBlockAfterTrack = useCallback(
    (targetBook: BookRecord, track: StitchedAudioTrack, token: number) => {
      const lastRange = track.ranges[track.ranges.length - 1];
      if (!lastRange) return;
      const nextStart = getNextPointerAfter(lastRange.chapterIndex, lastRange.segmentIndex);
      if (!nextStart) return;

      const startKey = `${nextStart.chapterIndex}:${nextStart.segmentIndex}`;
      if (
        nextTrackRef.current &&
        nextTrackRef.current.ranges[0]?.chapterIndex === nextStart.chapterIndex &&
        nextTrackRef.current.ranges[0]?.segmentIndex === nextStart.segmentIndex
      ) {
        return;
      }
      if (nextTrackPromiseRef.current?.startKey === startKey) return;

      const pointers = collectPointersFrom(
        nextStart.chapterIndex,
        nextStart.segmentIndex,
        STITCH_BLOCK_SIZE
      );

      const promise = buildStitchedTrack(targetBook, pointers)
        .then((built) => {
          if (playTokenRef.current !== token) {
            revokeTrack(built);
            return null;
          }
          if (built) {
            revokeTrack(nextTrackRef.current);
            nextTrackRef.current = built;
            recomputeBufferedCount(targetBook, chapterIndexRef.current, segmentIndexRef.current);
          }
          return built;
        })
        .catch(() => null);

      nextTrackPromiseRef.current = { startKey, promise };
    },
    [
      buildStitchedTrack,
      collectPointersFrom,
      getNextPointerAfter,
      recomputeBufferedCount,
      revokeTrack,
    ]
  );

  const mountAndPlayTrack = useCallback(
    (targetBook: BookRecord, track: StitchedAudioTrack, token: number, startOffsetSec = 0) => {
      if (playTokenRef.current !== token) {
        revokeTrack(track);
        return;
      }

      const audio = getAudioElement();
      const prevTrack = activeTrackRef.current;
      activeTrackRef.current = track;
      if (prevTrack && prevTrack !== track) {
        revokeTrack(prevTrack);
      }

      isHoldingSilenceRef.current = false;
      audio.loop = false;

      const firstRange = track.ranges[0];
      if (firstRange) {
        setChapterIndex(firstRange.chapterIndex);
        setSegmentIndex(firstRange.segmentIndex);
        chapterIndexRef.current = firstRange.chapterIndex;
        segmentIndexRef.current = firstRange.segmentIndex;
        syncMediaSessionMetadata(
          targetBook,
          firstRange.chapterIndex,
          firstRange.segmentIndex,
          playbackRateRef.current
        );
        onProgressChange?.(
          firstRange.chapterIndex,
          firstRange.segmentIndex,
          playbackRateRef.current
        );
      }

      // Start preparing the NEXT 6-segment continuous block immediately in the background!
      primeNextBlockAfterTrack(targetBook, track, token);
      recomputeBufferedCount(targetBook, chapterIndexRef.current, segmentIndexRef.current);

      // Sync active highlighted bubble + lock-screen title smoothly as the continuous track plays!
      audio.ontimeupdate = () => {
        if (playTokenRef.current !== token || isHoldingSilenceRef.current) return;
        const t = audio.currentTime;
        const matched =
          track.ranges.find((r) => t >= r.startSec && t < r.endSec) ??
          track.ranges[track.ranges.length - 1];
        if (!matched) return;

        if (
          matched.chapterIndex !== chapterIndexRef.current ||
          matched.segmentIndex !== segmentIndexRef.current
        ) {
          chapterIndexRef.current = matched.chapterIndex;
          segmentIndexRef.current = matched.segmentIndex;
          setChapterIndex(matched.chapterIndex);
          setSegmentIndex(matched.segmentIndex);
          syncMediaSessionMetadata(
            targetBook,
            matched.chapterIndex,
            matched.segmentIndex,
            playbackRateRef.current
          );
          onProgressChange?.(
            matched.chapterIndex,
            matched.segmentIndex,
            playbackRateRef.current
          );
          recomputeBufferedCount(targetBook, matched.chapterIndex, matched.segmentIndex);
        }
      };

      audio.onloadedmetadata = () => {
        if (startOffsetSec > 0 && Number.isFinite(audio.duration)) {
          audio.currentTime = Math.min(audio.duration, startOffsetSec);
        }
        audio.playbackRate = playbackRateRef.current;
        syncMediaSessionPosition(audio);
      };

      audio.onerror = () => {
        if (playTokenRef.current !== token) return;
        setStatus('error');
        setErrorMessage('Erro ao reproduzir o áudio sintetizado.');
        setMediaSessionState('paused');
      };

      audio.onended = () => {
        if (playTokenRef.current !== token) return;
        const lastRange = track.ranges[track.ranges.length - 1];
        const nextPtr = lastRange
          ? getNextPointerAfter(lastRange.chapterIndex, lastRange.segmentIndex)
          : null;

        if (!nextPtr) {
          stopPlayback();
          setStatus('idle');
          setMediaSessionState('none');
          return;
        }

        // Fast path (0ms synchronous handoff on the SAME blessed <audio> element!):
        // Next stitched 6-segment block is already built in RAM!
        const prebuilt = nextTrackRef.current;
        if (
          prebuilt &&
          prebuilt.ranges[0]?.chapterIndex === nextPtr.chapterIndex &&
          prebuilt.ranges[0]?.segmentIndex === nextPtr.segmentIndex
        ) {
          nextTrackRef.current = null;
          nextTrackPromiseRef.current = null;
          mountAndPlayTrack(targetBook, prebuilt, token, 0);
          return;
        }

        // Slow path (network hiccup while locked): hold silent loop on SAME <audio> element
        // until the in-flight next-block stitch completes!
        setStatus('loading');
        isHoldingSilenceRef.current = true;
        audio.ontimeupdate = null;
        audio.onended = null;
        audio.onerror = null;
        audio.onloadedmetadata = null;
        audio.src = getSilentLoopUrl();
        audio.loop = true;
        audio.playbackRate = 1.0;
        void audio.play().catch(() => undefined);

        const pending =
          nextTrackPromiseRef.current?.promise ??
          buildStitchedTrack(
            targetBook,
            collectPointersFrom(nextPtr.chapterIndex, nextPtr.segmentIndex, STITCH_BLOCK_SIZE)
          );

        void pending
          .then((built) => {
            if (playTokenRef.current !== token) {
              revokeTrack(built);
              return;
            }
            if (!built) {
              throw new Error('Não foi possível sintetizar o próximo bloco.');
            }
            if (nextTrackRef.current === built) {
              nextTrackRef.current = null;
            }
            nextTrackPromiseRef.current = null;
            mountAndPlayTrack(targetBook, built, token, 0);
          })
          .catch((error) => {
            if (playTokenRef.current !== token) return;
            isHoldingSilenceRef.current = false;
            audio.loop = false;
            audio.pause();
            if (
              settings.ttsProvider === 'edge' &&
              !edgeFallbackToBrowserRef.current &&
              typeof window !== 'undefined' &&
              'speechSynthesis' in window
            ) {
              edgeFallbackToBrowserRef.current = true;
              onNotice?.('Voz online instável — usando a voz do aparelho temporariamente.');
              playSegmentRef.current(nextPtr.chapterIndex, nextPtr.segmentIndex);
              return;
            }
            setStatus('error');
            setMediaSessionState('paused');
            setErrorMessage(
              formatFriendlyError(error, 'Não foi possível carregar o próximo trecho.')
            );
          });
      };

      audio.src = track.objectUrl;
      audio.playbackRate = playbackRateRef.current;

      void audio
        .play()
        .then(() => {
          if (playTokenRef.current !== token) return;
          if (startOffsetSec > 0 && Math.abs(audio.currentTime - startOffsetSec) > 0.25) {
            audio.currentTime = startOffsetSec;
          }
          audio.playbackRate = playbackRateRef.current;
          setStatus('playing');
          setMediaSessionState('playing');
          syncMediaSessionPosition(audio);
        })
        .catch((error) => {
          if (playTokenRef.current !== token) return;
          setStatus('error');
          setMediaSessionState('paused');
          setErrorMessage(
            error instanceof Error
              ? 'Toque em Play para liberar a reprodução de áudio neste navegador.'
              : 'Toque em Play para liberar a reprodução de áudio neste navegador.'
          );
        });
    },
    [
      buildStitchedTrack,
      collectPointersFrom,
      getAudioElement,
      getNextPointerAfter,
      getSilentLoopUrl,
      onNotice,
      onProgressChange,
      primeNextBlockAfterTrack,
      recomputeBufferedCount,
      revokeTrack,
      setMediaSessionState,
      settings.ttsProvider,
      stopPlayback,
      syncMediaSessionMetadata,
      syncMediaSessionPosition,
    ]
  );

  const playSegmentInternal = useCallback(
    (chIdx: number, segIdx: number) => {
      const targetBook = bookRef.current;
      const list = chaptersRef.current;
      if (!targetBook) return;
      const chapter = list[chIdx];
      const segment = chapter?.segments[segIdx];
      if (!chapter || !segment) {
        stopPlayback();
        setStatus('idle');
        setMediaSessionState('none');
        return;
      }

      // Ensure AudioContext is unlocked during the user's tap gesture
      getAudioContext();

      const effectiveProvider = resolveEffectiveProvider();
      if (effectiveProvider === 'browser') {
        playTokenRef.current += 1;
        const token = playTokenRef.current;
        setChapterIndex(chIdx);
        setSegmentIndex(segIdx);
        setErrorMessage(null);
        onProgressChange?.(chIdx, segIdx, playbackRateRef.current);
        syncMediaSessionMetadata(targetBook, chIdx, segIdx, playbackRateRef.current);

        if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
          setStatus('error');
          setErrorMessage(
            'Seu navegador não suporta leitura por voz offline. Escolha outra opção em Vozes e narração.'
          );
          return;
        }
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(segment.text);
        const bookLang = targetBook.language || 'pt-BR';
        const langPrefix = bookLang.toLowerCase();
        const baseLang = langPrefix.split('-')[0];
        utterance.lang = bookLang;
        utterance.rate = playbackRateRef.current;
        const voices = window.speechSynthesis.getVoices();
        const chosenVoiceName =
          segment.speaker === 'dialogue' && settings.secondaryVoiceName
            ? settings.secondaryVoiceName
            : settings.voiceName;
        const selectedVoice =
          (chosenVoiceName
            ? voices.find((v) => v.voiceURI === chosenVoiceName || v.name === chosenVoiceName)
            : undefined) ||
          voices.find(
            (v) =>
              v.lang.toLowerCase().startsWith(langPrefix) &&
              /google|natural|luciana|francisca|samantha|ava|andrew/i.test(v.name)
          ) ||
          voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix)) ||
          voices.find((v) => v.lang.toLowerCase().startsWith(baseLang));
        if (selectedVoice) {
          utterance.voice = selectedVoice;
          utterance.lang = selectedVoice.lang;
        }

        utterance.onstart = () => {
          if (playTokenRef.current === token) {
            setStatus('playing');
            setMediaSessionState('playing');
          }
        };
        utterance.onend = () => {
          if (playTokenRef.current !== token) return;
          const next = getNextPointerAfter(chIdx, segIdx);
          if (next) playSegmentInternal(next.chapterIndex, next.segmentIndex);
          else {
            setStatus('idle');
            setMediaSessionState('none');
          }
        };
        utterance.onerror = (ev) => {
          if (playTokenRef.current !== token || ev.error === 'canceled' || ev.error === 'interrupted') {
            return;
          }
          setStatus('error');
          setErrorMessage('Não foi possível reproduzir com a voz do aparelho.');
        };

        setStatus('loading');
        window.speechSynthesis.speak(utterance);
        return;
      }

      // Instant 0ms seek if target segment is ALREADY inside the currently mounted continuous track!
      const currentTrack = activeTrackRef.current;
      const existingRange = currentTrack?.ranges.find(
        (r) => r.chapterIndex === chIdx && r.segmentIndex === segIdx
      );
      if (currentTrack && existingRange && audioRef.current && !isHoldingSilenceRef.current) {
        const audio = audioRef.current;
        chapterIndexRef.current = chIdx;
        segmentIndexRef.current = segIdx;
        setChapterIndex(chIdx);
        setSegmentIndex(segIdx);
        setErrorMessage(null);
        audio.currentTime = existingRange.startSec;
        audio.playbackRate = playbackRateRef.current;
        syncMediaSessionMetadata(targetBook, chIdx, segIdx, playbackRateRef.current);
        onProgressChange?.(chIdx, segIdx, playbackRateRef.current);
        void audio.play().then(() => {
          setStatus('playing');
          setMediaSessionState('playing');
          syncMediaSessionPosition(audio);
        });
        return;
      }

      // Fresh start from an arbitrary bubble:
      // 1) Synthesize & trim the first bubble alone for fastest possible Time-To-First-Audio,
      //    while IMMEDIATELY kicking off the stitched 6-segment continuous block behind it!
      playTokenRef.current += 1;
      const token = playTokenRef.current;
      revokeTrack(nextTrackRef.current);
      nextTrackRef.current = null;
      nextTrackPromiseRef.current = null;

      setChapterIndex(chIdx);
      setSegmentIndex(segIdx);
      setErrorMessage(null);
      setStatus('loading');
      onProgressChange?.(chIdx, segIdx, playbackRateRef.current);
      syncMediaSessionMetadata(targetBook, chIdx, segIdx, playbackRateRef.current);

      // Unlock the single persistent <audio> element synchronously during this user gesture
      const audio = getAudioElement();
      isHoldingSilenceRef.current = true;
      audio.ontimeupdate = null;
      audio.onended = null;
      audio.onerror = null;
      audio.onloadedmetadata = null;
      audio.src = getSilentLoopUrl();
      audio.loop = true;
      audio.playbackRate = 1.0;
      void audio.play().catch(() => undefined);

      // Start warming the next 6 segments in parallel immediately!
      const upcomingPointers = collectPointersFrom(chIdx, segIdx + 1, STITCH_BLOCK_SIZE);
      for (const ptr of upcomingPointers) {
        void resolveSegmentBlob(targetBook, ptr.segment).catch(() => undefined);
      }

      const firstPointer: SegmentPointer = { chapterIndex: chIdx, segmentIndex: segIdx, segment };
      void buildStitchedTrack(targetBook, [firstPointer])
        .then((firstTrack) => {
          if (playTokenRef.current !== token) {
            revokeTrack(firstTrack);
            return;
          }
          if (!firstTrack) {
            throw new Error('Erro ao preparar áudio do trecho.');
          }
          mountAndPlayTrack(targetBook, firstTrack, token, 0);
        })
        .catch((error) => {
          if (playTokenRef.current !== token) return;
          isHoldingSilenceRef.current = false;
          audio.loop = false;
          audio.pause();
          if (
            settings.ttsProvider === 'edge' &&
            !edgeFallbackToBrowserRef.current &&
            typeof window !== 'undefined' &&
            'speechSynthesis' in window
          ) {
            edgeFallbackToBrowserRef.current = true;
            onNotice?.('Voz online instável — usando a voz do aparelho temporariamente.');
            playSegmentRef.current(chIdx, segIdx);
            return;
          }
          setStatus('error');
          setMediaSessionState('paused');
          setErrorMessage(
            formatFriendlyError(error, 'Não foi possível gerar o áudio para este trecho.')
          );
        });
    },
    [
      buildStitchedTrack,
      collectPointersFrom,
      getAudioContext,
      getAudioElement,
      getNextPointerAfter,
      getSilentLoopUrl,
      mountAndPlayTrack,
      onNotice,
      onProgressChange,
      resolveEffectiveProvider,
      resolveSegmentBlob,
      revokeTrack,
      setMediaSessionState,
      settings.secondaryVoiceName,
      settings.ttsProvider,
      settings.voiceName,
      stopPlayback,
      syncMediaSessionMetadata,
      syncMediaSessionPosition,
    ]
  );

  playSegmentRef.current = playSegmentInternal;

  const togglePlayPause = useCallback(() => {
    const currentStatus = statusRef.current;
    if (currentStatus === 'playing') {
      if (resolveEffectiveProvider() === 'browser' && 'speechSynthesis' in window) {
        window.speechSynthesis.pause();
      } else if (audioRef.current) {
        audioRef.current.pause();
      }
      setStatus('paused');
      setMediaSessionState('paused');
      return;
    }

    if (currentStatus === 'paused') {
      if (resolveEffectiveProvider() === 'browser' && 'speechSynthesis' in window) {
        window.speechSynthesis.resume();
        setStatus('playing');
        setMediaSessionState('playing');
      } else if (audioRef.current && audioRef.current.src && !isHoldingSilenceRef.current) {
        getAudioContext();
        void audioRef.current.play().then(() => {
          setStatus('playing');
          setMediaSessionState('playing');
          syncMediaSessionPosition(audioRef.current);
        });
      } else {
        playSegmentInternal(chapterIndexRef.current, segmentIndexRef.current);
      }
      return;
    }

    playSegmentInternal(chapterIndexRef.current, segmentIndexRef.current);
  }, [
    getAudioContext,
    playSegmentInternal,
    resolveEffectiveProvider,
    setMediaSessionState,
    syncMediaSessionPosition,
  ]);

  const stepSegment = useCallback(
    (delta: number) => {
      const list = chaptersRef.current;
      const curCh = chapterIndexRef.current;
      const curSeg = segmentIndexRef.current;
      const chapter = list[curCh];
      if (!chapter) return;

      let nextCh = curCh;
      let nextSeg = curSeg + delta;

      if (nextSeg < 0) {
        if (curCh > 0) {
          nextCh = curCh - 1;
          nextSeg = Math.max(0, (list[nextCh]?.segments.length ?? 1) - 1);
        } else {
          nextSeg = 0;
        }
      } else if (nextSeg >= chapter.segments.length) {
        if (curCh + 1 < list.length) {
          nextCh = curCh + 1;
          nextSeg = 0;
        } else {
          nextSeg = chapter.segments.length - 1;
        }
      }

      if (statusRef.current === 'playing' || statusRef.current === 'loading') {
        playSegmentInternal(nextCh, nextSeg);
      } else {
        setChapterIndex(nextCh);
        setSegmentIndex(nextSeg);
        onProgressChange?.(nextCh, nextSeg, playbackRateRef.current);
      }
    },
    [onProgressChange, playSegmentInternal]
  );

  const selectChapter = useCallback(
    (nextCh: number) => {
      if (nextCh < 0 || nextCh >= chaptersRef.current.length) return;
      const shouldPlay = statusRef.current === 'playing' || statusRef.current === 'loading';
      stopPlayback();
      clearTracksAndMemory();
      chapterIndexRef.current = nextCh;
      segmentIndexRef.current = 0;
      setChapterIndex(nextCh);
      setSegmentIndex(0);
      setBufferedAheadCount(0);
      setErrorMessage(null);
      setStatus('idle');
      syncMediaSessionMetadata(bookRef.current, nextCh, 0, playbackRateRef.current);
      onProgressChange?.(nextCh, 0, playbackRateRef.current);
      if (shouldPlay) {
        playSegmentInternal(nextCh, 0);
      }
    },
    [
      clearTracksAndMemory,
      onProgressChange,
      playSegmentInternal,
      stopPlayback,
      syncMediaSessionMetadata,
    ]
  );

  const stepChapter = useCallback(
    (delta: number) => {
      selectChapter(chapterIndexRef.current + delta);
    },
    [selectChapter]
  );

  const adjustPlaybackRate = useCallback(
    (deltaSteps: number) => {
      const current = playbackRateRef.current;
      let idx = SPEED_PRESETS.findIndex((s) => Math.abs(s - current) < 0.05);
      if (idx === -1) idx = SPEED_PRESETS.indexOf(1.0);
      const nextIdx = Math.max(0, Math.min(SPEED_PRESETS.length - 1, idx + deltaSteps));
      const nextRate = SPEED_PRESETS[nextIdx];
      playbackRateRef.current = nextRate;
      setPlaybackRate(nextRate);
      if (audioRef.current && !isHoldingSilenceRef.current) {
        audioRef.current.playbackRate = nextRate;
        syncMediaSessionPosition(audioRef.current);
      }
      syncMediaSessionMetadata(
        bookRef.current,
        chapterIndexRef.current,
        segmentIndexRef.current,
        nextRate
      );
      onProgressChange?.(chapterIndexRef.current, segmentIndexRef.current, nextRate);
    },
    [onProgressChange, syncMediaSessionMetadata, syncMediaSessionPosition]
  );

  const cyclePlaybackRate = useCallback(() => {
    const current = playbackRateRef.current;
    const idx = SPEED_PRESETS.findIndex((s) => Math.abs(s - current) < 0.05);
    const nextRate = SPEED_PRESETS[(idx + 1) % SPEED_PRESETS.length];
    playbackRateRef.current = nextRate;
    setPlaybackRate(nextRate);
    if (audioRef.current && !isHoldingSilenceRef.current) {
      audioRef.current.playbackRate = nextRate;
      syncMediaSessionPosition(audioRef.current);
    }
    syncMediaSessionMetadata(
      bookRef.current,
      chapterIndexRef.current,
      segmentIndexRef.current,
      nextRate
    );
    onProgressChange?.(chapterIndexRef.current, segmentIndexRef.current, nextRate);
  }, [onProgressChange, syncMediaSessionMetadata, syncMediaSessionPosition]);

  const toggleLockScreenSpeed = useCallback(() => {
    setLockScreenSpeedEnabled((prev) => !prev);
  }, []);

  const stop = useCallback(() => {
    pendingAutoPlayBookIdRef.current = null;
    stopPlayback();
    setStatus('idle');
    setMediaSessionState('none');
  }, [setMediaSessionState, stopPlayback]);

  const unlockForAutoPlay = useCallback(
    (bookId: string) => {
      pendingAutoPlayBookIdRef.current = bookId;
      getAudioContext();
      if (resolveEffectiveProvider() !== 'browser') {
        const audio = getAudioElement();
        isHoldingSilenceRef.current = true;
        audio.ontimeupdate = null;
        audio.onended = null;
        audio.onerror = null;
        audio.onloadedmetadata = null;
        audio.src = getSilentLoopUrl();
        audio.loop = true;
        audio.playbackRate = 1.0;
        void audio.play().catch(() => undefined);
      }
      setErrorMessage(null);
      setStatus('loading');
    },
    [getAudioContext, getAudioElement, getSilentLoopUrl, resolveEffectiveProvider]
  );

  const cancelAutoPlay = useCallback(() => {
    pendingAutoPlayBookIdRef.current = null;
    stopPlayback();
    setStatus('idle');
    setMediaSessionState('none');
  }, [setMediaSessionState, stopPlayback]);

  useEffect(() => {
    if (!book || chapters.length === 0) return;
    if (pendingAutoPlayBookIdRef.current !== book.id) return;
    pendingAutoPlayBookIdRef.current = null;
    const startCh = Math.min(Math.max(0, book.currentChapterIndex ?? 0), chapters.length - 1);
    const maxSeg = Math.max(0, (chapters[startCh]?.segments.length ?? 1) - 1);
    const startSeg = Math.min(Math.max(0, book.currentSegmentIndex ?? 0), maxSeg);
    playSegmentInternal(startCh, startSeg);
  }, [book, chapters, playSegmentInternal]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    const safeSet = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // Unsupported action on this browser
      }
    };

    safeSet('play', () => {
      if (statusRef.current !== 'playing') togglePlayPause();
    });
    safeSet('pause', () => {
      if (statusRef.current === 'playing') togglePlayPause();
    });
    safeSet('stop', () => stop());
    safeSet('seekto', (details) => {
      const audio = audioRef.current;
      if (
        audio &&
        !isHoldingSilenceRef.current &&
        typeof details.seekTime === 'number' &&
        Number.isFinite(audio.duration)
      ) {
        audio.currentTime = Math.min(audio.duration, Math.max(0, details.seekTime));
        syncMediaSessionPosition(audio);
      }
    });

    if (lockScreenSpeedEnabled) {
      safeSet('previoustrack', () => stepSegment(-1));
      safeSet('nexttrack', () => stepSegment(1));
      safeSet('seekbackward', () => adjustPlaybackRate(-1));
      safeSet('seekforward', () => adjustPlaybackRate(1));
    } else {
      safeSet('seekbackward', null);
      safeSet('seekforward', null);
      safeSet('previoustrack', () => stepSegment(-1));
      safeSet('nexttrack', () => stepSegment(1));
    }
  }, [
    adjustPlaybackRate,
    lockScreenSpeedEnabled,
    stepSegment,
    stop,
    syncMediaSessionPosition,
    togglePlayPause,
  ]);

  return {
    chapterIndex,
    segmentIndex,
    status,
    errorMessage,
    cachedSegmentIds,
    bufferedAheadCount,
    playbackRate,
    lockScreenSpeedEnabled,
    playSegment: (ch, seg) => playSegmentInternal(ch, seg),
    unlockForAutoPlay,
    cancelAutoPlay,
    togglePlayPause,
    stepSegment,
    stepChapter,
    selectChapter,
    cyclePlaybackRate,
    adjustPlaybackRate,
    toggleLockScreenSpeed,
    stop,
  };
}
