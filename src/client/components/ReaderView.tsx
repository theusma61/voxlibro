import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, List, Loader2, X } from 'lucide-react';
import type { BookRecord, ChapterRecord } from '../../shared/domain/book';
import type { ReaderPlayerState } from '../hooks/useReaderPlayer';
import {
  estimateChapterRemainingMinutes,
  formatMinutes,
  splitChapterTitle,
} from '../lib/format';
import { cn } from '@/lib/utils';
import {
  FONT_LABELS,
  FONT_STACKS,
  LEADING_LABELS,
  LEADING_VALUES,
  READER_THEME_ORDER,
  READER_THEMES,
  type ReaderFontFamily,
  type ReaderHighlightMode,
  type ReaderLeading,
  type ReaderNotesMode,
  type ReaderPreferences,
} from '../services/reader-preferences-store';
import { BookCover } from './BookCover';
import { Button } from './ui/button';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';
import { SegmentedControl } from './ui/segmented-control';
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from './ui/sheet';

interface ReaderViewProps {
  book: BookRecord;
  chapters: ChapterRecord[];
  player: ReaderPlayerState;
  prefs: ReaderPreferences;
  directionEnabled: boolean;
  directingChapter: boolean;
  onUpdatePrefs: (patch: Partial<ReaderPreferences>) => void;
  onBackLibrary: () => void;
  onDirectCurrentChapter: () => void;
  onOpenExport: () => void;
}

const READER_HINT_STORAGE_KEY = 'voxlibro.reader.hint.dismissed.v1';

