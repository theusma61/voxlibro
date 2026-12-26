import { useEffect, useState } from 'react';
import type { BookRecord } from '../../shared/domain/book';
import { cn } from '@/lib/utils';

type CoverStyle = 'band' | 'classic' | 'modern' | 'doc';

const EDITORIAL_PALETTES: readonly [string, string][] = [
  ['#1f3a34', '#efe6d2'],
  ['#7a2e22', '#f3e3cf'],
  ['#c4632d', '#fff4e6'],
  ['#d8cdb4', '#2b2620'],
  ['#26324a', '#e9e2d3'],
  ['#e3ad48', '#2a1d0b'],
  ['#3d4a2c', '#ece6d0'],
  ['#4b3a5a', '#efe7f0'],
];

const EDITORIAL_STYLES: readonly Exclude<CoverStyle, 'doc'>[] = ['band', 'classic', 'modern'];

function resolveCoverAppearance(book: BookRecord): {
  bg: string;
  fg: string;
  style: CoverStyle;
} {
  const isGenericAuthor =
    !book.author ||
    book.author.trim() === '—' ||
    /desconhecid|importad/i.test(book.author);

  if (book.sourceFormat !== 'epub' && isGenericAuthor) {
    return { bg: '#ebe8e2', fg: '#2a2a2a', style: 'doc' };
  }

  let hash = Math.abs(Math.round(book.coverHue));
  for (let i = 0; i < book.title.length; i += 1) {
    hash = (hash * 31 + book.title.charCodeAt(i)) % 997;
  }

  const [bg, fg] = EDITORIAL_PALETTES[hash % EDITORIAL_PALETTES.length];
  const style = EDITORIAL_STYLES[Math.floor(hash / 3) % EDITORIAL_STYLES.length];
  return { bg, fg, style };
}

interface BookCoverProps {
  book: BookRecord;
  thumb?: boolean;
  className?: string;
}

export function BookCover({ book, thumb = false, className }: BookCoverProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [book.coverImage]);

  const { bg, fg, style } = resolveCoverAppearance(book);
  const hasCoverImage = Boolean(book.coverImage && !imgFailed);

  if (hasCoverImage) {
    return (
      <div
        className={cn('book-cover', 'cv-image', thumb && 'cv-thumb', className)}
        style={
          {
            '--cover-bg': bg,
            '--cover-fg': fg,
          } as React.CSSProperties
        }
        aria-hidden="true"
      >
        <img
          src={book.coverImage}
          alt=""
          className="book-cover-img"
          loading="lazy"
          decoding="async"
          onError={() => setImgFailed(true)}
        />
      </div>
    );
  }

  const titleLen = book.title.length;
  const sizeClass = titleLen > 70 ? 'cv-long cv-vlong' : titleLen > 30 ? 'cv-long' : '';

  return (
    <div
      className={cn(
        'book-cover',
        `cv-${style}`,
        sizeClass,
        thumb && 'cv-thumb',
        className
      )}
      style={
        {
          '--cover-bg': bg,
          '--cover-fg': fg,
        } as React.CSSProperties
      }
      aria-hidden="true"
    >
      {!thumb && style === 'doc' && (
        <>
          <span className="book-cover-tag">{book.sourceFormat}</span>
          <span className="book-cover-title">{book.title}</span>
        </>
      )}

      {!thumb && style === 'classic' && (
        <>
          <span className="book-cover-frame" />
          <span className="book-cover-title">{book.title}</span>
          <span className="book-cover-orn">❦</span>
          <span className="book-cover-author">{book.author}</span>
        </>
      )}

      {!thumb && style === 'modern' && (
        <>
          <span className="book-cover-author">{book.author}</span>
          <span className="book-cover-title">{book.title}</span>
        </>
      )}

      {!thumb && style === 'band' && (
        <>
          <span className="book-cover-author">{book.author}</span>
          <span className="book-cover-title">{book.title}</span>
          <span className="book-cover-stripe" />
        </>
      )}
    </div>
  );
}
