import { extractText, getDocumentProxy } from 'unpdf';
import type { ParsedBookDraft, ParsedChapterDraft, SourceFormat } from '../../../shared/domain/book.js';
import { ValidationError } from '../../../shared/domain/errors.js';
import { LIMITS } from '../../../shared/validation/schemas.js';
import type { DocumentParseInput, IDocumentParserPort } from '../../domain/ports/document-parser.port.js';
import {
  cleanExtractedText,
  computeCoverHue,
  countWords,
  segmentParagraphs,
  stripRepeatedPdfHeadersFooters,
} from '../../application/services/text-cleaner.js';

const PAGES_PER_FALLBACK_CHAPTER = 12;
const CHAPTER_HEADING_REGEX = /^(cap[íi]tulo|chapter|parte|part|se[çc][ãa]o|pr[óo]logo|ep[íi]logo|introdu[çc][ãa]o)\b[^\n]{0,80}$/i;

export class PdfDocumentParser implements IDocumentParserPort {
  public supports(format: SourceFormat): boolean {
    return format === 'pdf';
  }

  public async parse(input: DocumentParseInput): Promise<ParsedBookDraft> {
    let rawPages: string[];
    try {
      const pdf = await getDocumentProxy(new Uint8Array(input.buffer));
      const extracted = await extractText(pdf, { mergePages: false });
      rawPages = Array.isArray(extracted.text) ? extracted.text : [String(extracted.text ?? '')];
    } catch {
      throw new ValidationError('Não foi possível abrir o arquivo PDF. Verifique se não está protegido por senha.');
    }

    const strippedPages = stripRepeatedPdfHeadersFooters(rawPages);
    const cleanedPages = strippedPages
      .map((page) => cleanExtractedText(page))
      .filter((page) => page.trim().length > 0);

    if (cleanedPages.length === 0) {
      throw new ValidationError(
        'O PDF não contém texto selecionável (pode ser um documento escaneado em imagem).'
      );
    }

    const title = (input.fileName.replace(/\.pdf$/i, '').trim() || 'Documento PDF').slice(
      0,
      LIMITS.MAX_BOOK_TITLE
    );

    const chapters = this.splitIntoChapters(cleanedPages);
    let totalSegments = 0;
    let totalWords = 0;

    for (const ch of chapters) {
      totalSegments += ch.segments.length;
      totalWords += ch.segments.reduce((acc, s) => acc + countWords(s.text), 0);
    }

    return {
      title,
      author: 'Documento PDF',
      sourceFormat: 'pdf',
      language: input.languageHint ?? 'pt-BR',
      chapters,
      totalSegments,
      totalWords,
      coverHue: computeCoverHue(title),
    };
  }

  private splitIntoChapters(cleanedPages: string[]): ParsedChapterDraft[] {
    const allParagraphs = cleanedPages
      .join('\n\n')
      .split('\n\n')
      .map((p) => p.trim())
      .filter(Boolean);

    // First pass: look for explicit chapter headings
    const detectedBuckets: Array<{ title: string; paragraphs: string[] }> = [];
    let currentBucket: { title: string; paragraphs: string[] } = {
      title: 'Início',
      paragraphs: [],
    };

    for (const paragraph of allParagraphs) {
      if (paragraph.length <= 90 && CHAPTER_HEADING_REGEX.test(paragraph)) {
        if (currentBucket.paragraphs.length > 0) {
          detectedBuckets.push(currentBucket);
        }
        currentBucket = { title: paragraph, paragraphs: [] };
      } else {
        currentBucket.paragraphs.push(paragraph);
      }
    }
    if (currentBucket.paragraphs.length > 0) {
      detectedBuckets.push(currentBucket);
    }

    // If explicit chapters were detected (>= 2), use them
    if (detectedBuckets.length >= 2) {
      return detectedBuckets.slice(0, LIMITS.MAX_CHAPTERS).map((bucket, index) => ({
        index,
        title: bucket.title.slice(0, LIMITS.MAX_BOOK_TITLE),
        segments: segmentParagraphs(bucket.paragraphs, index),
      })).filter((ch) => ch.segments.length > 0);
    }

    // Fallback: group pages into comfortable ~12-page reading sections
    const fallbackChapters: ParsedChapterDraft[] = [];
    for (let start = 0; start < cleanedPages.length; start += PAGES_PER_FALLBACK_CHAPTER) {
      if (fallbackChapters.length >= LIMITS.MAX_CHAPTERS) break;
      const slice = cleanedPages.slice(start, start + PAGES_PER_FALLBACK_CHAPTER);
      const endPage = Math.min(cleanedPages.length, start + PAGES_PER_FALLBACK_CHAPTER);
      const index = fallbackChapters.length;
      const paragraphs = slice
        .join('\n\n')
        .split('\n\n')
        .map((p) => p.trim())
        .filter(Boolean);
      const segments = segmentParagraphs(paragraphs, index);
      if (segments.length === 0) continue;

      fallbackChapters.push({
        index,
        title:
          cleanedPages.length <= PAGES_PER_FALLBACK_CHAPTER
            ? 'Texto Completo'
            : `Parte ${index + 1} (Páginas ${start + 1}–${endPage})`,
        segments,
      });
    }

    return fallbackChapters;
  }
}
