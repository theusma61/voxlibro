import { describe, expect, it } from 'vitest';
import {
  cleanExtractedText,
  segmentParagraphs,
  stripRepeatedPdfHeadersFooters,
} from '../src/server/application/services/text-cleaner.js';

describe('text-cleaner', () => {
  it('de-hyphenates PDF line breaks and strips bare page numbers', () => {
    const raw = [
      'A narração de um livro pode ser extraor-',
      'dinária quando respeita as pausas.',
      '42',
      '',
      '— Você ouviu aquilo? — perguntou ela.',
    ].join('\n');

    const cleaned = cleanExtractedText(raw);
    expect(cleaned).toContain('extraordinária quando respeita as pausas.');
    expect(cleaned).not.toContain('\n42\n');
    expect(cleaned).toContain('— Você ouviu aquilo? — perguntou ela.');
  });

  it('strips repeated headers and footers across PDF pages', () => {
    const pages = [
      'Dom Casmurro\nTexto da página um.\nEditora Clássica 1',
      'Dom Casmurro\nTexto da página dois.\nEditora Clássica 2',
      'Dom Casmurro\nTexto da página três.\nEditora Clássica 3',
      'Dom Casmurro\nTexto da página quatro.\nEditora Clássica 4',
    ];
    const stripped = stripRepeatedPdfHeadersFooters(pages);
    expect(stripped[0]).not.toContain('Dom Casmurro');
    expect(stripped[2]).not.toContain('Editora Clássica');
    expect(stripped[1]).toContain('Texto da página dois.');
  });

  it('splits long paragraphs on sentence boundaries and detects dialogues', () => {
    const longParagraph = Array.from({ length: 18 }, (_, i) => `Esta é a frase número ${i + 1} de teste literário.`).join(' ');
    const segments = segmentParagraphs([longParagraph, '— Olá, amigo!'], 0);

    expect(segments.length).toBeGreaterThan(2);
    expect(segments[0].speaker).toBe('narrator');
    expect(segments[segments.length - 1].speaker).toBe('dialogue');
  });
});
