import { useCallback, useEffect, useRef, useState } from 'react';
import { ExternalLink, X } from 'lucide-react';
import type { BookRecord, ChapterRecord } from '../shared/domain/book';
import { SAMPLE_BOOK, SAMPLE_BOOK_ID, SAMPLE_CHAPTERS } from '../shared/domain/sample-book';
import {
  createDefaultSettings,
  isDirectionEnabled,
  type LocalSecretCredentials,
  type UserAiSettings,
} from '../shared/domain/settings';
import { clearBookAudioCache } from './audio/audio-cache';
import { AudioPlayerBar } from './components/AudioPlayerBar';
import { ExportModal } from './components/ExportModal';
import { LibraryView } from './components/LibraryView';
import { PlayerSheet, type SleepTimerMode } from './components/PlayerSheet';
import { ReaderView } from './components/ReaderView';
import { SettingsModal, type SettingsModalTab } from './components/SettingsModal';
import { Button } from './components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './components/ui/dialog';
import {
  deleteUserBook,
  loadBookChapters,
  loadUserSettings,
  saveParsedBook,
  saveUserSettings,
  subscribeUserBooks,
  updateBookProgress,
  updateChapterDirection,
} from './firebase/book-repository';
import { useAuth } from './hooks/useAuth';
import { useReaderPlayer } from './hooks/useReaderPlayer';
import { optimizeCoverDataUrl } from './lib/cover-image';
import { formatFriendlyError } from './lib/error-messages';
import {
  fetchServerHealth,
  parseUploadedDocument,
  requestNarrationDirection,
} from './services/api-client';
import { loadDeviceCredentials, saveDeviceCredentials } from './services/credentials-store';
import {
  clearCachedUserBooks,
  INITIAL_LIBRARY_SYNC_STATE,
  isLibraryLoading,
  loadCachedUserBooks,
  resolveVisibleUserBooks,
  saveCachedUserBooks,
  type LibrarySyncState,
} from './services/library-cache';
import {
  applyRootPalette,
  clampFontSize,
  getSystemPrefersDark,
  loadReaderPreferences,
  mapAppleThemeToFirestoreTheme,
  mergeReaderPreferences,
  resolveIsDarkAppearance,
  saveReaderPreferences,
  type ReaderPreferences,
} from './services/reader-preferences-store';

const TIMER_SEQUENCE: readonly SleepTimerMode[] = ['off', '15m', '30m', 'chapter'];

