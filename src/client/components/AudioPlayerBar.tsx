import { Loader2, Pause, Play, SkipForward } from 'lucide-react';
import type { BookRecord, ChapterRecord } from '../../shared/domain/book';
import type { ReaderPlayerState } from '../hooks/useReaderPlayer';
import { BookCover } from './BookCover';
import { NextChapterIcon } from './ChapterSkipIcons';
import { Button } from './ui/button';

interface AudioPlayerBarProps {
  book: BookRecord;
  chapters: ChapterRecord[];
  player: ReaderPlayerState;
  onOpenSheet: () => void;
}

export function AudioPlayerBar({ book, chapters, player, onOpenSheet }: AudioPlayerBarProps) {
  const chapter = chapters[player.chapterIndex];
  const totalSegments = Math.max(1, chapter?.segments.length ?? book.totalSegments);
  const currentSegmentDisplay = Math.min(player.segmentIndex + 1, totalSegments);
  const progressPct = Math.min(100, Math.max(0, (currentSegmentDisplay / totalSegments) * 100));
  const hasNextChapter = player.chapterIndex + 1 < chapters.length;
  const nextChapterTitle = hasNextChapter ? chapters[player.chapterIndex + 1]?.title : undefined;

  const isPlaying = player.status === 'playing';
  const isLoading = player.status === 'loading';

  return (
    <div
      role="region"
      aria-label="Controles de narração"
      className="glass-pill fixed left-1/2 -translate-x-1/2 bottom-[calc(14px+env(safe-area-inset-bottom,0px))] sm:bottom-5 z-30 w-[min(440px,calc(100%-24px))] flex items-center gap-0.5 sm:gap-1 rounded-2xl border border-[var(--line)] pl-2 pr-1.5 py-1.5 shadow-[0_12px_30px_-12px_rgba(0,0,0,0.34)] overflow-hidden"
    >
      <button
        id="mini-player-open"
        type="button"
        onClick={onOpenSheet}
        className="flex flex-1 min-w-0 items-center gap-2.5 sm:gap-3 text-left pr-1 rounded-xl py-0.5 cursor-pointer hover:bg-[var(--fill)] transition-colors"
        aria-label={`Abrir player de ${book.title}`}
      >
        <div className="w-9 shrink-0">
          <BookCover book={book} thumb />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium leading-tight">
            {chapter?.title ?? book.title}
          </div>
          <div className="flex min-w-0 gap-1 text-xs text-[var(--muted)] tabular-nums mt-0.5">
            <span className="truncate">{book.title}</span>
            <span className="shrink-0">
              · {currentSegmentDisplay} de {totalSegments}
            </span>
          </div>
        </div>
      </button>

      <Button
        id="player-toggle-play"
        variant="ghost"
        size="icon"
        className="h-9 w-9 sm:h-10 sm:w-10"
        onClick={player.togglePlayPause}
        aria-label={isPlaying || isLoading ? 'Pausar narração' : 'Ouvir'}
      >
        {isLoading ? (
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
        ) : isPlaying ? (
          <Pause className="h-5 w-5 fill-current" aria-hidden="true" />
        ) : (
          <Play className="h-5 w-5 fill-current ml-0.5" aria-hidden="true" />
        )}
      </Button>

      <Button
        id="player-next-segment"
        variant="ghost"
        size="icon"
        className="h-9 w-9 sm:h-10 sm:w-10"
        onClick={() => player.stepSegment(1)}
        aria-label="Próximo trecho"
        title="Próximo trecho"
      >
        <SkipForward className="h-[18px] w-[18px] fill-current" aria-hidden="true" />
      </Button>

      <Button
        id="player-next-chapter"
        variant="ghost"
        size="icon"
        className="h-9 w-9 sm:h-10 sm:w-10 disabled:opacity-30"
        disabled={!hasNextChapter}
        onClick={() => player.stepChapter(1)}
        aria-label="Próximo capítulo"
        title={nextChapterTitle ? `Próximo capítulo: ${nextChapterTitle}` : 'Próximo capítulo'}
      >
        <NextChapterIcon className="h-[18px] w-[18px]" aria-hidden="true" />
      </Button>

      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-3.5 right-3.5 bottom-[2px] h-[2px] overflow-hidden rounded-full bg-[var(--fill-strong)]"
      >
        <div
          className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>
    </div>
  );
}
