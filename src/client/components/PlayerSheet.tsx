import { useEffect, useState } from 'react';
import { Loader2, Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import type { BookRecord, ChapterRecord } from '../../shared/domain/book';
import type { ReaderPlayerState } from '../hooks/useReaderPlayer';
import {
  estimateChapterRemainingMinutes,
  formatMinutes,
  formatRate,
  getShortVoiceName,
} from '../lib/format';
import { BookCover } from './BookCover';
import { NextChapterIcon, PrevChapterIcon } from './ChapterSkipIcons';
import { Button } from './ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from './ui/dialog';
import { SegmentedControl } from './ui/segmented-control';
import { Slider } from './ui/slider';

export type SleepTimerMode = 'off' | '15m' | '30m' | 'chapter';

const TIMER_LABELS: Record<SleepTimerMode, string> = {
  off: 'Desligado',
  '15m': '15 min',
  '30m': '30 min',
  chapter: 'Fim do cap.',
};

interface PlayerSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  book: BookRecord;
  chapters: ChapterRecord[];
  player: ReaderPlayerState;
  activeVoice: string;
  sleepTimerMode: SleepTimerMode;
  sleepTimerRemainingSec: number | null;
  inReader: boolean;
  onCycleSleepTimer: () => void;
  onOpenSettings: () => void;
  onOpenExport: () => void;
  onGoReader: () => void;
}

