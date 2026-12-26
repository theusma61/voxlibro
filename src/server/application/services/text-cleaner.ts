import type { NarrationSegment, SpeakerRole } from '../../../shared/domain/book.js';
import { LIMITS } from '../../../shared/validation/schemas.js';

const TARGET_SEGMENT_CHARS = 380;
const MAX_SEGMENT_CHARS = Math.min(540, LIMITS.MAX_SEGMENT_TEXT);

/**
 * Deterministic hue derived from book title so every cover gets a tasteful, warm editorial tone.
 */
export function computeCoverHue(title: string): number {
  let hash = 0;
  for (let i = 0; i < title.length; i += 1) {
    hash = (hash * 31 + title.charCodeAt(i)) >>> 0;
  }
  // Warm editorial range: terracotta, rust, amber, forest, slate-blue, burgundy
  const paletteHues = [14, 24, 34, 152, 198, 212, 348, 28];
  return paletteHues[hash % paletteHues.length];
}

/**
 * Cleans raw extracted PDF/EPUB text: fixes soft hyphens, line-break hyphenation,
 * removes standalone page numbers, and collapses messy whitespace while preserving paragraphs.
 */
export function cleanExtractedText(raw: string): string {
  const normalized = raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u00AD/g, '') // soft hyphen
    .replace(/\u00A0/g, ' ') // non-breaking space
    .replace(/([a-zA-ZÀ-ÿ])-\n([a-zA-ZÀ-ÿ])/g, '$1$2'); // de-hyphenate wrapped PDF words

  const rawLines = normalized.split('\n');
  const cleanedLines: string[] = [];

  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed) {
      cleanedLines.push('');
      continue;
    }
    // Skip standalone page numbers (e.g. "42", "- 42 -", "Página 42", "p. 42")
    if (/^([-–—\s]*\d{1,4}[-–—\s]*|p[aá]g(?:ina)?\.?\s*\d{1,4}|page\s*\d{1,4})$/i.test(trimmed)) {
      continue;
    }
    cleanedLines.push(trimmed);
  }

  // Reconstruct paragraphs: single newlines inside a paragraph become spaces, double newlines split paragraphs
  const paragraphs: string[] = [];
  let buffer: string[] = [];

  const flush = () => {
    if (buffer.length === 0) return;
    const joined = buffer.join(' ').replace(/\s{2,}/g, ' ').trim();
    if (joined.length > 0) {
      paragraphs.push(joined);
    }
    buffer = [];
  };

  for (const line of cleanedLines) {
    if (!line) {
      flush();
      continue;
    }
    // New dialogue turn starts a fresh paragraph
    if (/^[—–-]\s+/.test(line) || /^[“"«]/.test(line)) {
      flush();
    }
    buffer.push(line);
  }
  flush();

  return paragraphs.join('\n\n');
}

export function detectInitialSpeaker(text: string): SpeakerRole {
  const trimmed = text.trim();
  if (/^(—|–|-\s+|[“"«])/.test(trimmed)) {
    return 'dialogue';
  }
  return 'narrator';
}

/**
 * Splits a clean paragraph into natural TTS-sized sentences/segments so streaming playback
 * starts quickly and highlighted read-along stays tight and accurate.
 */
export function segmentParagraphs(
  paragraphs: string[],
  chapterIndex: number
): NarrationSegment[] {
  const segments: NarrationSegment[] = [];
  let segCounter = 0;

  for (const rawParagraph of paragraphs) {
    const paragraph = rawParagraph.replace(/\s{2,}/g, ' ').trim();
    if (!paragraph) continue;

    if (paragraph.length <= MAX_SEGMENT_CHARS) {
      segments.push({
        id: `ch${chapterIndex}-seg${segCounter++}`,
        text: paragraph,
        speaker: detectInitialSpeaker(paragraph),
      });
      continue;
    }

    // Split long paragraphs along sentence boundaries
    const sentences = paragraph.match(/[^.!?…]+[.!?…]+["”»']?|[^.!?…]+$/g) ?? [paragraph];
    let currentChunk = '';

    for (const rawSentence of sentences) {
      const sentence = rawSentence.trim();
      if (!sentence) continue;

      if (currentChunk && currentChunk.length + 1 + sentence.length > TARGET_SEGMENT_CHARS) {
        segments.push({
          id: `ch${chapterIndex}-seg${segCounter++}`,
          text: currentChunk.trim(),
          speaker: detectInitialSpeaker(currentChunk),
        });
        currentChunk = sentence;
      } else {
        currentChunk = currentChunk ? `${currentChunk} ${sentence}` : sentence;
      }

      // Hard safety split if a single run-on sentence exceeds MAX_SEGMENT_CHARS
      while (currentChunk.length > MAX_SEGMENT_CHARS) {
        let cutAt = currentChunk.lastIndexOf(' ', MAX_SEGMENT_CHARS);
        if (cutAt < 120) cutAt = MAX_SEGMENT_CHARS;
        const head = currentChunk.slice(0, cutAt).trim();
        segments.push({
          id: `ch${chapterIndex}-seg${segCounter++}`,
          text: head,
          speaker: detectInitialSpeaker(head),
        });
        currentChunk = currentChunk.slice(cutAt).trim();
      }
    }

    if (currentChunk.trim()) {
      segments.push({
        id: `ch${chapterIndex}-seg${segCounter++}`,
        text: currentChunk.trim(),
        speaker: detectInitialSpeaker(currentChunk),
      });
    }
  }

  return segments;
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

/**
 * Strips repeated headers/footers detected across PDF pages (lines appearing on >= 40% of pages).
 */
export function stripRepeatedPdfHeadersFooters(pages: string[]): string[] {
  if (pages.length < 4) return pages;

  const edgeLineCounts = new Map<string, number>();

  for (const page of pages) {
    const lines = page
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;

    const candidates = new Set<string>();
    candidates.add(lines[0]);
    if (lines.length > 1) candidates.add(lines[lines.length - 1]);

    for (const c of candidates) {
      if (c.length <= 90) {
        const normalizedKey = c.replace(/\d+/g, '#').toLowerCase();
        edgeLineCounts.set(normalizedKey, (edgeLineCounts.get(normalizedKey) ?? 0) + 1);
      }
    }
  }

  const threshold = Math.max(3, Math.floor(pages.length * 0.4));
  const noiseKeys = new Set<string>();
  for (const [key, count] of edgeLineCounts.entries()) {
    if (count >= threshold) noiseKeys.add(key);
  }

  if (noiseKeys.size === 0) return pages;

  return pages.map((page) => {
    const lines = page.split('\n');
    const filtered = lines.filter((line, idx) => {
      const trimmed = line.trim();
      if (!trimmed) return true;
      const isEdge = idx <= 1 || idx >= lines.length - 2;
      if (!isEdge) return true;
      const key = trimmed.replace(/\d+/g, '#').toLowerCase();
      return !noiseKeys.has(key);
    });
    return filtered.join('\n');
  });
}
