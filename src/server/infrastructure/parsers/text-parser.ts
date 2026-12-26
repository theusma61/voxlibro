import type { ParsedBookDraft, ParsedChapterDraft, SourceFormat } from '../../../shared/domain/book.js';
import { LIMITS } from '../../../shared/validation/schemas.js';
import type { DocumentParseInput, IDocumentParserPort } from '../../domain/ports/document-parser.port.js';
import {
  cleanExtractedText,
  computeCoverHue,
  countWords,
  segmentParagraphs,
} from '../../application/services/text-cleaner.js';

export class TextDocumentParser implements IDocumentParserPort {
  public supports(format: SourceFormat): boolean {
    return format === 'txt' || format === 'md';
  }

  public async parse(input: DocumentParseInput): Promise<ParsedBookDraft> {
    const raw = input.buffer.toString('utf-8');
    const title = (input.fileName.replace(/\.(txt|md|markdown)$/i, '').trim() || 'Texto').slice(
      0,
      LIMITS.MAX_BOOK_TITLE
    );

    const sections = this.splitMarkdownOrTextSections(raw, input.format);
    const chapters: ParsedChapterDraft[] = [];
    let totalSegments = 0;
    let totalWords = 0;

    for (const section of sections.slice(0, LIMITS.MAX_CHAPTERS)) {
      const cleaned = cleanExtractedText(section.body);
      const paragraphs = cleaned
        .split('\n\n')
        .map((p) => p.trim())
        .filter(Boolean);
      if (paragraphs.length === 0) continue;

      const index = chapters.length;
      const segments = segmentParagraphs(paragraphs, index);
      if (segments.length === 0) continue;

      chapters.push({
        index,
        title: section.title.slice(0, LIMITS.MAX_BOOK_TITLE),
        segments,
      });
      totalSegments += segments.length;
      totalWords += countWords(cleaned);
    }

    return {
      title,
      author: input.format === 'md' ? 'Markdown' : 'Texto',
      sourceFormat: input.format,
      language: input.languageHint ?? 'pt-BR',
      chapters,
      totalSegments,
      totalWords,
      coverHue: computeCoverHue(title),
    };
  }

  private splitMarkdownOrTextSections(
    raw: string,
    format: SourceFormat
  ): Array<{ title: string; body: string }> {
    const lines = raw.replace(/\r\n/g, '\n').split('\n');
    const sections: Array<{ title: string; body: string }> = [];
    let currentTitle = 'Capítulo 1';
    let currentLines: string[] = [];

    const flush = () => {
      const body = currentLines.join('\n').trim();
      if (body.length > 0) {
        sections.push({ title: currentTitle, body });
      }
      currentLines = [];
    };

    for (const line of lines) {
      const mdMatch = format === 'md' ? line.match(/^#{1,2}\s+(.+)$/) : null;
      const txtChapterMatch = line.trim().match(/^(cap[íi]tulo|chapter|parte)\s+[\w\dIVXLCDM]+.*$/i);

      if (mdMatch) {
        flush();
        currentTitle = mdMatch[1].trim();
      } else if (txtChapterMatch && line.trim().length <= 80) {
        flush();
        currentTitle = line.trim();
      } else {
        // Strip basic markdown syntax for cleaner speech synthesis
        const cleanLine =
          format === 'md'
            ? line
                .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
                .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
                .replace(/[`*_~]/g, '')
            : line;
        currentLines.push(cleanLine);
      }
    }
    flush();

    return sections.length > 0 ? sections : [{ title: 'Texto Completo', body: raw }];
  }
}