export function App() {
  const authState = useAuth();
  const [booksState, setBooksState] = useState<LibrarySyncState>(INITIAL_LIBRARY_SYNC_STATE);
  const currentUserId = authState.user?.uid ?? null;
  const books = resolveVisibleUserBooks(currentUserId, booksState);
  const libraryLoading = isLibraryLoading({
    authLoading: authState.loading,
    userId: currentUserId,
    syncState: booksState,
  });
  const [activeBook, setActiveBook] = useState<BookRecord | null>(null);
  const [activeChapters, setActiveChapters] = useState<ChapterRecord[]>([]);
  const [view, setView] = useState<'library' | 'reader'>('library');

  const [settings, setSettings] = useState<UserAiSettings>(() => createDefaultSettings());
  const [prefs, setPrefs] = useState<ReaderPreferences>(() => loadReaderPreferences());
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() => getSystemPrefersDark());
  const [credentials, setCredentials] = useState<LocalSecretCredentials>(() =>
    loadDeviceCredentials()
  );
  const [hasServerGeminiKey, setHasServerGeminiKey] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [uploadingFileName, setUploadingFileName] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [directingChapter, setDirectingChapter] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsModalTab>('voices');
  const [showExport, setShowExport] = useState(false);
  const [showPlayerSheet, setShowPlayerSheet] = useState(false);
  const [pendingDeleteBook, setPendingDeleteBook] = useState<BookRecord | null>(null);
  const [pendingDropFile, setPendingDropFile] = useState<File | null>(null);

  const openSettings = useCallback((tab: SettingsModalTab = 'voices') => {
    setSettingsInitialTab(tab);
    setShowSettings(true);
  }, []);

  const [alertError, setAlertError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [sleepTimerMode, setSleepTimerMode] = useState<SleepTimerMode>('off');
  const [sleepTimerEndsAt, setSleepTimerEndsAt] = useState<number | null>(null);
  const [sleepTimerRemainingSec, setSleepTimerRemainingSec] = useState<number | null>(null);
  const prevChapterForTimerRef = useRef<number>(0);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Track OS dark mode preference changes for "Automática (sistema)" appearance
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (event: MediaQueryListEvent) => {
      setSystemPrefersDark(event.matches);
      setPrefs((prev) => {
        if (prev.libraryAppearance !== 'system') return prev;
        const next = mergeReaderPreferences(prev, { libraryAppearance: 'system' }, event.matches);
        saveReaderPreferences(next);
        return next;
      });
    };
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  // Sync Apple Books palette directly onto :root so Radix portals inherit active theme
  useEffect(() => {
    applyRootPalette(view, prefs, systemPrefersDark);
  }, [view, prefs, systemPrefersDark]);

  // Check if server provides a default Gemini key
  useEffect(() => {
    void fetchServerHealth()
      .then((h) => setHasServerGeminiKey(h.hasServerGeminiKey))
      .catch(() => undefined);
  }, []);

  // Scoped Firestore listeners ONLY when authenticated
  useEffect(() => {
    if (!authState.user) {
      setBooksState(INITIAL_LIBRARY_SYNC_STATE);
      setSettings(createDefaultSettings());
      return;
    }

    const uid = authState.user.uid;
    let cancelled = false;
    let receivedLiveSnapshot = false;

    void loadCachedUserBooks(uid).then((cachedBooks) => {
      if (cancelled || receivedLiveSnapshot || cachedBooks === null) return;
      setBooksState({ ownerId: uid, items: cachedBooks, loaded: true });
    });

    const unsubscribe = subscribeUserBooks(
      uid,
      (userBooks) => {
        receivedLiveSnapshot = true;
        if (cancelled) return;
        setBooksState({ ownerId: uid, items: userBooks, loaded: true });
        void saveCachedUserBooks(uid, userBooks);
      },
      (err) => {
        if (cancelled) return;
        setAlertError(
          formatFriendlyError(err, 'Não foi possível sincronizar sua biblioteca agora.')
        );
        setBooksState((prev) =>
          prev.ownerId === uid
            ? { ...prev, loaded: true }
            : { ownerId: uid, items: [], loaded: true }
        );
      }
    );

    void loadUserSettings(uid)
      .then((loaded) => {
        if (cancelled) return;
        setSettings(loaded);
        setPrefs((prev) => {
          const next = { ...prev, fontSize: clampFontSize(loaded.fontSize) };
          saveReaderPreferences(next);
          return next;
        });
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [authState.user]);

  const handleProgressChange = useCallback(
    (chapterIndex: number, segmentIndex: number, playbackRate: number) => {
      if (!activeBook || activeBook.id === SAMPLE_BOOK_ID || !authState.user) return;
      void updateBookProgress(activeBook.id, {
        currentChapterIndex: chapterIndex,
        currentSegmentIndex: segmentIndex,
        playbackRate,
      }).catch(() => undefined);
    },
    [activeBook, authState.user]
  );

  const player = useReaderPlayer({
    book: activeBook,
    chapters: activeChapters,
    settings,
    credentials,
    hasServerGeminiKey,
    onProgressChange: handleProgressChange,
    onNotice: showToast,
  });

  // Working Sleep Timer (countdown + end-of-chapter)
  useEffect(() => {
    if (sleepTimerMode !== '15m' && sleepTimerMode !== '30m') {
      setSleepTimerEndsAt(null);
      setSleepTimerRemainingSec(null);
      return;
    }
    if (!sleepTimerEndsAt) return;

    const tick = () => {
      const remaining = Math.max(0, Math.round((sleepTimerEndsAt - Date.now()) / 1000));
      setSleepTimerRemainingSec(remaining);
      if (remaining <= 0) {
        player.stop();
        setSleepTimerMode('off');
        setSleepTimerEndsAt(null);
        setSleepTimerRemainingSec(null);
        showToast('Timer encerrado');
      }
    };

    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [player, showToast, sleepTimerEndsAt, sleepTimerMode]);

  useEffect(() => {
    if (sleepTimerMode === 'chapter') {
      if (player.chapterIndex > prevChapterForTimerRef.current && player.status === 'playing') {
        player.stop();
        setSleepTimerMode('off');
        showToast('Timer encerrado ao fim do capítulo');
      }
    }
    prevChapterForTimerRef.current = player.chapterIndex;
  }, [player, showToast, sleepTimerMode]);

  const handleCycleSleepTimer = useCallback(() => {
    const idx = TIMER_SEQUENCE.indexOf(sleepTimerMode);
    const nextMode = TIMER_SEQUENCE[(idx + 1) % TIMER_SEQUENCE.length];
    setSleepTimerMode(nextMode);
    if (nextMode === '15m') {
      setSleepTimerEndsAt(Date.now() + 15 * 60 * 1000);
      showToast('Timer: 15 min');
    } else if (nextMode === '30m') {
      setSleepTimerEndsAt(Date.now() + 30 * 60 * 1000);
      showToast('Timer: 30 min');
    } else if (nextMode === 'chapter') {
      prevChapterForTimerRef.current = player.chapterIndex;
      setSleepTimerEndsAt(null);
      showToast('Timer: fim do capítulo');
    } else {
      setSleepTimerEndsAt(null);
      showToast('Timer desligado');
    }
  }, [player.chapterIndex, showToast, sleepTimerMode]);

  const handleUpdatePrefs = useCallback(
    (patch: Partial<ReaderPreferences>) => {
      setPrefs((prev) => {
        const next = mergeReaderPreferences(prev, patch, systemPrefersDark);
        saveReaderPreferences(next);

        if (next.fontSize !== prev.fontSize || next.readerTheme !== prev.readerTheme) {
          const syncedSettings: UserAiSettings = {
            ...settings,
            fontSize: next.fontSize,
            theme: mapAppleThemeToFirestoreTheme(next.readerTheme),
          };
          setSettings(syncedSettings);
          if (authState.user) {
            void saveUserSettings(authState.user.uid, syncedSettings).catch(() => undefined);
          }
        }
        return next;
      });
    },
    [authState.user, settings, systemPrefersDark]
  );

  const loadBookIntoSession = useCallback(
    async (book: BookRecord): Promise<boolean> => {
      setAlertError(null);
      if (book.id === SAMPLE_BOOK_ID) {
        if (activeBook?.id !== SAMPLE_BOOK_ID) {
          setActiveBook(SAMPLE_BOOK);
          setActiveChapters(SAMPLE_CHAPTERS);
        }
        return true;
      }

      if (!authState.user) {
        setAlertError('Entre com sua conta Google para abrir livros salvos.');
        return false;
      }

      if (activeBook?.id === book.id && activeChapters.length > 0) {
        return true;
      }

      setActiveBook(book);
      setActiveChapters([]);
      try {
        const chapters = await loadBookChapters(authState.user.uid, book.id);
        setActiveChapters(chapters);
        return true;
      } catch (err) {
        setAlertError(formatFriendlyError(err, 'Não foi possível carregar os capítulos do livro.'));
        return false;
      }
    },
    [activeBook?.id, activeChapters.length, authState.user]
  );

  const handleOpenBook = useCallback(
    async (book: BookRecord) => {
      const ok = await loadBookIntoSession(book);
      if (ok) setView('reader');
    },
    [loadBookIntoSession]
  );

  const handleResumeBook = useCallback(
    async (book: BookRecord) => {
      if (activeBook?.id === book.id && activeChapters.length > 0) {
        player.togglePlayPause();
        return;
      }
      // Unlock <audio> synchronously during this tap so playback starts immediately once chapters load
      player.unlockForAutoPlay(book.id);
      const ok = await loadBookIntoSession(book);
      if (ok) {
        setView('reader');
      } else {
        player.cancelAutoPlay();
      }
    },
    [activeBook?.id, activeChapters.length, loadBookIntoSession, player]
  );

  const handleExportBook = useCallback(
    async (book: BookRecord) => {
      const ok = await loadBookIntoSession(book);
      if (ok) setShowExport(true);
    },
    [loadBookIntoSession]
  );

  const executeBookUpload = useCallback(
    async (file: File, userId: string) => {
      setAlertError(null);
      setUploading(true);
      setUploadingFileName(file.name);
      try {
        const parsed = await parseUploadedDocument(file, 'pt-BR');
        const optimizedCover = await optimizeCoverDataUrl(parsed.coverImage);
        const savedBook = await saveParsedBook(userId, {
          ...parsed,
          coverImage: optimizedCover,
        });
        const chapters = await loadBookChapters(userId, savedBook.id);
        setActiveBook(savedBook);
        setActiveChapters(chapters);
        setView('reader');
        showToast(`“${savedBook.title}” adicionado · ${savedBook.chapterCount} cap.`);
      } catch (err) {
        setAlertError(formatFriendlyError(err, 'Não foi possível importar este arquivo.'));
      } finally {
        setUploading(false);
        setUploadingFileName(null);
      }
    },
    [showToast]
  );

  const handleUploadFile = useCallback(
    async (file: File) => {
      setAlertError(null);
      if (!authState.user) {
        // Hold dropped file and request sign-in from a genuine button tap so popups aren't blocked
        setPendingDropFile(file);
        return;
      }
      await executeBookUpload(file, authState.user.uid);
    },
    [authState.user, executeBookUpload]
  );

  const handleSignInForImport = useCallback(async (): Promise<boolean> => {
    setAlertError(null);
    const user = await authState.signIn();
    return Boolean(user);
  }, [authState]);

  const handleConfirmPendingDropSignIn = useCallback(async () => {
    const file = pendingDropFile;
    if (!file) return;
    const user = await authState.signIn();
    if (!user) return;
    setPendingDropFile(null);
    await executeBookUpload(file, user.uid);
  }, [authState, executeBookUpload, pendingDropFile]);

  const handleConfirmDeleteBook = useCallback(async () => {
    const book = pendingDeleteBook;
    setPendingDeleteBook(null);
    if (!book || !authState.user || book.id === SAMPLE_BOOK_ID) return;

    try {
      await deleteUserBook(authState.user.uid, book.id);
      await clearBookAudioCache(book.id);
      if (activeBook?.id === book.id) {
        player.stop();
        setActiveBook(null);
        setActiveChapters([]);
        setView('library');
      }
      showToast(`“${book.title}” removido`);
    } catch (err) {
      setAlertError(formatFriendlyError(err, 'Não foi possível remover o livro.'));
    }
  }, [activeBook?.id, authState.user, pendingDeleteBook, player, showToast]);

  const handleSaveSettings = useCallback(
    async (nextSettings: UserAiSettings, nextCreds: LocalSecretCredentials) => {
      saveDeviceCredentials(nextCreds);
      setCredentials(nextCreds);
      setSettings(nextSettings);

      let currentUser = authState.user;
      if (!currentUser) {
        currentUser = await authState.signIn();
        if (!currentUser) {
          setShowSettings(false);
          showToast('Preferências salvas neste dispositivo');
          return;
        }
      }

      setSavingSettings(true);
      try {
        const persisted = await saveUserSettings(currentUser.uid, nextSettings);
        setSettings(persisted);
        setShowSettings(false);
        showToast('Vozes e narração salvas');
      } catch (err) {
        setAlertError(formatFriendlyError(err, 'Não foi possível salvar suas configurações.'));
      } finally {
        setSavingSettings(false);
      }
    },
    [authState, showToast]
  );

  const handleDirectCurrentChapter = useCallback(async () => {
    if (!activeBook) return;
    const chapter = activeChapters[player.chapterIndex];
    if (!chapter) return;

    if (!isDirectionEnabled(settings)) {
      showToast('Ative a direção de entonação em Vozes e narração');
      openSettings('direction');
      return;
    }

    setDirectingChapter(true);
    setAlertError(null);

    try {
      const updatedSegments = [...chapter.segments];
      const batchSize = 20;

      for (let start = 0; start < updatedSegments.length; start += batchSize) {
        const slice = updatedSegments.slice(start, start + batchSize);
        const cues = await requestNarrationDirection({
          segments: slice,
          bookTitle: activeBook.title,
          language: activeBook.language,
          settings,
          credentials,
        });
        const cueById = new Map(cues.map((c) => [c.id, c]));
        for (let i = start; i < Math.min(updatedSegments.length, start + batchSize); i += 1) {
          const cue = cueById.get(updatedSegments[i].id);
          if (cue) {
            updatedSegments[i] = {
              ...updatedSegments[i],
              speaker: cue.speaker,
              speakerName: cue.speakerName,
              styleHint: cue.styleHint,
              pauseAfterMs: cue.pauseAfterMs,
            };
          }
        }
      }

      const nextChapters = activeChapters.map((c) =>
        c.id === chapter.id ? { ...c, segments: updatedSegments, directed: true } : c
      );
      setActiveChapters(nextChapters);

      if (authState.user && activeBook.id !== SAMPLE_BOOK_ID) {
        await updateChapterDirection(chapter.id, updatedSegments);
      }

      const cueCount = updatedSegments.filter((s) => s.styleHint || s.speaker === 'dialogue').length;
      showToast(`${chapter.title} dirigido · ${cueCount} notas`);
    } catch (err) {
      setAlertError(formatFriendlyError(err, 'Não foi possível gerar a direção de narração.'));
    } finally {
      setDirectingChapter(false);
    }
  }, [activeBook, activeChapters, authState.user, credentials, openSettings, player.chapterIndex, settings, showToast]);

  const handleSignOut = useCallback(async () => {
    const uid = authState.user?.uid;
    if (uid) {
      await clearCachedUserBooks(uid);
    }
    setBooksState(INITIAL_LIBRARY_SYNC_STATE);
    if (activeBook && activeBook.id !== SAMPLE_BOOK_ID) {
      player.stop();
      setActiveBook(null);
      setActiveChapters([]);
      setView('library');
    }
    await authState.signOut();
  }, [activeBook, authState, player]);

  const showFloatingPlayer = Boolean(activeBook && activeChapters.length > 0);

  return (
    <>
      {/* Persistent auth / error alerts */}
      {(authState.authNotice || authState.needsStandaloneWindow || alertError || player.errorMessage) && (
        <div className="mx-auto w-full max-w-[1120px] px-5 pt-3 sm:px-10 space-y-2 z-20">
          {(authState.authNotice || authState.needsStandaloneWindow) && (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-2xl bg-[var(--warning-soft)] px-4 py-3 text-sm text-[var(--warning)]"
            >
              <div className="space-y-2">
                <div>
                  {authState.authNotice ||
                    'Abra o app em uma nova aba para concluir o login com o Google.'}
                </div>
                {authState.needsStandaloneWindow && (
                  <Button asChild size="sm">
                    <a href={authState.standaloneUrl} target="_blank" rel="noopener noreferrer">
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Abrir no navegador para entrar</span>
                    </a>
                  </Button>
                )}
              </div>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={authState.clearNotice}
                aria-label="Fechar aviso"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          )}

          {alertError && (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-2xl bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]"
            >
              <span>{alertError}</span>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => setAlertError(null)}
                aria-label="Fechar erro"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          )}

          {player.errorMessage && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]"
            >
              <span>{player.errorMessage}</span>
              <Button variant="secondary" size="sm" onClick={() => openSettings('voices')}>
                Vozes e narração
              </Button>
            </div>
          )}
        </div>
      )}

      {view === 'reader' && activeBook ? (
        <ReaderView
          book={activeBook}
          chapters={activeChapters}
          player={player}
          prefs={prefs}
          directionEnabled={isDirectionEnabled(settings)}
          directingChapter={directingChapter}
          onUpdatePrefs={handleUpdatePrefs}
          onBackLibrary={() => setView('library')}
          onDirectCurrentChapter={() => void handleDirectCurrentChapter()}
          onOpenExport={() => setShowExport(true)}
        />
      ) : (
        <LibraryView
          books={books}
          loading={libraryLoading}
          authLoading={authState.loading}
          activeBook={activeBook}
          activeBookPlaying={player.status === 'playing' || player.status === 'loading'}
          user={authState.user}
          uploading={uploading}
          uploadingFileName={uploadingFileName}
          prefs={prefs}
          isDark={resolveIsDarkAppearance(prefs.libraryAppearance, systemPrefersDark)}
          onUpdatePrefs={handleUpdatePrefs}
          onUploadFile={(file) => void handleUploadFile(file)}
          onSignInForImport={handleSignInForImport}
          onOpenBook={(book) => void handleOpenBook(book)}
          onResumeBook={(book) => void handleResumeBook(book)}
          onDeleteBook={(book) => setPendingDeleteBook(book)}
          onExportBook={(book) => void handleExportBook(book)}
          onOpenSettings={() => openSettings('voices')}
          onSignIn={() => void authState.signIn()}
          onSignOut={() => void handleSignOut()}
        />
      )}

      {showFloatingPlayer && activeBook && (
        <AudioPlayerBar
          book={activeBook}
          chapters={activeChapters}
          player={player}
          onOpenSheet={() => setShowPlayerSheet(true)}
        />
      )}

      {showFloatingPlayer && activeBook && (
        <PlayerSheet
          open={showPlayerSheet}
          onOpenChange={setShowPlayerSheet}
          book={activeBook}
          chapters={activeChapters}
          player={player}
          activeVoice={settings.voiceName}
          sleepTimerMode={sleepTimerMode}
          sleepTimerRemainingSec={sleepTimerRemainingSec}
          inReader={view === 'reader'}
          onCycleSleepTimer={handleCycleSleepTimer}
          onOpenSettings={() => openSettings('voices')}
          onOpenExport={() => setShowExport(true)}
          onGoReader={() => setView('reader')}
        />
      )}

      {showSettings && (
        <SettingsModal
          open={showSettings}
          initialTab={settingsInitialTab}
          settings={settings}
          credentials={credentials}
          hasServerGeminiKey={hasServerGeminiKey}
          saving={savingSettings}
          onClose={() => setShowSettings(false)}
          onSave={handleSaveSettings}
        />
      )}

      {showExport && activeBook && (
        <ExportModal
          open={showExport}
          book={activeBook}
          chapters={activeChapters}
          settings={settings}
          credentials={credentials}
          hasServerGeminiKey={hasServerGeminiKey}
          onClose={() => setShowExport(false)}
        />
      )}

      {/* Sign-in prompt when dropping a file while signed out */}
      <Dialog
        open={Boolean(pendingDropFile)}
        onOpenChange={(open) => !open && setPendingDropFile(null)}
      >
        {pendingDropFile && (
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Entre para importar seu livro</DialogTitle>
              <DialogDescription>
                Entre com sua conta Google para salvar “{pendingDropFile.name}” na sua biblioteca e
                sincronizar o progresso entre dispositivos.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="secondary" onClick={() => setPendingDropFile(null)}>
                Cancelar
              </Button>
              <Button onClick={() => void handleConfirmPendingDropSignIn()}>
                Entrar com Google
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>

      {/* Delete confirmation dialog */}
      <Dialog
        open={Boolean(pendingDeleteBook)}
        onOpenChange={(open) => !open && setPendingDeleteBook(null)}
      >
        {pendingDeleteBook && (
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Remover livro?</DialogTitle>
              <DialogDescription>
                “{pendingDeleteBook.title}” e o áudio salvo neste dispositivo serão removidos da sua
                biblioteca.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="secondary" onClick={() => setPendingDeleteBook(null)}>
                Cancelar
              </Button>
              <Button variant="destructive" onClick={() => void handleConfirmDeleteBook()}>
                Remover
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>

      {/* Transient toast */}
      {toastMessage && (
        <div
          role="status"
          className="fixed left-1/2 -translate-x-1/2 bottom-[84px] sm:bottom-[92px] z-50 max-w-[calc(100%-32px)] truncate rounded-full bg-[var(--fg)] px-4 py-2 text-[13px] font-medium text-[var(--bg)] shadow-lg"
        >
          {toastMessage}
        </div>
      )}
    </>
  );
}
