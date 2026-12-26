import type { BookRecord, ChapterRecord } from '../../shared/domain/book';

export function formatMinutes(minutes: number): string {
  const safe = Math.max(0, minutes);
  if (safe < 1) return 'menos de 1 min';
  if (safe < 60) return `${Math.round(safe)} min`;
  const hours = Math.floor(safe / 60);
  const rem = Math.round(safe % 60);
  return `${hours} h${rem > 0 ? ` ${rem} min` : ''}`;
}

export function formatRate(rate: number): string {
  const formatted = Number.isInteger(rate)
    ? rate.toFixed(1)
    : rate.toFixed(2).replace(/0$/, '');
  return `${formatted.replace('.', ',')}×`;
}

export function getShortVoiceName(voiceId: string): string {
  const cleaned = voiceId
    .replace(/^[a-z]{2}-[A-Z]{2}-/, '')
    .replace(/(Multilingual)?Neural$/, '')
    .trim();
  return cleaned || voiceId || 'Padrão';
}

export function estimateBookProgress(book: BookRecord): number {
  if (book.chapterCount <= 0) return 0;
  if (book.currentChapterIndex === 0 && book.currentSegmentIndex === 0) return 0;
  const chapterBase = book.currentChapterIndex / book.chapterCount;
  const approxSegsPerChapter = Math.max(1, book.totalSegments / book.chapterCount);
  const intraChapter = Math.min(1, book.currentSegmentIndex / approxSegsPerChapter) / book.chapterCount;
  return Math.min(1, Math.max(0.01, chapterBase + intraChapter));
}

export function estimateRemainingMinutes(book: BookRecord, playbackRate = 1): number {
  const progress = estimateBookProgress(book);
  const wordsLeft = Math.max(0, book.totalWords * (1 - progress));
  return wordsLeft / 155 / Math.max(0.5, playbackRate);
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function estimateChapterRemainingMinutes(
  chapter: ChapterRecord | undefined,
  fromSegmentIndex: number,
  playbackRate = 1
): number {
  if (!chapter) return 0;
  const words = chapter.segments
    .slice(Math.max(0, fromSegmentIndex))
    .reduce((acc, seg) => acc + countWords(seg.text), 0);
  return words / 155 / Math.max(0.5, playbackRate);
}

export function splitChapterTitle(title: string): { numeral: string; heading: string } {
  const trimmed = title.trim();
  const dashMatch = trimmed.match(/^(Cap[ií]tulo\s+[IVXLC\d]+)\s*[—–\-:]\s*(.*)$/i);
  if (dashMatch) {
    return { numeral: dashMatch[1], heading: dashMatch[2] || dashMatch[1] };
  }
  const romanMatch = trimmed.match(/^([IVXLC]+)\.\s+(.*)$/);
  if (romanMatch) {
    return { numeral: `Capítulo ${romanMatch[1]}`, heading: romanMatch[2] };
  }
  if (/^[IVXLC]+$/.test(trimmed)) {
    return { numeral: `Capítulo ${trimmed}`, heading: '' };
  }
  return { numeral: '', heading: trimmed };
}