export function PlayerSheet({
  open,
  onOpenChange,
  book,
  chapters,
  player,
  activeVoice,
  sleepTimerMode,
  sleepTimerRemainingSec,
  inReader,
  onCycleSleepTimer,
  onOpenSettings,
  onOpenExport,
  onGoReader,
}: PlayerSheetProps) {
  const chapter = chapters[player.chapterIndex];
  const totalSegments = Math.max(1, chapter?.segments.length ?? 1);
  const maxIndex = Math.max(0, totalSegments - 1);
  const hasPrevChapter = player.chapterIndex > 0;
  const hasNextChapter = player.chapterIndex + 1 < chapters.length;
  const prevChapterTitle = hasPrevChapter ? chapters[player.chapterIndex - 1]?.title : undefined;
  const nextChapterTitle = hasNextChapter ? chapters[player.chapterIndex + 1]?.title : undefined;

  const [scrubValue, setScrubValue] = useState<number | null>(null);

  useEffect(() => {
    setScrubValue(null);
  }, [player.chapterIndex, player.segmentIndex]);

  const displayedSegmentIndex = scrubValue ?? Math.min(player.segmentIndex, maxIndex);
  const remainingMinutes = estimateChapterRemainingMinutes(
    chapter,
    displayedSegmentIndex,
    player.playbackRate
  );

  const isPlaying = player.status === 'playing';
  const isLoading = player.status === 'loading';

  const timerDisplay =
    sleepTimerMode === '15m' || sleepTimerMode === '30m'
      ? sleepTimerRemainingSec !== null
        ? `${Math.max(1, Math.ceil(sleepTimerRemainingSec / 60))} min`
        : TIMER_LABELS[sleepTimerMode]
      : TIMER_LABELS[sleepTimerMode];

  const handleScrubCommit = (vals: number[]) => {
    const target = vals[0];
    setScrubValue(null);
    if (typeof target === 'number') {
      player.playSegment(player.chapterIndex, target);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent variant="sheet" aria-label="Player de narração">
        <div
          aria-hidden="true"
          className="sm:hidden mx-auto mb-3 h-[5px] w-9 rounded-full bg-[var(--line-strong)]"
        />
        <DialogTitle className="sr-only">{book.title}</DialogTitle>
        <DialogDescription className="sr-only">
          Controles de reprodução, velocidade, voz e timer de sono.
        </DialogDescription>

        <div className="mx-auto mt-2 sm:mt-1 mb-5 w-[156px] sm:w-[140px]">
          <BookCover book={book} />
        </div>

        <div className="text-center px-2">
          <h2 className="font-editorial text-[21px] leading-tight tracking-[-0.01em] line-clamp-2">
            {book.title}
          </h2>
          <p className="mt-1 truncate text-sm text-[var(--muted)]">
            {book.author}
            {chapter ? ` · ${chapter.title}` : ''}
          </p>
        </div>

        <div className="mt-5">
          <Slider
            id="player-sheet-scrub"
            min={0}
            max={maxIndex}
            step={1}
            value={[displayedSegmentIndex]}
            disabled={!chapter || totalSegments <= 1}
            aria-label="Trecho do capítulo"
            onValueChange={(vals) => {
              if (typeof vals[0] === 'number') setScrubValue(vals[0]);
            }}
            onValueCommit={handleScrubCommit}
          />
          <div className="mt-1 flex items-center justify-between text-xs text-[var(--muted)] tabular-nums">
            <span>
              Trecho {displayedSegmentIndex + 1} de {totalSegments}
            </span>
            <span>
              {formatMinutes(remainingMinutes)} restantes
              {player.bufferedAheadCount > 0 ? ` · +${player.bufferedAheadCount} em buffer` : ''}
            </span>
          </div>
        </div>

        <div className="my-5 flex items-center justify-center gap-3 sm:gap-4">
          <Button
            id="sheet-prev-chapter"
            variant="ghost"
            size="icon"
            className="h-11 w-11 disabled:opacity-30"
            disabled={!hasPrevChapter}
            onClick={() => player.stepChapter(-1)}
            aria-label="Capítulo anterior"
            title={prevChapterTitle ? `Capítulo anterior: ${prevChapterTitle}` : 'Capítulo anterior'}
          >
            <PrevChapterIcon className="h-5 w-5" aria-hidden="true" />
          </Button>

          <Button
            id="sheet-prev-segment"
            variant="ghost"
            size="icon"
            className="h-12 w-12"
            onClick={() => player.stepSegment(-1)}
            aria-label="Trecho anterior"
            title="Trecho anterior"
          >
            <SkipBack className="h-6 w-6 fill-current" aria-hidden="true" />
          </Button>

          <button
            id="sheet-toggle-play"
            type="button"
            onClick={player.togglePlayPause}
            aria-label={isPlaying || isLoading ? 'Pausar narração' : 'Ouvir'}
            className="grid h-16 w-16 place-items-center rounded-full bg-[var(--accent)] text-[var(--accent-fg)] shadow-md transition-[transform,filter] duration-150 hover:brightness-105 active:scale-95 cursor-pointer"
          >
            {isLoading ? (
              <Loader2 className="h-7 w-7 animate-spin" aria-hidden="true" />
            ) : isPlaying ? (
              <Pause className="h-7 w-7 fill-current" aria-hidden="true" />
            ) : (
              <Play className="h-7 w-7 fill-current ml-0.5" aria-hidden="true" />
            )}
          </button>

          <Button
            id="sheet-next-segment"
            variant="ghost"
            size="icon"
            className="h-12 w-12"
            onClick={() => player.stepSegment(1)}
            aria-label="Próximo trecho"
            title="Próximo trecho"
          >
            <SkipForward className="h-6 w-6 fill-current" aria-hidden="true" />
          </Button>

          <Button
            id="sheet-next-chapter"
            variant="ghost"
            size="icon"
            className="h-11 w-11 disabled:opacity-30"
            disabled={!hasNextChapter}
            onClick={() => player.stepChapter(1)}
            aria-label="Próximo capítulo"
            title={nextChapterTitle ? `Próximo capítulo: ${nextChapterTitle}` : 'Próximo capítulo'}
          >
            <NextChapterIcon className="h-5 w-5" aria-hidden="true" />
          </Button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <button
            id="sheet-speed-btn"
            type="button"
            onClick={player.cyclePlaybackRate}
            className="flex flex-col items-start gap-0.5 rounded-xl bg-[var(--fill)] px-3 py-2.5 text-left hover:bg-[var(--fill-strong)] transition-colors cursor-pointer min-w-0"
          >
            <span className="text-xs text-[var(--muted)]">Velocidade</span>
            <span className="text-sm font-semibold tabular-nums">{formatRate(player.playbackRate)}</span>
          </button>

          <button
            id="sheet-voice-btn"
            type="button"
            onClick={() => {
              onOpenChange(false);
              onOpenSettings();
            }}
            className="flex flex-col items-start gap-0.5 rounded-xl bg-[var(--fill)] px-3 py-2.5 text-left hover:bg-[var(--fill-strong)] transition-colors cursor-pointer min-w-0"
          >
            <span className="text-xs text-[var(--muted)]">Voz</span>
            <span className="text-sm font-semibold truncate max-w-full">
              {getShortVoiceName(activeVoice)}
            </span>
          </button>

          <button
            id="sheet-timer-btn"
            type="button"
            onClick={onCycleSleepTimer}
            className="flex flex-col items-start gap-0.5 rounded-xl bg-[var(--fill)] px-3 py-2.5 text-left hover:bg-[var(--fill-strong)] transition-colors cursor-pointer min-w-0"
          >
            <span className="text-xs text-[var(--muted)]">Timer</span>
            <span className="text-sm font-semibold truncate max-w-full tabular-nums">
              {timerDisplay}
            </span>
          </button>
        </div>

        <div className="mt-4">
          <div className="mb-2 text-xs text-[var(--muted)]">
            Botões do fone e da tela bloqueada
          </div>
          <SegmentedControl
            ariaLabel="Modo dos botões da tela bloqueada"
            fullWidth
            value={player.lockScreenSpeedEnabled ? 'vel' : 'trecho'}
            onChange={(next) => {
              const wantsSpeed = next === 'vel';
              if (wantsSpeed !== player.lockScreenSpeedEnabled) {
                player.toggleLockScreenSpeed();
              }
            }}
            options={[
              { value: 'trecho', label: 'Trocam o trecho' },
              { value: 'vel', label: 'Ajustam a velocidade' },
            ]}
          />
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-3">
          <Button
            id="sheet-export-btn"
            variant="link"
            onClick={() => {
              onOpenChange(false);
              onOpenExport();
            }}
          >
            Exportar audiolivro
          </Button>

          <div className="flex items-center gap-3">
            {player.status !== 'idle' && (
              <Button
                id="sheet-stop-btn"
                variant="link"
                className="text-[var(--muted)]"
                onClick={() => player.stop()}
              >
                Parar
              </Button>
            )}
            {!inReader && (
              <Button
                id="sheet-open-reader-btn"
                variant="link"
                onClick={() => {
                  onOpenChange(false);
                  onGoReader();
                }}
              >
                Ver texto
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
