import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { EpubDocumentParser } from '../src/server/infrastructure/parsers/epub-parser.js';
import { LIMITS, validateBookForPersistence } from '../src/shared/validation/schemas.js';

// Minimal valid raster image buffers (with valid magic bytes)
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);
const TINY_JPEG = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9,
]);
const TINY_WEBP = Buffer.from([
  0x52, 0x49, 0x46, 0x46, 0x1a, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
]);

async function buildEpubBuffer(options: {
  opfContent: string;
  extraFiles?: Record<string, string | Buffer>;
}): Promise<Buffer> {
  const zip = new JSZip();
  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`
  );
  zip.file('OEBPS/content.opf', options.opfContent);
  zip.file(
    'OEBPS/ch1.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
  <head><title>Capítulo 1</title></head>
  <body>
    <h1>Capítulo 1</h1>
    <p>Era uma manhã clara quando o viajante abriu o livro pela primeira vez na biblioteca silenciosa.</p>
  </body>
</html>`
  );
  for (const [filePath, content] of Object.entries(options.extraFiles ?? {})) {
    zip.file(filePath, content);
  }
  return zip.generateAsync({ type: 'nodebuffer' });
}

describe('EpubDocumentParser cover extraction', () => {
  const parser = new EpubDocumentParser();

  it('extracts cover image from EPUB 3 properties="cover-image"', async () => {
    const buffer = await buildEpubBuffer({
      opfContent: `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>Dom Casmurro</dc:title>
    <dc:creator>Machado de Assis</dc:creator>
    <dc:language>pt-BR</dc:language>
  </metadata>
  <manifest>
    <item id="img-cover" href="images/front.png" media-type="image/png" properties="cover-image"/>
    <item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine>
    <itemref idref="ch1"/>
  </spine>
</package>`,
      extraFiles: {
        'OEBPS/images/front.png': TINY_PNG,
      },
    });

    const parsed = await parser.parse({
      buffer,
      fileName: 'dom-casmurro.epub',
      format: 'epub',
    });

    expect(parsed.coverImage).toBe(`data:image/png;base64,${TINY_PNG.toString('base64')}`);
  });

  it('extracts cover image from EPUB 2 <meta name="cover">', async () => {
    const buffer = await buildEpubBuffer({
      opfContent: `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="2.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>Memórias Póstumas</dc:title>
    <dc:creator>Machado de Assis</dc:creator>
    <meta name="cover" content="my-cover-id"/>
  </metadata>
  <manifest>
    <item id="my-cover-id" href="art/capa.jpg" media-type="image/jpeg"/>
    <item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine>
    <itemref idref="ch1"/>
  </spine>
</package>`,
      extraFiles: {
        'OEBPS/art/capa.jpg': TINY_JPEG,
      },
    });

    const parsed = await parser.parse({
      buffer,
      fileName: 'memorias.epub',
      format: 'epub',
    });

    expect(parsed.coverImage).toBe(`data:image/jpeg;base64,${TINY_JPEG.toString('base64')}`);
  });

  it('extracts cover image referenced inside a guide cover XHTML page', async () => {
    const buffer = await buildEpubBuffer({
      opfContent: `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="2.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>Grande Sertão</dc:title>
    <dc:creator>Guimarães Rosa</dc:creator>
  </metadata>
  <manifest>
    <item id="titlepage" href="text/titlepage.xhtml" media-type="application/xhtml+xml"/>
    <item id="img1" href="images/hero.webp" media-type="image/webp"/>
    <item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine>
    <itemref idref="ch1"/>
  </spine>
  <guide>
    <reference type="cover" title="Cover" href="text/titlepage.xhtml"/>
  </guide>
</package>`,
      extraFiles: {
        'OEBPS/text/titlepage.xhtml': `<html xmlns="http://www.w3.org/1999/xhtml"><body><svg><image xlink:href="../images/hero.webp"/></svg></body></html>`,
        'OEBPS/images/hero.webp': TINY_WEBP,
      },
    });

    const parsed = await parser.parse({
      buffer,
      fileName: 'sertao.epub',
      format: 'epub',
    });

    expect(parsed.coverImage).toBe(`data:image/webp;base64,${TINY_WEBP.toString('base64')}`);
  });

  it('omits coverImage when EPUB has no cover or only invalid/SVG cover', async () => {
    const buffer = await buildEpubBuffer({
      opfContent: `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>Sem Capa</dc:title>
  </metadata>
  <manifest>
    <item id="svg-cover" href="cover.svg" media-type="image/svg+xml" properties="cover-image"/>
    <item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine>
    <itemref idref="ch1"/>
  </spine>
</package>`,
      extraFiles: {
        'OEBPS/cover.svg': '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      },
    });

    const parsed = await parser.parse({
      buffer,
      fileName: 'sem-capa.epub',
      format: 'epub',
    });

    expect(parsed.coverImage).toBeUndefined();
  });
});

describe('EpubDocumentParser text extraction and deduplication', () => {
  const parser = new EpubDocumentParser();

  const standardOpf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>Casa de céu e sopro</dc:title>
    <dc:creator>Autor Teste</dc:creator>
    <dc:language>pt-BR</dc:language>
  </metadata>
  <manifest>
    <item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine>
    <itemref idref="ch1"/>
  </spine>
</package>`;

  it('does not duplicate text wrapped in deeply nested blockquotes (Calibre/Kindle style)', async () => {
    const buffer = await buildEpubBuffer({
      opfContent: standardOpf,
      extraFiles: {
        'OEBPS/ch1.xhtml': `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
  <head><title>Casa de céu e sopro</title></head>
  <body>
    <blockquote><blockquote><blockquote><blockquote><blockquote><blockquote><blockquote>
      <p>Malakim (anjos), fe&eacute;ricos, elementais, duendes* e aqueles aben&ccedil;oados por Solas, assim como alguns favorecidos por Luna</p>
    </blockquote></blockquote></blockquote></blockquote></blockquote></blockquote></blockquote>
  </body>
</html>`,
      },
    });

    const parsed = await parser.parse({
      buffer,
      fileName: 'casa-de-ceu-e-sopro.epub',
      format: 'epub',
    });

    expect(parsed.chapters).toHaveLength(1);
    expect(parsed.chapters[0].segments).toHaveLength(1);
    expect(parsed.chapters[0].segments[0].text).toBe(
      'Malakim (anjos), feéricos, elementais, duendes* e aqueles abençoados por Solas, assim como alguns favorecidos por Luna'
    );
  });

  it('extracts each paragraph once inside blockquotes, nested lists, and self-closing XHTML spacers', async () => {
    const buffer = await buildEpubBuffer({
      opfContent: standardOpf,
      extraFiles: {
        'OEBPS/ch1.xhtml': `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
  <head><title>Casa de céu e sopro</title></head>
  <body>
    <h1>As Quatro Casas<br/>de Midgard</h1>
    <blockquote class="spacer"/>
    <blockquote class="spacer"/>
    <blockquote>
      <p>Primeiro par&aacute;grafo da cita&ccedil;&atilde;o &mdash; com travess&atilde;o.</p>
      <p>Segundo par&aacute;grafo da cita&ccedil;&atilde;o.</p>
    </blockquote>
    <ul>
      <li><p>Item principal da lista.</p></li>
      <li>
        Outro item
        <ul>
          <li>Subitem aninhado.</li>
        </ul>
      </li>
    </ul>
    <p><span class="dropcap">E</span>ra uma vez<br/>numa terra distante.</p>
    <div style="display: none">Texto oculto que n&atilde;o deve aparecer.</div>
    <span epub:type="pagebreak">42</span>
  </body>
</html>`,
      },
    });

    const parsed = await parser.parse({
      buffer,
      fileName: 'casa-de-ceu-e-sopro.epub',
      format: 'epub',
    });

    expect(parsed.chapters).toHaveLength(1);
    expect(parsed.chapters[0].title).toBe('As Quatro Casas de Midgard');
    expect(parsed.chapters[0].segments.map((s) => s.text)).toEqual([
      'As Quatro Casas de Midgard',
      'Primeiro parágrafo da citação — com travessão.',
      'Segundo parágrafo da citação.',
      'Item principal da lista.',
      'Outro item',
      'Subitem aninhado.',
      'Era uma vez numa terra distante.',
    ]);
  });

  it('preserves div-based paragraphs alongside headings', async () => {
    const buffer = await buildEpubBuffer({
      opfContent: standardOpf,
      extraFiles: {
        'OEBPS/ch1.xhtml': `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
  <head><title>Livro</title></head>
  <body>
    <h2>Capítulo 1</h2>
    <div class="calibre1">Primeiro parágrafo em div.</div>
    <div class="calibre1">Segundo parágrafo em div.</div>
  </body>
</html>`,
      },
    });

    const parsed = await parser.parse({
      buffer,
      fileName: 'livro.epub',
      format: 'epub',
    });

    expect(parsed.chapters).toHaveLength(1);
    expect(parsed.chapters[0].title).toBe('Capítulo 1');
    expect(parsed.chapters[0].segments.map((s) => s.text)).toEqual([
      'Capítulo 1',
      'Primeiro parágrafo em div.',
      'Segundo parágrafo em div.',
    ]);
  });
});

describe('validateBookForPersistence coverImage validation', () => {
  const baseBook = {
    ownerId: 'user-123',
    title: 'Livro Teste',
    author: 'Autor Teste',
    sourceFormat: 'epub' as const,
    language: 'pt-BR',
    chapterCount: 1,
    totalSegments: 5,
    totalWords: 100,
    coverHue: 120,
    currentChapterIndex: 0,
    currentSegmentIndex: 0,
    playbackRate: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  it('preserves a valid raster coverImage data URL', () => {
    const coverImage = `data:image/png;base64,${TINY_PNG.toString('base64')}`;
    const validated = validateBookForPersistence({ ...baseBook, coverImage });
    expect(validated.coverImage).toBe(coverImage);
  });

  it('strips invalid or oversized coverImage values', () => {
    const svgCover = validateBookForPersistence({
      ...baseBook,
      coverImage: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
    });
    expect(svgCover.coverImage).toBeUndefined();

    const oversized = validateBookForPersistence({
      ...baseBook,
      coverImage: `data:image/jpeg;base64,${'A'.repeat(LIMITS.MAX_COVER_DATA_URL + 10)}`,
    });
    expect(oversized.coverImage).toBeUndefined();
  });
});
