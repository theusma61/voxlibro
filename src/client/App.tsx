import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, X } from 'lucide-react';
import type { BookRecord, ChapterRecord } from '../shared/domain/book';
import { SAMPLE_BOOK, SAMPLE_BOOK_ID, SAMPLE_CHAPTERS } from '../shared/domain/sample-book';
import {
  createDefaultSettings,
  type LocalSecretCredentials,
  type ReaderTheme,
  type UserAiSettings,
} from '../shared/domain/settings';
import { clearBookAudioCache } from './audio/audio-cache';
import { AudioPlayerBar } from './components/AudioPlayerBar';
import { ExportModal } from './components/ExportModal';
import { LibraryView } from './components/LibraryView';
import { Navbar } from './components/Navbar';
import { ReaderView } from './components/ReaderView';
import { SettingsModal } from './components/SettingsModal';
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
import {
  fetchServerHealth,
  parseUploadedDocument,
  requestNarrationDirection,
} from './services/api-client';
import { loadDeviceCredentials, saveDeviceCredentials } from './services/credentials-store';

export function App() {
  const authState = useAuth();
  const [books, setBooks] = useState<BookRecord[]>([]);
  const [activeBook, setActiveBook] = useState<BookRecord | null>(null);
  const [activeChapters, setActiveChapters] = useState<ChapterRecord[]>([]);
  const [settings, setSettings] = useState<UserAiSettings>(() => createDefaultSettings());
  const [credentials, setCredentials] = useState<LocalSecretCredentials>(() =>
    loadDeviceCredentials()
  );
  const [hasServerGeminiKey, setHasServerGeminiKey] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [directingChapter, setDirectingChapter] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [banner, setBanner] = useState<{ kind: 'info' | 'danger' | 'success'; text: string } | null>(
    null
  );

  // Sync visual theme onto document root
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
  }, [settings.theme]);

  // Check if server provides a default Gemini key
  useEffect(() => {
    void fetchServerHealth()
      .then((h) => setHasServerGeminiKey(h.hasServerGeminiKey))
      .catch(() => undefined);
  }, []);

  // Scoped Firestore listeners ONLY when authenticated
  useEffect(() => {
    if (!authState.user) {
      setBooks([]);
      setSettings(createDefaultSettings());
      return;
    }

    const uid = authState.user.uid;
    const unsubscribe = subscribeUserBooks(
      uid,
      (userBooks) => setBooks(userBooks),
      (err) => setBanner({ kind: 'danger', text: `Erro ao sincronizar biblioteca: ${err.message}` })
    );

    void loadUserSettings(uid)
      .then((loaded) => setSettings(loaded))
      .catch(() => undefined);

    return () => unsubscribe();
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
  });

  const handleOpenBook = useCallback(
    async (book: BookRecord) => {
      setBanner(null);
      if (book.id === SAMPLE_BOOK_ID) {
        setActiveBook(SAMPLE_BOOK);
        setActiveChapters(SAMPLE_CHAPTERS);
        return;
      }

      if (!authState.user) {
        setBanner({ kind: 'info', text: 'Entre com sua conta Google para abrir livros salvos.' });
        return;
      }

      setActiveBook(book);
      setActiveChapters([]);
      try {
        const chapters = await loadBookChapters(authState.user.uid, book.id);
        setActiveChapters(chapters);
      } catch (err) {
        setBanner({
          kind: 'danger',
          text: err instanceof Error ? err.message : 'Erro ao carregar capítulos do livro.',
        });
      }
    },
    [authState.user]
  );

  const handleUploadFile = useCallback(
    async (file: File) => {
      setBanner(null);
      let currentUser = authState.user;
      if (!currentUser) {
        currentUser = await authState.signIn();
        if (!currentUser) return;
      }

      setUploading(true);
      try {
        const parsed = await parseUploadedDocument(file, 'pt-BR');
        const savedBook = await saveParsedBook(currentUser.uid, parsed);
        const chapters = await loadBookChapters(currentUser.uid, savedBook.id);
        setActiveBook(savedBook);
        setActiveChapters(chapters);
        setBanner({
          kind: 'success',
          text: `"${savedBook.title}" importado com ${savedBook.chapterCount} capítulo(s) pronto para narração!`,
        });
      } catch (err) {
        setBanner({
          kind: 'danger',
          text: err instanceof Error ? err.message : 'Não foi possível importar este arquivo.',
        });
      } finally {
        setUploading(false);
      }
    },
    [authState]
  );

  const handleDeleteBook = useCallback(
    async (book: BookRecord) => {
      if (!authState.user || book.id === SAMPLE_BOOK_ID) return;
      if (!window.confirm(`Remover "${book.title}" da sua biblioteca?`)) return;

      try {
        await deleteUserBook(authState.user.uid, book.id);
        await clearBookAudioCache(book.id);
        if (activeBook?.id === book.id) {
          player.stop();
          setActiveBook(null);
          setActiveChapters([]);
        }
      } catch (err) {
        setBanner({
          kind: 'danger',
          text: err instanceof Error ? err.message : 'Erro ao remover o livro.',
        });
      }
    },
    [activeBook?.id, authState.user, player]
  );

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
          setBanner({
            kind: 'info',
            text: 'Chave aplicada localmente. Entre com sua conta Google para sincronizar suas preferências entre dispositivos.',
          });
          return;
        }
      }

      setSavingSettings(true);
      try {
        const persisted = await saveUserSettings(currentUser.uid, nextSettings);
        setSettings(persisted);
        setShowSettings(false);
        setBanner({ kind: 'success', text: 'Configurações de voz e IA salvas com sucesso.' });
      } catch (err) {
        setBanner({
          kind: 'danger',
          text: err instanceof Error ? err.message : 'Não foi possível salvar configurações.',
        });
      } finally {
        setSavingSettings(false);
      }
    },
    [authState]
  );

  const handleQuickPreference = useCallback(
    (patch: Partial<Pick<UserAiSettings, 'theme' | 'fontSize'>>) => {
      const updated = { ...settings, ...patch };
      setSettings(updated);
      if (authState.user) {
        void saveUserSettings(authState.user.uid, updated).catch(() => undefined);
      }
    },
    [authState.user, settings]
  );

  const handleDirectCurrentChapter = useCallback(async () => {
    if (!activeBook) return;
    const chapter = activeChapters[player.chapterIndex];
    if (!chapter) return;

    if (settings.llmProvider === 'none') {
      setBanner({
        kind: 'info',
        text: 'Ative o Diretor de Entonação (Gemini ou Ollama) em Vozes & IA para analisar diálogos e emoções.',
      });
      setShowSettings(true);
      return;
    }

    setDirectingChapter(true);
    setBanner(null);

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

      setBanner({
        kind: 'success',
        text: `Entonação e diálogos dirigidos para "${chapter.title}" via ${
          settings.llmProvider === 'ollama' ? 'Ollama' : 'Gemini'
        }.`,
      });
    } catch (err) {
      setBanner({
        kind: 'danger',
        text: err instanceof Error ? err.message : 'Erro ao gerar direção de narração.',
      });
    } finally {
      setDirectingChapter(false);
    }
  }, [activeBook, activeChapters, authState.user, credentials, player.chapterIndex, settings]);

  const effectiveProvider =
    settings.ttsProvider === 'gemini' && !credentials.geminiApiKey.trim() && !hasServerGeminiKey
      ? 'browser'
      : settings.ttsProvider;

  return (
    <>
      <Navbar
        user={authState.user}
        inReader={Boolean(activeBook)}
        onGoLibrary={() => {
          player.stop();
          setActiveBook(null);
          setActiveChapters([]);
        }}
        onOpenSettings={() => setShowSettings(true)}
        onSignIn={() => void authState.signIn()}
        onSignOut={() => void authState.signOut()}
      />

      <main className="main-shell">
        {(authState.authNotice || authState.needsStandaloneWindow) && (
          <div className="alert-banner alert-warning" role="alert">
            <div>
              <div>{authState.authNotice || 'Abra o app em uma nova aba para concluir o login com o Google.'}</div>
              {authState.needsStandaloneWindow && (
                <a
                  href={authState.standaloneUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-primary"
                  style={{ marginTop: 10, textDecoration: 'none' }}
                >
                  <ExternalLink size={15} />
                  <span>Open in Browser to Sign In</span>
                </a>
              )}
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={authState.clearNotice}
              aria-label="Fechar aviso"
            >
              <X size={16} />
            </button>
          </div>
        )}

        {banner && (
          <div className={`alert-banner alert-${banner.kind}`} role="status">
            <span>{banner.text}</span>
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={() => setBanner(null)}
              aria-label="Fechar notificação"
            >
              <X size={16} />
            </button>
          </div>
        )}

        {player.errorMessage && (
          <div className="alert-banner alert-danger" role="alert">
            <span>{player.errorMessage}</span>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setShowSettings(true)}
            >
              Ajustar Vozes & IA
            </button>
          </div>
        )}

        {activeBook ? (
          <ReaderView
            book={activeBook}
            chapters={activeChapters}
            player={player}
            theme={settings.theme}
            fontSize={settings.fontSize}
            directingChapter={directingChapter}
            onChangeTheme={(t: ReaderTheme) => handleQuickPreference({ theme: t })}
            onChangeFontSize={(size: number) => handleQuickPreference({ fontSize: size })}
            onDirectCurrentChapter={() => void handleDirectCurrentChapter()}
            onOpenExport={() => setShowExport(true)}
          />
        ) : (
          <LibraryView
            books={books}
            isSignedIn={Boolean(authState.user)}
            uploading={uploading}
            onUploadFile={(file) => void handleUploadFile(file)}
            onOpenBook={(book) => void handleOpenBook(book)}
            onDeleteBook={(book) => void handleDeleteBook(book)}
            onOpenSettings={() => setShowSettings(true)}
          />
        )}
      </main>

      {activeBook && (
        <AudioPlayerBar
          book={activeBook}
          chapters={activeChapters}
          player={player}
          activeProvider={effectiveProvider}
          activeVoice={settings.voiceName}
        />
      )}

      {showSettings && (
        <SettingsModal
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
          book={activeBook}
          chapters={activeChapters}
          settings={settings}
          credentials={credentials}
          hasServerGeminiKey={hasServerGeminiKey}
          onClose={() => setShowExport(false)}
        />
      )}
    </>
  );
}
