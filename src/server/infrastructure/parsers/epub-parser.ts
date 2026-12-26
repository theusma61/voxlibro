import path from 'node:path';
import JSZip from 'jszip';
import * as cheerio from 'cheerio';
import type { ParsedBookDraft, ParsedChapterDraft, SourceFormat } from '../../../shared/domain/book.js';
import { ValidationError } from '../../../shared/domain/errors.js';
import { LIMITS } from '../../../shared/validation/schemas.js';
import type { DocumentParseInput, IDocumentParserPort } from '../../domain/ports/document-parser.port.js';
import {
  cleanExtractedText,
  computeCoverHue,
  countWords,
  segmentParagraphs,
} from '../../application/services/text-cleaner.js';

export class EpubDocumentParser implements IDocumentParserPort {
  public supports(format: SourceFormat): boolean {
    return format === 'epub';
  }

  public async parse(input: DocumentParseInput): Promise<ParsedBookDraft> {
    let zip: JSZip;
    try {
      zip = await JSZip.loadAsync(input.buffer);
    } catch {
      throw new ValidationError('Arquivo EPUB inválido ou corrompido.');
    }

    const containerXml = await zip.file('META-INF/container.xml')?.async('string');
    if (!containerXml) {
      throw new ValidationError('Estrutura EPUB incompleta (container.xml ausente).');
    }

    const $container = cheerio.load(containerXml, { xmlMode: true });
    const opfPath = $container('rootfile').attr('full-path');
    if (!opfPath) {
      throw new ValidationError('Metadados OPF não encontrados no EPUB.');
    }

    const opfXml = await zip.file(opfPath)?.async('string');
    if (!opfXml) {
      throw new ValidationError('Arquivo OPF ausente dentro do EPUB.');
    }

    const $opf = cheerio.load(opfXml, { xmlMode: true });
    const fallbackTitle = input.fileName.replace(/\.epub$/i, '').trim() || 'Livro EPUB';
    const title = ($opf('dc\\:title, title').first().text().trim() || fallbackTitle).slice(
      0,
      LIMITS.MAX_BOOK_TITLE
    );
    const author = ($opf('dc\\:creator, creator').first().text().trim() || 'Autor desconhecido').slice(
      0,
      LIMITS.MAX_AUTHOR_NAME
    );
    const rawLang = $opf('dc\\:language, language').first().text().trim();
    const language = rawLang ? this.normalizeLang(rawLang) : input.languageHint ?? 'pt-BR';

    const opfDir = path.posix.dirname(opfPath);
    const manifest = new Map<string, { href: string; mediaType: string }>();

    $opf('manifest item').each((_, el) => {
      const id = $opf(el).attr('id');
      const href = $opf(el).attr('href');
      const mediaType = $opf(el).attr('media-type') ?? '';
      if (id && href) {
        manifest.set(id, { href: decodeURIComponent(href), mediaType });
      }
    });

    const spineIds: string[] = [];
    $opf('spine itemref').each((_, el) => {
      const idref = $opf(el).attr('idref');
      if (idref) spineIds.push(idref);
    });

    const chapters: ParsedChapterDraft[] = [];
    let totalSegments = 0;
    let totalWords = 0;

    for (const idref of spineIds) {
      if (chapters.length >= LIMITS.MAX_CHAPTERS) break;
      const item = manifest.get(idref);
      if (!item) continue;
      if (!item.mediaType.includes('html') && !/\.(x?html?|xml)$/i.test(item.href)) continue;

      const resolvedPath = opfDir === '.' ? item.href : path.posix.join(opfDir, item.href);
      const html = await zip.file(resolvedPath)?.async('string');
      if (!html) continue;

      const $doc = cheerio.load(html);
      $doc('script, style, nav, sup.footnote, aside[epub\\:type="footnote"]').remove();

      const heading =
        $doc('h1, h2, h3, title').first().text().replace(/\s+/g, ' ').trim() ||
        `Capítulo ${chapters.length + 1}`;

      const blockTexts: string[] = [];
      $doc('p, blockquote, li, h1, h2, h3, h4').each((_, el) => {
        const txt = $doc(el).text().replace(/\s+/g, ' ').trim();
        if (txt.length > 0) blockTexts.push(txt);
      });

      const bodyText =
        blockTexts.length > 0
          ? blockTexts.join('\n\n')
          : $doc('body').text();

      const cleaned = cleanExtractedText(bodyText);
      const paragraphs = cleaned.split('\n\n').filter((p) => p.length > 1);
      if (paragraphs.length === 0) continue;

      // Skip ultra-short cover/copyright boilerplate pages with < 8 words unless it's the only content
      const chapterWords = countWords(cleaned);
      if (chapterWords < 8 && spineIds.length > 3) continue;

      const chapterIndex = chapters.length;
      const segments = segmentParagraphs(paragraphs, chapterIndex);
      if (segments.length === 0) continue;

      chapters.push({
        index: chapterIndex,
        title: heading.slice(0, LIMITS.MAX_BOOK_TITLE),
        segments,
      });
      totalSegments += segments.length;
      totalWords += chapterWords;
    }

    return {
      title,
      author,
      sourceFormat: 'epub',
      language,
      chapters,
      totalSegments,
      totalWords,
      coverHue: computeCoverHue(title),
    };
  }

  private normalizeLang(raw: string): string {
    const clean = raw.trim().toLowerCase();
    if (clean === 'pt' || clean === 'pt-br' || clean === 'pt_br') return 'pt-BR';
    if (clean === 'pt-pt') return 'pt-PT';
    if (clean === 'en' || clean === 'en-us') return 'en-US';
    if (clean === 'es') return 'es-ES';
    return raw.slice(0, 20);
  }
}
