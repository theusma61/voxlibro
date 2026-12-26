import type { ParsedBookDraft, SourceFormat } from '../../../shared/domain/book.js';
import { ValidationError } from '../../../shared/domain/errors.js';
import { LIMITS } from '../../../shared/validation/schemas.js';
import type { IDocumentParserPort } from '../../domain/ports/document-parser.port.js';

export class ParseDocumentUseCase {
  constructor(private readonly parsers: readonly IDocumentParserPort[]) {}

  public async execute(input: {
    buffer: Buffer;
    fileName: string;
    languageHint?: string;
  }): Promise<ParsedBookDraft> {
    if (!input.buffer || input.buffer.length === 0) {
      throw new ValidationError('O arquivo enviado está vazio.');
    }
    if (input.buffer.length > LIMITS.MAX_UPLOAD_BYTES) {
      throw new ValidationError('O arquivo excede o limite de 20 MB.');
    }

    const format = this.detectFormat(input.fileName);
    const parser = this.parsers.find((candidate) => candidate.supports(format));
    if (!parser) {
      throw new ValidationError(`Formato ".${format}" ainda não suportado.`);
    }

    const parsed = await parser.parse({
      buffer: input.buffer,
      fileName: input.fileName,
      format,
      languageHint: input.languageHint ?? 'pt-BR',
    });

    if (parsed.chapters.length === 0 || parsed.totalSegments === 0) {
      throw new ValidationError(
        'Não foi possível extrair texto legível deste arquivo. Verifique se o PDF não é apenas imagem escaneada.'
      );
    }

    return parsed;
  }

  private detectFormat(fileName: string): SourceFormat {
    const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
    if (ext === 'epub') return 'epub';
    if (ext === 'pdf') return 'pdf';
    if (ext === 'md' || ext === 'markdown') return 'md';
    if (ext === 'txt') return 'txt';
    throw new ValidationError('Formato não suportado. Envie arquivos EPUB, PDF, TXT ou Markdown (.md).');
  }
}
