import { useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { Loader2, Moon, MoreHorizontal, Pause, Play, Plus, Sun } from 'lucide-react';
import type { BookRecord } from '../../shared/domain/book';
import { SAMPLE_BOOK, SAMPLE_BOOK_ID } from '../../shared/domain/sample-book';
import {
  estimateBookProgress,
  estimateRemainingMinutes,
  formatMinutes,
} from '../lib/format';
import type {
  LibraryAppearance,
  ReaderPreferences,
} from '../services/reader-preferences-store';
import { BookCover } from './BookCover';
import { Button } from './ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';
import { SegmentedControl } from './ui/segmented-control';

type LibraryFilter = 'all' | 'reading' | 'done';

interface LibraryViewProps {
  books: BookRecord[];
  loading: boolean;
  authLoading: boolean;
  activeBook: BookRecord | null;
  activeBookPlaying: boolean;
  user: User | null;
  uploading: boolean;
  uploadingFileName: string | null;
  prefs: ReaderPreferences;
  isDark: boolean;
  onUpdatePrefs: (patch: Partial<ReaderPreferences>) => void;
  onUploadFile: (file: File) => void;
  onSignInForImport: () => Promise<boolean>;
  onOpenBook: (book: BookRecord) => void;
  onResumeBook: (book: BookRecord) => void;
  onDeleteBook: (book: BookRecord) => void;
  onExportBook: (book: BookRecord) => void;
  onOpenSettings: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

const SKELETON_SLOTS = [0, 1, 2] as const;

export function LibraryView({
  books,
  loading,
  authLoading,
  activeBook,
  activeBookPlaying,
  user,
  uploading,
  uploadingFileName,
  prefs,
  isDark,
  onUpdatePrefs,
  onUploadFile,
  onSignInForImport,
  onOpenBook,
  onResumeBook,
  onDeleteBook,
  onExportBook,
  onOpenSettings,
  onSignIn,
  onSignOut,
}: LibraryViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [filter, setFilter] = useState<LibraryFilter>('all');
  const [detailBook, setDetailBook] = useState<BookRecord | null>(null);
  const [readyToPickFile, setReadyToPickFile] = useState(false);

  const handleImportClick = () => {
    if (user) {
      fileInputRef.current?.click();
      return;
    }
    void onSignInForImport().then((signedIn) => {
      if (signedIn) setReadyToPickFile(true);
    });
  };

  const allBooks = useMemo(() => {
    const hasSample = books.some((b) => b.id === SAMPLE_BOOK_ID);
    return hasSample ? books : [...books, SAMPLE_BOOK];
  }, [books]);

  const counts = useMemo(() => {
    let reading = 0;
    let done = 0;
    for (const book of allBooks) {
      const p = estimateBookProgress(book);
      if (p >= 1) done += 1;
      else if (p > 0) reading += 1;
    }
    return { all: allBooks.length, reading, done };
  }, [allBooks]);

  const filteredBooks = useMemo(() => {
    if (filter === 'reading') {
      return allBooks.filter((b) => {
        const p = estimateBookProgress(b);
        return p > 0 && p < 1;
      });
    }
    if (filter === 'done') {
      return allBooks.filter((b) => estimateBookProgress(b) >= 1);
    }
    return allBooks;
  }, [allBooks, filter]);

  const featuredBook = useMemo(() => {
    if (activeBook) return activeBook;
    if (books.length > 0) return books[0];
    return SAMPLE_BOOK;
  }, [activeBook, books]);

  const handleFiles = (fileList: FileList | null) => {
    const file = fileList?.[0];
    if (file) onUploadFile(file);
  };

  const renderStatusLabel = (book: BookRecord, isSample: boolean) => {
    const progress = estimateBookProgress(book);
    if (progress >= 1) return <span>Concluído</span>;
    if (progress <= 0) {
      return (
        <>
          {isSample && <span className="hidden sm:inline">Amostra · </span>}
          <span className="font-semibold text-[var(--accent)]">Novo</span>
        </>
      );
    }
    return (
      <>
        {isSample && <span className="hidden sm:inline">Amostra · </span>}
        <span>{Math.max(1, Math.round(progress * 100))}%</span>
      </>
    );
  };

  const renderBookMenu = (book: BookRecord) => {
    const isSample = book.id === SAMPLE_BOOK_ID;
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            id={`book-menu-${book.id}`}
            variant="ghost"
            size="icon-sm"
            aria-label={`Mais opções para ${book.title}`}
          >
            <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => onOpenBook(book)}>Abrir</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onExportBook(book)}>
            Exportar audiolivro
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setDetailBook(book)}>Detalhes</DropdownMenuItem>
          {!isSample && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem destructive onSelect={() => onDeleteBook(book)}>
                Remover da biblioteca
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  };

  const userInitial = user
    ? (user.displayName || user.email || 'U').charAt(0).toUpperCase()
    : null;

  const featuredProgress = estimateBookProgress(featuredBook);
  const featuredPct = Math.round(featuredProgress * 100);
  const featuredIsSample = featuredBook.id === SAMPLE_BOOK_ID;
  const featuredIsPlayingNow = activeBook?.id === featuredBook.id && activeBookPlaying;

  return (
    <section
      aria-label="Biblioteca"
      aria-busy={loading}
      className="relative flex-1"
      onDragOver={(e) => {
        e.preventDefault();
        if (!dragging) setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target || !e.currentTarget.contains(e.relatedTarget as Node)) {
          setDragging(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        handleFiles(e.dataTransfer.files);
      }}
    >
      {loading && (
        <span className="sr-only" role="status">
          Carregando biblioteca…
        </span>
      )}

      <input
        ref={fileInputRef}
        id="book-file-input"
        type="file"
        accept=".epub,.pdf,.txt,.md,.markdown"
        className="hidden"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <div className="mx-auto max-w-[1120px] pb-32">
        {/* Header */}
        <header className="flex items-end justify-between gap-2 sm:gap-4 px-5 pt-6 pb-2 sm:px-10 sm:pt-9 sm:pb-3">
          <h1 className="shrink-0 text-[22px] sm:text-[34px] font-bold leading-[1.05] tracking-[-0.024em]">
            Biblioteca
          </h1>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <Button
              id="btn-import-book"
              variant="tinted"
              size="sm"
              className="h-[34px] gap-1 px-2 text-[13px] sm:gap-2 sm:px-3.5 sm:pl-2.5 sm:text-sm"
              disabled={uploading || authLoading}
              onClick={handleImportClick}
            >
              <Plus className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
              <span>Importar</span>
            </Button>

            {!authLoading && !user && (
              <Button
                id="btn-sign-in"
                variant="secondary"
                size="sm"
                className="h-[34px] px-2.5 text-[13px] sm:px-3 sm:text-sm"
                onClick={onSignIn}
              >
                <span>Entrar</span>
              </Button>
            )}

            <button
              id="btn-toggle-theme"
              type="button"
              onClick={() => onUpdatePrefs({ libraryAppearance: isDark ? 'light' : 'dark' })}
              aria-label={isDark ? 'Ativar modo claro' : 'Ativar modo escuro'}
              aria-pressed={isDark}
              title={isDark ? 'Modo claro' : 'Modo escuro'}
              className={
                !authLoading && !user
                  ? 'hidden sm:grid h-[34px] w-[34px] place-items-center rounded-full bg-[var(--fill)] text-[var(--fg)] hover:bg-[var(--fill-strong)] transition-colors cursor-pointer shrink-0'
                  : 'grid h-[34px] w-[34px] place-items-center rounded-full bg-[var(--fill)] text-[var(--fg)] hover:bg-[var(--fill-strong)] transition-colors cursor-pointer shrink-0'
              }
            >
              {isDark ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            {authLoading ? (
              <div
                aria-hidden="true"
                className="ui-skeleton h-[34px] w-[34px] rounded-full shrink-0"
              />
            ) : (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    id="btn-account-menu"
                    type="button"
                    aria-label="Conta e preferências"
                    className="grid h-[34px] w-[34px] place-items-center overflow-hidden rounded-full bg-[var(--fill)] text-sm font-semibold hover:bg-[var(--fill-strong)] transition-colors cursor-pointer shrink-0"
                  >
                    {user?.photoURL ? (
                      <img
                        src={user.photoURL}
                        alt={user.displayName ?? 'Conta'}
                        className="h-full w-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : userInitial ? (
                      <span>{userInitial}</span>
                    ) : (
                      <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-[240px]">
                  {user ? (
                    <DropdownMenuLabel className="py-2">
                      <div className="truncate text-sm font-semibold text-[var(--fg)]">
                        {user.displayName || 'Conta Google'}
                      </div>
                      {user.email && <div className="truncate text-xs">{user.email}</div>}
                    </DropdownMenuLabel>
                  ) : (
                    <DropdownMenuItem onSelect={onSignIn}>Entrar com Google</DropdownMenuItem>
                  )}

                  <DropdownMenuSeparator />

                  <DropdownMenuItem onSelect={onOpenSettings}>Vozes e narração</DropdownMenuItem>

                  <DropdownMenuSeparator />

                  <DropdownMenuCheckboxItem
                    checked={prefs.libraryLayout === 'list'}
                    onCheckedChange={(checked) =>
                      onUpdatePrefs({ libraryLayout: checked ? 'list' : 'grid' })
                    }
                  >
                    Exibir como lista
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuCheckboxItem
                    checked={prefs.showTitlesBelowCover}
                    onCheckedChange={(checked) =>
                      onUpdatePrefs({ showTitlesBelowCover: Boolean(checked) })
                    }
                  >
                    Título sob a capa
                  </DropdownMenuCheckboxItem>

                  <DropdownMenuSeparator />

                  <DropdownMenuLabel>Aparência</DropdownMenuLabel>
                  <DropdownMenuRadioGroup
                    value={prefs.libraryAppearance}
                    onValueChange={(value) =>
                      onUpdatePrefs({ libraryAppearance: value as LibraryAppearance })
                    }
                  >
                    <DropdownMenuRadioItem id="appearance-light" value="light">
                      Clara
                    </DropdownMenuRadioItem>
                    <DropdownMenuRadioItem id="appearance-dark" value="dark">
                      Escura
                    </DropdownMenuRadioItem>
                    <DropdownMenuRadioItem id="appearance-system" value="system">
                      Automática (sistema)
                    </DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>

                  {user && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onSelect={onSignOut}>Sair</DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </header>

        {/* Visible upload progress strip across grid/list & mobile */}
        {uploading && (
          <div className="px-5 pt-2 sm:px-10">
            <div
              role="status"
              className="flex items-center gap-2.5 rounded-2xl bg-[var(--fill)] px-4 py-2.5 text-sm text-[var(--fg)]"
            >
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[var(--accent)]" aria-hidden="true" />
              <span className="min-w-0 truncate">
                Importando {uploadingFileName ? `“${uploadingFileName}”` : 'livro'}…
              </span>
            </div>
          </div>
        )}

        {/* Continue Listening / Reading */}
        {filter === 'all' && loading ? (
          <section
            className="px-5 pt-4 pb-8 sm:px-10 sm:pt-5 sm:pb-10"
            aria-label="Continuar"
            aria-hidden="true"
          >
            <h2 className="mb-3.5 text-xl font-bold tracking-[-0.016em]">Continuar</h2>
            <div className="flex items-end gap-4 sm:gap-5">
              <div className="w-[96px] sm:w-[118px] shrink-0">
                <div className="cover-skeleton" />
              </div>

              <div className="min-w-0 flex-1 pb-0.5">
                <div className="ui-skeleton h-[22px] sm:h-[26px] w-[72%] max-w-[260px] rounded-md" />
                <div className="ui-skeleton mt-2 h-[15px] w-[44%] max-w-[150px] rounded-md" />
                <div className="ui-skeleton mt-3 h-[14px] w-[52%] max-w-[180px] rounded-md" />
                <div className="mt-3 flex items-center gap-2">
                  <div className="ui-skeleton h-9 w-[168px] rounded-full" />
                  <div className="ui-skeleton hidden sm:block h-9 w-[64px] rounded-full" />
                </div>
              </div>
            </div>
          </section>
        ) : (
          filter === 'all' &&
          featuredBook && (
            <section className="px-5 pt-4 pb-8 sm:px-10 sm:pt-5 sm:pb-10" aria-label="Continuar">
              <h2 className="mb-3.5 text-xl font-bold tracking-[-0.016em]">Continuar</h2>
              <div className="flex items-end gap-4 sm:gap-5">
                <button
                  id={`continue-cover-${featuredBook.id}`}
                  type="button"
                  onClick={() => onOpenBook(featuredBook)}
                  className="cover-trigger w-[96px] sm:w-[118px] shrink-0 cursor-pointer rounded-md"
                  aria-label={`Abrir ${featuredBook.title}`}
                  title={`${featuredBook.title} — ${featuredBook.author}`}
                >
                  <BookCover book={featuredBook} />
                </button>

                <div className="min-w-0 flex-1 pb-0.5">
                  <div
                    className="font-editorial line-clamp-2 text-[19px] sm:text-[23px] leading-[1.15] tracking-[-0.01em]"
                    title={featuredBook.title}
                  >
                    {featuredBook.title}
                  </div>
                  <div className="mt-1 truncate text-sm text-[var(--muted)]">
                    {featuredBook.author}
                  </div>
                  <div className="mt-2.5 text-[13px] text-[var(--muted)] tabular-nums">
                    {featuredPct > 0 ? `${featuredPct}% · ` : ''}
                    {formatMinutes(
                      estimateRemainingMinutes(featuredBook, featuredBook.playbackRate)
                    )}
                    {featuredPct > 0 ? ' restantes' : ''}
                    {featuredIsSample ? ' · Amostra' : ''}
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <Button id="btn-continue-listen" onClick={() => onResumeBook(featuredBook)}>
                      {featuredIsPlayingNow ? (
                        <>
                          <Pause className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                          <span>Pausar</span>
                        </>
                      ) : (
                        <>
                          <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                          <span>{featuredPct > 0 ? 'Continuar ouvindo' : 'Ouvir agora'}</span>
                        </>
                      )}
                    </Button>
                    <Button
                      id="btn-continue-read"
                      variant="secondary"
                      className="hidden sm:inline-flex"
                      onClick={() => onOpenBook(featuredBook)}
                    >
                      Ler
                    </Button>
                  </div>
                </div>
              </div>
            </section>
          )
        )}

        {/* Filter Bar */}
        <div className="mb-5 flex items-center justify-between gap-3 px-5 sm:px-10">
          <SegmentedControl<LibraryFilter>
            ariaLabel="Filtrar livros"
            hideCountsOnMobile
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: 'Todos', count: loading ? undefined : counts.all },
              { value: 'reading', label: 'Lendo', count: loading ? undefined : counts.reading },
              { value: 'done', label: 'Concluídos', count: loading ? undefined : counts.done },
            ]}
          />
          <span className="hidden sm:inline text-[13px] text-[var(--muted)]">
            Mais recentes primeiro
          </span>
        </div>

        {/* Loading skeletons / Empty filter state / Books */}
        {loading ? (
          prefs.libraryLayout === 'grid' ? (
            <div
              aria-hidden="true"
              className="grid grid-cols-3 gap-x-3.5 gap-y-6 px-5 sm:grid-cols-[repeat(auto-fill,minmax(132px,1fr))] sm:gap-x-5 sm:gap-y-7 sm:px-10"
            >
              {SKELETON_SLOTS.map((slot) => (
                <div key={slot} className="min-w-0">
                  <div className="cover-skeleton" />
                  {prefs.showTitlesBelowCover && (
                    <div className="mt-2 space-y-1.5">
                      <div className="ui-skeleton h-3.5 w-[84%] rounded" />
                      <div className="ui-skeleton h-3 w-[56%] rounded" />
                    </div>
                  )}
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <div className="ui-skeleton h-3 w-10 rounded" />
                    <div className="ui-skeleton h-4 w-4 rounded-full" />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div aria-hidden="true" className="px-5 sm:px-10">
              {SKELETON_SLOTS.map((slot) => (
                <div
                  key={slot}
                  className="flex items-center gap-3 border-b border-[var(--line)] py-2.5"
                >
                  <div className="w-11 shrink-0">
                    <div className="cover-skeleton" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="ui-skeleton h-4 w-[58%] max-w-[240px] rounded" />
                    <div className="ui-skeleton h-3 w-[38%] max-w-[160px] rounded" />
                    <div className="ui-skeleton h-[3px] max-w-[220px] rounded-full" />
                  </div>
                  <div className="ui-skeleton h-3.5 w-10 shrink-0 rounded" />
                </div>
              ))}
            </div>
          )
        ) : filteredBooks.length === 0 && !uploading ? (
          <p className="px-5 py-8 text-[15px] text-[var(--muted)] sm:px-10">
            {filter === 'done'
              ? 'Nenhum livro concluído ainda.'
              : 'Nenhum livro em andamento.'}
          </p>
        ) : prefs.libraryLayout === 'grid' ? (
          <div className="grid grid-cols-3 gap-x-3.5 gap-y-6 px-5 sm:grid-cols-[repeat(auto-fill,minmax(132px,1fr))] sm:gap-x-5 sm:gap-y-7 sm:px-10">
            {filteredBooks.map((book) => {
              const isSample = book.id === SAMPLE_BOOK_ID;
              return (
                <article key={book.id} className="min-w-0">
                  <button
                    id={`open-book-${book.id}`}
                    type="button"
                    onClick={() => onOpenBook(book)}
                    className="cover-trigger block w-full cursor-pointer rounded-md"
                    title={`${book.title} — ${book.author}`}
                    aria-label={`Abrir ${book.title}, de ${book.author}`}
                  >
                    <BookCover book={book} />
                  </button>

                  {prefs.showTitlesBelowCover && (
                    <div className="mt-2 min-w-0">
                      <div
                        className="line-clamp-2 text-[13px] font-medium leading-[1.3]"
                        title={book.title}
                      >
                        {book.title}
                      </div>
                      <div className="mt-0.5 truncate text-xs text-[var(--muted)]">
                        {book.author}
                      </div>
                    </div>
                  )}

                  <div
                    className={
                      prefs.showTitlesBelowCover
                        ? 'mt-1 flex items-center justify-between gap-1'
                        : 'mt-1.5 flex items-center justify-between gap-1'
                    }
                  >
                    <span className="truncate text-xs text-[var(--muted)] tabular-nums">
                      {renderStatusLabel(book, isSample)}
                    </span>
                    {renderBookMenu(book)}
                  </div>
                </article>
              );
            })}

            {uploading && (
              <div className="min-w-0">
                <div className="cover-skeleton flex items-end p-2.5 text-xs text-[var(--muted)]">
                  <span className="relative z-10 truncate">Lendo capítulos…</span>
                </div>
                {uploadingFileName && (
                  <div className="mt-1.5 truncate text-xs text-[var(--muted)]">
                    {uploadingFileName}
                  </div>
                )}
              </div>
            )}

            {filter === 'all' && !uploading && (
              <div className="min-w-0">
                <button
                  id="import-shelf-tile"
                  type="button"
                  onClick={handleImportClick}
                  className="flex aspect-[2/3] w-full flex-col items-center justify-center gap-1.5 rounded-md border-[1.5px] border-dashed border-[var(--line-strong)] p-2 text-center text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] hover:bg-[color-mix(in_srgb,var(--accent)_5%,transparent)] cursor-pointer"
                >
                  <Plus className="h-5 w-5" aria-hidden="true" />
                  <span className="text-[13px] font-semibold leading-tight">Importar</span>
                  <span className="hidden sm:inline text-xs leading-snug">
                    EPUB, PDF,
                    <br />
                    TXT ou MD
                  </span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="px-5 sm:px-10">
            {filteredBooks.map((book) => {
              const progressPct = Math.round(estimateBookProgress(book) * 100);
              const isSample = book.id === SAMPLE_BOOK_ID;
              return (
                <div
                  key={book.id}
                  className="flex items-center gap-3 border-b border-[var(--line)] py-2.5"
                >
                  <button
                    id={`open-book-${book.id}`}
                    type="button"
                    onClick={() => onOpenBook(book)}
                    className="flex flex-1 min-w-0 items-center gap-3 text-left cursor-pointer rounded-lg py-0.5 hover:bg-[var(--fill)] pr-2 transition-colors"
                    aria-label={`Abrir ${book.title}`}
                  >
                    <div className="w-11 shrink-0">
                      <BookCover book={book} thumb />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[15px] font-medium" title={book.title}>
                        {book.title}
                      </div>
                      <div className="truncate text-[13px] text-[var(--muted)]">
                        {book.author} · {book.sourceFormat.toUpperCase()}
                      </div>
                      <div className="mt-1.5 h-[3px] max-w-[220px] overflow-hidden rounded-full bg-[var(--fill-strong)]">
                        <div
                          className="h-full rounded-full bg-[var(--accent)]"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                    </div>
                  </button>
                  <span className="shrink-0 text-[13px] text-[var(--muted)] tabular-nums">
                    {renderStatusLabel(book, isSample)}
                  </span>
                  {renderBookMenu(book)}
                </div>
              );
            })}

            {uploading && (
              <div className="flex items-center gap-3 border-b border-[var(--line)] py-2.5">
                <div className="w-11 shrink-0">
                  <div className="cover-skeleton" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[15px] font-medium">
                    {uploadingFileName || 'Novo livro'}
                  </div>
                  <div className="text-[13px] text-[var(--muted)]">Lendo capítulos…</div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Drag and drop overlay */}
      {dragging && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-3 z-40 grid place-items-center rounded-2xl border-2 border-dashed border-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_9%,var(--bg))] text-center"
        >
          <div>
            <div className="text-base font-semibold text-[var(--accent)]">Solte para importar</div>
            <div className="mt-1 text-xs text-[var(--muted)]">
              EPUB, PDF, TXT ou MD · até 20 MB
            </div>
          </div>
        </div>
      )}

      {/* Book details dialog */}
      <Dialog open={Boolean(detailBook)} onOpenChange={(open) => !open && setDetailBook(null)}>
        {detailBook && (
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="line-clamp-2">{detailBook.title}</DialogTitle>
              <DialogDescription>{detailBook.author}</DialogDescription>
            </DialogHeader>

            <div className="flex items-start gap-5">
              <div className="w-24 shrink-0">
                <BookCover book={detailBook} />
              </div>
              <dl className="grid flex-1 grid-cols-2 gap-x-4 gap-y-3 text-sm">
                <div>
                  <dt className="text-xs text-[var(--muted)]">Formato</dt>
                  <dd className="mt-0.5 font-medium uppercase">{detailBook.sourceFormat}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--muted)]">Capítulos</dt>
                  <dd className="mt-0.5 font-medium tabular-nums">{detailBook.chapterCount}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--muted)]">Palavras</dt>
                  <dd className="mt-0.5 font-medium tabular-nums">
                    {detailBook.totalWords.toLocaleString('pt-BR')}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--muted)]">Duração estimada</dt>
                  <dd className="mt-0.5 font-medium tabular-nums">
                    {formatMinutes(detailBook.totalWords / 155)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--muted)]">Trechos</dt>
                  <dd className="mt-0.5 font-medium tabular-nums">{detailBook.totalSegments}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--muted)]">Progresso</dt>
                  <dd className="mt-0.5 font-medium tabular-nums">
                    {Math.round(estimateBookProgress(detailBook) * 100)}%
                  </dd>
                </div>
              </dl>
            </div>

            <DialogFooter>
              <Button variant="secondary" onClick={() => setDetailBook(null)}>
                Fechar
              </Button>
              <Button
                onClick={() => {
                  const target = detailBook;
                  setDetailBook(null);
                  onOpenBook(target);
                }}
              >
                Abrir livro
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>

      {/* Post-sign-in file picker prompt so OS file dialog always opens from a direct click */}
      <Dialog open={readyToPickFile} onOpenChange={setReadyToPickFile}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Conta conectada</DialogTitle>
            <DialogDescription>
              Agora escolha o arquivo do seu livro (EPUB, PDF, TXT ou MD) para adicionar à
              biblioteca.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setReadyToPickFile(false)}>
              Agora não
            </Button>
            <Button
              id="btn-pick-book-after-signin"
              onClick={() => {
                setReadyToPickFile(false);
                fileInputRef.current?.click();
              }}
            >
              Escolher arquivo
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
