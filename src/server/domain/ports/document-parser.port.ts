import type { ParsedBookDraft, SourceFormat } from '../../../shared/domain/book.js';

export interface DocumentParseInput {
  buffer: Buffer;
  fileName: string;
  format: SourceFormat;
  languageHint?: string;
}

export interface IDocumentParserPort {
  supports(format: SourceFormat): boolean;
  parse(input: DocumentParseInput): Promise<ParsedBookDraft>;
}
