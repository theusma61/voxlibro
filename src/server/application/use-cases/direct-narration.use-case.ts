import type { DirectedSegmentCue, NarrationSegment } from '../../../shared/domain/book.js';
import { ValidationError } from '../../../shared/domain/errors.js';
import type { ILlmDirectorPort } from '../../domain/ports/llm-director.port.js';
import type { MultiUserConcurrencyLimiter } from '../services/concurrency-limiter.js';

export interface DirectNarrationUseCaseInput {
  userKey: string;
  director: ILlmDirectorPort;
  segments: NarrationSegment[];
  language: string;
  bookTitle: string;
  globalStyle: string;
  model: string;
}

export class DirectNarrationUseCase {
  constructor(private readonly limiter: MultiUserConcurrencyLimiter) {}

  public async execute(input: DirectNarrationUseCaseInput): Promise<DirectedSegmentCue[]> {
    if (!Array.isArray(input.segments) || input.segments.length === 0) {
      throw new ValidationError('Envie ao menos um trecho para direção de narração.');
    }

    // Limit batch size per call so LLM responses stay fast, reliable, and within token budgets
    const boundedSegments = input.segments.slice(0, 24);

    return this.limiter.run(input.userKey, () =>
      input.director.directSegments({
        segments: boundedSegments,
        language: input.language || 'pt-BR',
        bookTitle: input.bookTitle || 'Livro',
        globalStyle: input.globalStyle || 'Narração literária natural',
        model: input.model,
      })
    );
  }
}
