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

interface ManifestItem {
  id: string;
  href: string;
  mediaType: string;
  properties: string;
}

interface DomNode {
  type: string;
  name?: string;
  data?: string;
  children?: DomNode[];
}

const MAX_RAW_COVER_BYTES = 4 * 1024 * 1024; // 4 MB raw cap before client-side compression

const BLOCK_TAGS = new Set([
  'address',
  'article',
  'aside',
  'blockquote',
  'caption',
  'dd',
  'details',
  'div',
  'dl',
  'dt',
  'figcaption',
  'figure',
  'footer',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'hr',
  'li',
  'main',
  'nav',
  'ol',
  'p',
  'pre',
  'section',
  'summary',
  'table',
  'tbody',
  'td',
  'tfoot',
  'th',
  'thead',
  'tr',
  'ul',
]);

const SKIP_TAGS = new Set([
  'head',
  'noscript',
  'rp',
  'rt',
  'script',
  'style',
  'svg',
  'template',
  'title',
]);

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
    const manifest = new Map<string, ManifestItem>();

    $opf('manifest item').each((_, el) => {
      const id = $opf(el).attr('id');
      const href = $opf(el).attr('href');
      const mediaType = $opf(el).attr('media-type') ?? '';
      const properties = $opf(el).attr('properties') ?? '';
      if (id && href) {
        manifest.set(id, {
          id,
          href: this.safeDecodeUri(href),
          mediaType,
          properties,
        });
      }
    });

    const spineIds: string[] = [];
    $opf('spine itemref').each((_, el) => {
      const idref = $opf(el).attr('idref');
      if (idref) spineIds.push(idref);
    });

    const coverImage = await this.extractCoverImage(zip, $opf, opfDir, manifest, spineIds);

    const chapters: ParsedChapterDraft[] = [];
    let totalSegments = 0;
    let totalWords = 0;

    for (const idref of spineIds) {
      if (chapters.length >= LIMITS.MAX_CHAPTERS) break;
      const item = manifest.get(idref);
      if (!item) continue;
      if (!item.mediaType.includes('html') && !/\.(x?html?|xml)$/i.test(item.href)) continue;

      const resolvedPath = this.resolveZipPath(opfDir, item.href);
      if (!resolvedPath) continue;
      const html = await this.findZipFile(zip, resolvedPath)?.async('string');
      if (!html) continue;

      const $doc = cheerio.load(html, {
        xml: { xmlMode: false, recognizeSelfClosing: true },
      });
      $doc(
        'script, style, nav, noscript, template, svg, rt, rp, sup.footnote, aside[epub\\:type="footnote"], aside[epub\\:type="endnote"], aside[epub\\:type="rearnote"], [epub\\:type="pagebreak"], [role="doc-pagebreak"], [hidden]'
      ).remove();

      $doc('[style]').each((_, el) => {
        const style = $doc(el).attr('style') ?? '';
        if (/\b(?:display\s*:\s*none|visibility\s*:\s*hidden)\b/i.test(style)) {
          $doc(el).remove();
        }
      });

      const heading = this.extractHeading($doc) || `Capítulo ${chapters.length + 1}`;
      const blockTexts = this.extractBodyBlocks($doc);
      const bodyText = blockTexts.join('\n\n');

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
      ...(coverImage ? { coverImage } : {}),
    };
  }

  private extractHeading($doc: cheerio.CheerioAPI): string {
    let heading = '';
    $doc('h1, h2, h3').each((_, el) => {
      if (heading) return;
      const text = this.extractInlineText(el as unknown as DomNode)
        .replace(/\s+/g, ' ')
        .trim();
      if (text) heading = text;
    });
    if (heading) return heading;
    return $doc('title').first().text().replace(/\s+/g, ' ').trim();
  }

  private extractInlineText(node: DomNode): string {
    if (node.type === 'text') {
      return (node.data ?? '').replace(/[\r\n\t]+/g, ' ');
    }
    if (node.type === 'tag' || node.type === 'root') {
      const tag = node.type === 'tag' ? (node.name ?? '').toLowerCase() : '';
      if (tag && SKIP_TAGS.has(tag)) return '';
      if (tag === 'br') return ' ';
      const children = Array.isArray(node.children) ? node.children : [];
      return children.map((child) => this.extractInlineText(child)).join('');
    }
    return '';
  }

  /**
   * Walks the body DOM once so every text node is emitted at most once,
   * eliminating duplication from nested blockquotes, lists, or paragraphs.
   */
  private extractBodyBlocks($doc: cheerio.CheerioAPI): string[] {
    const root = ($doc('body')[0] ?? $doc.root()[0]) as unknown as DomNode | undefined;
    if (!root) return [];

    const blocks: string[] = [];
    const inlineParts: string[] = [];

    const flush = () => {
      if (inlineParts.length === 0) return;
      const joined = inlineParts
        .join('')
        .replace(/[ \t\r\f\v]+/g, ' ')
        .replace(/ *\n */g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
      inlineParts.length = 0;
      if (joined.length > 0) {
        blocks.push(joined);
      }
    };

    const walk = (node: DomNode) => {
      if (node.type === 'text') {
        const text = node.data ?? '';
        if (text) {
          inlineParts.push(text.replace(/[\r\n\t]+/g, ' '));
        }
        return;
      }

      if (node.type === 'tag' || node.type === 'root') {
        const tag = node.type === 'tag' ? (node.name ?? '').toLowerCase() : '';
        if (tag && SKIP_TAGS.has(tag)) return;

        if (tag === 'br') {
          inlineParts.push('\n');
          return;
        }

        const isBlock = Boolean(tag && BLOCK_TAGS.has(tag));
        if (isBlock) flush();

        const children = Array.isArray(node.children) ? node.children : [];
        for (const child of children) {
          walk(child);
        }

        if (isBlock) flush();
      }
    };

    walk(root);
    flush();
    return blocks;
  }

  private async extractCoverImage(
    zip: JSZip,
    $opf: cheerio.CheerioAPI,
    opfDir: string,
    manifest: Map<string, ManifestItem>,
    spineIds: string[]
  ): Promise<string | undefined> {
    const manifestList = Array.from(manifest.values());

    // 1. EPUB 3 standard: <item properties="cover-image" ... />
    const epub3Cover = manifestList.find((item) =>
      item.properties.split(/\s+/).includes('cover-image')
    );
    if (epub3Cover) {
      const dataUrl = await this.readCoverFromManifestItem(zip, opfDir, epub3Cover);
      if (dataUrl) return dataUrl;
    }

    // 2. EPUB 2 standard: <meta name="cover" content="cover-id" />
    let metaCoverContent: string | undefined;
    $opf('metadata meta, meta').each((_, el) => {
      if (metaCoverContent) return;
      const name = ($opf(el).attr('name') ?? '').trim().toLowerCase();
      if (name === 'cover') {
        const content = ($opf(el).attr('content') ?? '').trim();
        if (content) metaCoverContent = content;
      }
    });

    if (metaCoverContent) {
      const byId = manifest.get(metaCoverContent);
      if (byId) {
        const dataUrl = await this.readCoverFromManifestItem(zip, opfDir, byId);
        if (dataUrl) return dataUrl;
      }
      const decodedContent = this.safeDecodeUri(metaCoverContent);
      const byHref = manifestList.find(
        (item) =>
          item.href === decodedContent ||
          path.posix.basename(item.href).toLowerCase() === path.posix.basename(decodedContent).toLowerCase()
      );
      if (byHref) {
        const dataUrl = await this.readCoverFromManifestItem(zip, opfDir, byHref);
        if (dataUrl) return dataUrl;
      }
    }

    // 3. EPUB 2 guide: <guide><reference type="cover" href="..." /></guide>
    let guideCoverHref: string | undefined;
    $opf('guide reference').each((_, el) => {
      if (guideCoverHref) return;
      const type = ($opf(el).attr('type') ?? '').trim().toLowerCase();
      if (type === 'cover') {
        const href = ($opf(el).attr('href') ?? '').trim();
        if (href) guideCoverHref = this.safeDecodeUri(href);
      }
    });
    if (guideCoverHref) {
      const resolved = this.resolveZipPath(opfDir, guideCoverHref);
      if (resolved) {
        const directImg = await this.readImageAsDataUrl(zip, resolved);
        if (directImg) return directImg;
        const fromHtml = await this.extractFirstImageFromHtml(zip, resolved);
        if (fromHtml) return fromHtml;
      }
    }

    // 4. Heuristic: manifest image whose id or filename contains "cover" (excluding backcover)
    const imageCandidates = manifestList.filter(
      (item) => this.isRasterImageItem(item) && this.looksLikeFrontCover(item.id, item.href)
    );
    for (const candidate of imageCandidates) {
      const dataUrl = await this.readCoverFromManifestItem(zip, opfDir, candidate);
      if (dataUrl) return dataUrl;
    }

    // 5. Fallback: first spine item if it looks like a cover XHTML page
    const firstSpineId = spineIds[0];
    if (firstSpineId) {
      const firstItem = manifest.get(firstSpineId);
      if (firstItem && this.looksLikeFrontCover(firstItem.id, firstItem.href)) {
        const dataUrl = await this.readCoverFromManifestItem(zip, opfDir, firstItem);
        if (dataUrl) return dataUrl;
      }
    }

    return undefined;
  }

  private async readCoverFromManifestItem(
    zip: JSZip,
    opfDir: string,
    item: ManifestItem
  ): Promise<string | undefined> {
    const resolved = this.resolveZipPath(opfDir, item.href);
    if (!resolved) return undefined;

    if (this.isRasterImageItem(item)) {
      return this.readImageAsDataUrl(zip, resolved);
    }

    if (item.mediaType.includes('html') || /\.(x?html?|xml)$/i.test(item.href)) {
      return this.extractFirstImageFromHtml(zip, resolved);
    }

    // Some EPUBs omit media-type on image manifest items; try reading as raster image anyway
    return this.readImageAsDataUrl(zip, resolved);
  }

  private async extractFirstImageFromHtml(
    zip: JSZip,
    htmlPath: string
  ): Promise<string | undefined> {
    const html = await this.findZipFile(zip, htmlPath)?.async('string');
    if (!html) return undefined;

    const $doc = cheerio.load(html);
    const htmlDir = path.posix.dirname(htmlPath);
    const srcs: string[] = [];

    $doc('img').each((_, el) => {
      const src = ($doc(el).attr('src') ?? '').trim();
      if (src) srcs.push(this.safeDecodeUri(src));
    });
    $doc('image').each((_, el) => {
      const href = ($doc(el).attr('xlink:href') ?? $doc(el).attr('href') ?? '').trim();
      if (href) srcs.push(this.safeDecodeUri(href));
    });

    for (const src of srcs) {
      if (/^(https?:|data:)/i.test(src)) continue;
      const imgPath = this.resolveZipPath(htmlDir, src);
      if (!imgPath) continue;
      const dataUrl = await this.readImageAsDataUrl(zip, imgPath);
      if (dataUrl) return dataUrl;
    }

    return undefined;
  }

  private async readImageAsDataUrl(zip: JSZip, zipPath: string): Promise<string | undefined> {
    const entry = this.findZipFile(zip, zipPath);
    if (!entry) return undefined;

    try {
      const buffer = await entry.async('nodebuffer');
      if (!buffer || buffer.length === 0 || buffer.length > MAX_RAW_COVER_BYTES) {
        return undefined;
      }
      const mimeType = this.detectRasterImageMime(buffer);
      if (!mimeType) return undefined;
      return `data:${mimeType};base64,${buffer.toString('base64')}`;
    } catch {
      return undefined;
    }
  }

  private detectRasterImageMime(buf: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif' | null {
    if (buf.length < 12) return null;
    // JPEG: FF D8 FF
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      return 'image/jpeg';
    }
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    ) {
      return 'image/png';
    }
    // GIF: GIF87a or GIF89a
    if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) {
      return 'image/gif';
    }
    // WebP: RIFF....WEBP
    if (
      buf[0] === 0x52 &&
      buf[1] === 0x49 &&
      buf[2] === 0x46 &&
      buf[3] === 0x46 &&
      buf[8] === 0x57 &&
      buf[9] === 0x45 &&
      buf[10] === 0x42 &&
      buf[11] === 0x50
    ) {
      return 'image/webp';
    }
    return null;
  }

  private isRasterImageItem(item: ManifestItem): boolean {
    const mt = item.mediaType.toLowerCase();
    if (mt === 'image/jpeg' || mt === 'image/jpg' || mt === 'image/png' || mt === 'image/webp' || mt === 'image/gif') {
      return true;
    }
    return /\.(jpe?g|png|webp|gif)$/i.test(item.href);
  }

  private looksLikeFrontCover(id: string, href: string): boolean {
    const base = path.posix.basename(href).toLowerCase();
    const lowerId = id.toLowerCase();
    const combined = `${lowerId} ${base}`;
    if (!/cover/i.test(combined)) return false;
    if (/back[-_ ]?cover/i.test(combined)) return false;
    return true;
  }

  private resolveZipPath(baseDir: string, href: string): string | null {
    const cleanHref = href.split('#')[0].split('?')[0].trim();
    if (!cleanHref) return null;
    const joined = baseDir === '.' ? cleanHref : path.posix.join(baseDir, cleanHref);
    const normalized = path.posix.normalize(joined).replace(/^\/+/, '');
    if (!normalized || normalized.startsWith('..')) return null;
    return normalized;
  }

  private findZipFile(zip: JSZip, targetPath: string): JSZip.JSZipObject | null {
    const direct = zip.file(targetPath);
    if (direct) return direct;
    const lower = targetPath.toLowerCase();
    for (const [key, file] of Object.entries(zip.files)) {
      if (!file.dir && key.toLowerCase() === lower) {
        return file;
      }
    }
    return null;
  }

  private safeDecodeUri(value: string): string {
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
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
