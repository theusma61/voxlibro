export type SourceFormat = 'epub' | 'pdf' | 'txt' | 'md';

export type SpeakerRole = 'narrator' | 'dialogue';

export interface NarrationSegment {
  id: string;
  text: string;
  speaker: SpeakerRole;
  speakerName?: string;
  styleHint?: string;
  pauseAfterMs?: number;
}

export interface BookRecord {
  id: string;
  ownerId: string;
  title: string;
  author: string;
  sourceFormat: SourceFormat;
  language: string;
  chapterCount: number;
  totalSegments: number;
  totalWords: number;
  coverHue: number;
  coverImage?: string;
  currentChapterIndex: number;
  currentSegmentIndex: number;
  playbackRate: number;
  createdAt: string;
  updatedAt: string;
}

export interface ChapterRecord {
  id: string;
  ownerId: string;
  bookId: string;
  index: number;
  title: string;
  segments: NarrationSegment[];
  directed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ParsedChapterDraft {
  index: number;
  title: string;
  segments: NarrationSegment[];
}

export interface ParsedBookDraft {
  title: string;
  author: string;
  sourceFormat: SourceFormat;
  language: string;
  chapters: ParsedChapterDraft[];
  totalSegments: number;
  totalWords: number;
  coverHue: number;
  coverImage?: string;
}

export interface DirectedSegmentCue {
  id: string;
  speaker: SpeakerRole;
  speakerName?: string;
  styleHint: string;
  pauseAfterMs: number;
}
