import type { DirectedSegmentCue, NarrationSegment } from '../../../shared/domain/book.js';

export interface DirectNarrationRequest {
  segments: NarrationSegment[];
  language: string;
  bookTitle: string;
  globalStyle: string;
  model: string;
}

export interface ILlmDirectorPort {
  readonly providerName: string;
  directSegments(request: DirectNarrationRequest): Promise<DirectedSegmentCue[]>;
  testConnection(model: string): Promise<{ ok: boolean; detail: string }>;
}