function readHintDismissed(): boolean {
  try {
    return window.localStorage.getItem(READER_HINT_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function persistHintDismissed(): void {
  try {
    window.localStorage.setItem(READER_HINT_STORAGE_KEY, '1');
  } catch {
    // Ignore restricted storage modes
  }
}

export function ReaderView({
  book,
  chapters,
  player,
  prefs,
  directionEnabled,
  directingChapter,
  onUpdatePrefs,
  onBackLibrary,
  onDirectCurrentChapter,
  onOpenExport,
}: ReaderViewProps) {
  const [tocOpen, setTocOpen] = useState(false);
  const [hintDismissed, setHintDismissed] = useState<boolean>(() => readHintDismissed());
  const activeSegmentRef = useRef<HTMLButtonElement | null>(null);

  const dismissHint = () => {
    setHintDismissed(true);
    persistHintDismissed();
  };

  useEffect(() => {
    if (!hintDismissed && (player.status === 'playing' || player.status === 'loading')) {
      setHintDismissed(true);
      persistHintDismissed();
    }
  }, [hintDismissed, player.status]);

  const activeChapter = chapters[player.chapterIndex];
  const themeMeta = READER_THEMES[prefs.readerTheme];

  const prevChapterIndexRef = useRef(player.chapterIndex);

  useEffect(() => {
    if (player.status === 'playing' || player.status === 'loading') {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      activeSegmentRef.current?.scrollIntoView({
        behavior: reduced ? 'auto' : 'smooth',
        block: 'center',
      });
    }
  }, [player.chapterIndex, player.segmentIndex, player.status]);

  useEffect(() => {
    if (prevChapterIndexRef.current !== player.chapterIndex) {
      prevChapterIndexRef.current = player.chapterIndex;
      if (player.status !== 'playing' && player.status !== 'loading') {
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
      }
    }
  }, [player.chapterIndex, player.status]);

  const parsedTitle = activeChapter
    ? splitChapterTitle(activeChapter.title)
    : { numeral: '', heading: '' };

  const remainingMin = estimateChapterRemainingMinutes(
    activeChapter,
    player.segmentIndex,
    player.playbackRate
  );

  const highlightClass =
    prefs.highlightMode === 'underline'
      ? 'reader-seg-underline'
      : prefs.highlightMode === 'focus'
        ? 'reader-seg-focus'
        : 'reader-seg-bg';

  return (
    <div className="flex flex-1 flex-col min-h-dvh">
      {/* Minimal sticky top chrome */}
      <header className="reader-topbar sticky top-0 z-20 flex h-13 items-center gap-1 px-2 sm:px-3 backdrop-blur-md">
        <Button
          id="reader-back-library"
          variant="ghost"
          size="icon"
          onClick={onBackLibrary}
          aria-label="Voltar à biblioteca"
        >
          <ChevronLeft className="h-[22px] w-[22px]" aria-hidden="true" />
        </Button>

        <div
          className="flex-1 min-w-0 px-2 text-center text-[13px] text-[var(--muted)] truncate"
          title={book.title}
        >
          {book.title}
        </div>

        <Button
          id="reader-open-toc"
          variant="ghost"
          size="icon"
          onClick={() => setTocOpen(true)}
          aria-label="Capítulos"
          aria-expanded={tocOpen}
        >
          <List className="h-5 w-5" aria-hidden="true" />
        </Button>

        <Popover>
          <PopoverTrigger asChild>
            <Button
              id="reader-open-aa"
              variant="ghost"
              size="icon"
              className="w-11 font-editorial text-[18px] font-medium"
              aria-label="Aparência do texto"
            >
              Aa
            </Button>
          </PopoverTrigger>
          <PopoverContent aria-label="Aparência do texto">
            {/* Font size stepper */}
            <div
              role="group"
              aria-label="Tamanho da fonte"
              className="flex h-[42px] items-center rounded-xl bg-[var(--fill)] overflow-hidden"
            >
              <button
                id="reader-font-minus"
                type="button"
                aria-label="Diminuir fonte"
                onClick={() => onUpdatePrefs({ fontSize: Math.max(14, prefs.fontSize - 1) })}
                className="flex h-full w-16 items-center justify-center font-editorial text-sm hover:bg-[var(--fill-strong)] transition-colors cursor-pointer"
              >
                A
              </button>
              <span className="flex-1 text-center text-[13px] font-medium tabular-nums">
                {prefs.fontSize} px
              </span>
              <button
                id="reader-font-plus"
                type="button"
                aria-label="Aumentar fonte"
                onClick={() => onUpdatePrefs({ fontSize: Math.min(28, prefs.fontSize + 1) })}
                className="flex h-full w-16 items-center justify-center font-editorial text-[22px] hover:bg-[var(--fill-strong)] transition-colors cursor-pointer"
              >
                A
              </button>
            </div>

            {/* 7 Apple Books Themes */}
            <div className="mt-3.5 mb-2 text-xs text-[var(--muted)]">Tema</div>
            <div className="grid grid-cols-4 gap-x-1.5 gap-y-2.5">
              {READER_THEME_ORDER.map((themeId) => {
                const meta = READER_THEMES[themeId];
                const active = prefs.readerTheme === themeId;
                return (
                  <button
                    key={themeId}
                    id={`reader-theme-${themeId}`}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onUpdatePrefs({ readerTheme: themeId })}
                    className="flex flex-col items-center gap-1.5 text-xs cursor-pointer rounded-xl"
                  >
                    <span
                      className={cn(
                        'grid h-[50px] w-[50px] place-items-center rounded-[13px] font-editorial text-[19px] transition-shadow',
                        active
                          ? 'ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--surface)]'
                          : 'shadow-[inset_0_0_0_1px_var(--line-strong)]'
                      )}
                      style={{
                        backgroundColor: meta.bg,
                        color: meta.fg,
                        fontWeight: meta.weight ?? 400,
                      }}
                    >
                      Aa
                    </span>
                    <span className={active ? 'font-semibold' : 'text-[var(--muted)]'}>
                      {meta.name}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Font family */}
            <div className="mt-3.5 mb-1.5 text-xs text-[var(--muted)]">Fonte</div>
            <SegmentedControl<ReaderFontFamily>
              ariaLabel="Família tipográfica"
              fullWidth
              value={prefs.fontFamily}
              onChange={(fontFamily) => onUpdatePrefs({ fontFamily })}
              options={(Object.keys(FONT_LABELS) as ReaderFontFamily[]).map((k) => ({
                value: k,
                label: FONT_LABELS[k],
                style: { fontFamily: FONT_STACKS[k] },
              }))}
            />

            {/* Leading */}
            <div className="mt-3.5 mb-1.5 text-xs text-[var(--muted)]">Entrelinha</div>
            <SegmentedControl<ReaderLeading>
              ariaLabel="Espaçamento entre linhas"
              fullWidth
              value={prefs.leading}
              onChange={(leading) => onUpdatePrefs({ leading })}
              options={(Object.keys(LEADING_LABELS) as ReaderLeading[]).map((k) => ({
                value: k,
                label: LEADING_LABELS[k],
              }))}
            />

            {/* Current segment highlight */}
            <div className="mt-3.5 mb-1.5 text-xs text-[var(--muted)]">Trecho atual</div>
            <SegmentedControl<ReaderHighlightMode>
              ariaLabel="Destaque do trecho atual"
              fullWidth
              value={prefs.highlightMode}
              onChange={(highlightMode) => onUpdatePrefs({ highlightMode })}
              options={[
                { value: 'bg', label: 'Fundo' },
                { value: 'underline', label: 'Sublinhado' },
                { value: 'focus', label: 'Foco' },
              ]}
            />

            {/* Direction notes placement */}
            {(directionEnabled || activeChapter?.directed) && (
              <>
                <div className="mt-3.5 mb-1.5 text-xs text-[var(--muted)]">Notas de direção</div>
                <SegmentedControl<ReaderNotesMode>
                  ariaLabel="Posição das notas de direção"
                  fullWidth
                  value={prefs.notesMode}
                  onChange={(notesMode) => onUpdatePrefs({ notesMode })}
                  options={[
                    { value: 'margin', label: 'Na margem' },
                    { value: 'inline', label: 'Acima' },
                    { value: 'off', label: 'Ocultas' },
                  ]}
                />
              </>
            )}
          </PopoverContent>
        </Popover>
      </header>

      {/* Main editorial reading column */}
      {!activeChapter ? (
        <div className="flex flex-1 items-center justify-center px-6 py-20 text-sm text-[var(--muted)]">
          Carregando capítulos de {book.title}…
        </div>
      ) : (
        <main className="flex-1 px-5 sm:px-7 pb-36">
          <article
            aria-label="Texto do capítulo"
            className={cn(
              'pt-2 hyphens-auto break-words',
              prefs.notesMode === 'margin'
                ? 'mx-auto max-w-[34em] lg:max-w-none lg:w-full'
                : 'mx-auto max-w-[34em]'
            )}
            style={{
              fontFamily: FONT_STACKS[prefs.fontFamily],
              fontSize: `${prefs.fontSize}px`,
              lineHeight: LEADING_VALUES[prefs.leading],
              fontWeight: themeMeta.weight ?? 400,
              overflowWrap: 'anywhere',
            }}
          >
            <div
              className={cn(
                prefs.notesMode === 'margin' &&
                  'lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,600px)_minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_minmax(0,34em)_minmax(0,1fr)]'
              )}
            >
              <header
                className={cn(
                  'mt-[1.2em] mb-[1.6em] text-center',
                  prefs.notesMode === 'margin' && 'lg:col-start-2'
                )}
              >
                {parsedTitle.numeral && (
                  <div className="font-sans text-[13px] font-medium text-[var(--muted)]">
                    {parsedTitle.numeral}
                  </div>
                )}
                {parsedTitle.heading && (
                  <h1 className="mt-1 text-[1.45em] font-medium leading-[1.2] tracking-[-0.014em]">
                    {parsedTitle.heading}
                  </h1>
                )}
              </header>
            </div>

            {!hintDismissed && (
              <div
                className={cn(
                  'mb-5',
                  prefs.notesMode === 'margin' &&
                    'lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,600px)_minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_minmax(0,34em)_minmax(0,1fr)]'
                )}
              >
                <div
                  role="note"
                  className={cn(
                    'flex items-center justify-between gap-2 rounded-xl bg-[var(--fill)] px-3.5 py-2 font-sans text-[13px] leading-snug font-normal text-[var(--muted)]',
                    prefs.notesMode === 'margin' && 'lg:col-start-2'
                  )}
                >
                  <span>Toque em qualquer trecho para ouvir dali, ou use o player abaixo.</span>
                  <button
                    id="reader-dismiss-hint"
                    type="button"
                    onClick={dismissHint}
                    aria-label="Dispensar dica"
                    className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-[var(--muted)] hover:bg-[var(--fill-strong)] hover:text-[var(--fg)] transition-colors cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-[0.28em]">
              {activeChapter.segments.map((seg, idx) => {
                const isCurrent = idx === player.segmentIndex;
                const speakerTag =
                  seg.speaker === 'dialogue' ? seg.speakerName || 'Diálogo' : undefined;
                const noteText = [speakerTag, seg.styleHint].filter(Boolean).join(' · ');
                const showNote =
                  prefs.notesMode !== 'off' && activeChapter.directed && noteText.length > 0;
                const isMargin = prefs.notesMode === 'margin';

                return (
                  <div
                    key={seg.id}
                    className={cn(
                      isMargin &&
                        'lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,600px)_minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_minmax(0,34em)_minmax(0,1fr)] lg:items-start'
                    )}
                  >
                    {showNote && (
                      <div
                        className={cn(
                          'font-sans text-xs leading-[1.4] font-normal not-italic tracking-normal break-words',
                          isCurrent ? 'text-[var(--accent)]' : 'text-[var(--muted)]',
                          isMargin
                            ? 'mb-1 mt-2 text-left lg:col-start-1 lg:justify-self-end lg:text-right lg:max-w-[220px] lg:pr-7 lg:mt-0 lg:mb-0 lg:pt-[0.35em]'
                            : 'mb-1 mt-2 text-left'
                        )}
                      >
                        {noteText}
                      </div>
                    )}

                    <button
                      id={`reader-seg-${idx}`}
                      ref={isCurrent ? activeSegmentRef : null}
                      type="button"
                      aria-current={isCurrent ? 'true' : 'false'}
                      onClick={() => player.playSegment(player.chapterIndex, idx)}
                      className={cn(
                        'block w-[calc(100%+0.8em)] -mx-[0.4em] rounded-md px-[0.4em] py-[0.16em] text-left transition-[background-color,opacity] duration-200 cursor-pointer',
                        isMargin && 'lg:col-start-2',
                        idx > 0 && 'indent-[1.5em]',
                        highlightClass
                      )}
                    >
                      <span className="seg-text">{seg.text}</span>
                    </button>
                  </div>
                );
              })}
            </div>

            {directionEnabled && !activeChapter.directed && (
              <div
                className={cn(
                  prefs.notesMode === 'margin' &&
                    'lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,600px)_minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_minmax(0,34em)_minmax(0,1fr)]'
                )}
              >
                <p
                  className={cn(
                    'mt-8 text-center font-sans text-xs text-[var(--muted)]',
                    prefs.notesMode === 'margin' && 'lg:col-start-2'
                  )}
                >
                  Este capítulo ainda não tem direção de entonação.{' '}
                  <button
                    type="button"
                    onClick={() => setTocOpen(true)}
                    className="font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    Dirigir pelo índice
                  </button>
                </p>
              </div>
            )}
          </article>

          <footer className="mt-10 text-center text-xs text-[var(--muted)] tabular-nums">
            {parsedTitle.numeral ? `${parsedTitle.numeral} · ` : ''}
            {formatMinutes(remainingMin)} restantes no capítulo
          </footer>
        </main>
      )}

      {/* Chapters TOC Sheet */}
      <Sheet open={tocOpen} onOpenChange={setTocOpen}>
        <SheetContent aria-label="Capítulos">
          <div className="flex items-start gap-3 px-5 pt-3 sm:pt-5 pb-4">
            <div className="w-10 shrink-0">
              <BookCover book={book} thumb />
            </div>
            <div className="min-w-0 flex-1">
              <SheetTitle className="font-editorial text-[17px] leading-snug line-clamp-2">
                {book.title}
              </SheetTitle>
              <SheetDescription className="mt-0.5 truncate text-[13px] text-[var(--muted)]">
                {book.author}
              </SheetDescription>
            </div>
            <SheetClose
              aria-label="Fechar"
              className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[var(--fill)] text-[var(--muted)] hover:bg-[var(--fill-strong)] hover:text-[var(--fg)] transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </SheetClose>
          </div>

          <div className="border-b border-[var(--line)] px-5 pb-4 space-y-2">
            {directionEnabled && (
              <Button
                id="toc-direct-chapter"
                variant="secondary"
                className="w-full"
                disabled={directingChapter || !activeChapter}
                onClick={onDirectCurrentChapter}
              >
                {directingChapter && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                <span>
                  {directingChapter
                    ? 'Lendo falas e pausas…'
                    : activeChapter?.directed
                      ? 'Refazer direção deste capítulo'
                      : 'Dirigir entonação deste capítulo'}
                </span>
              </Button>
            )}
            <Button
              id="toc-export-audiobook"
              variant={directionEnabled ? 'ghost' : 'secondary'}
              size={directionEnabled ? 'sm' : 'default'}
              className={directionEnabled ? 'w-full text-[var(--muted)]' : 'w-full'}
              onClick={() => {
                setTocOpen(false);
                onOpenExport();
              }}
            >
              Exportar audiolivro
            </Button>
            {directionEnabled && (
              <p className="text-xs leading-relaxed text-[var(--muted)]">
                A direção identifica quem fala, pausas e o tom de cada trecho. As notas aparecem junto
                ao texto.
              </p>
            )}
          </div>

          <ol className="flex-1 overflow-y-auto thin-scroll px-2 py-2 space-y-0.5">
            {chapters.map((ch) => {
              const isCurrent = ch.index === player.chapterIndex;
              return (
                <li key={ch.id}>
                  <button
                    type="button"
                    aria-current={isCurrent ? 'true' : undefined}
                    onClick={() => {
                      player.selectChapter(ch.index);
                      setTocOpen(false);
                    }}
                    className={cn(
                      'flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-[15px] transition-colors hover:bg-[var(--fill)] cursor-pointer',
                      isCurrent && 'font-semibold text-[var(--accent)]'
                    )}
                  >
                    <span className="truncate">{ch.title}</span>
                    <span
                      className={cn(
                        'shrink-0 text-xs font-normal',
                        isCurrent ? 'text-[var(--accent)]' : 'text-[var(--muted)]'
                      )}
                    >
                      {isCurrent ? 'lendo' : ch.directed ? 'dirigido' : ''}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </SheetContent>
      </Sheet>
    </div>
  );
}
