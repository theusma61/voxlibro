import { describe, expect, it } from 'vitest';
import type { BookRecord } from '../src/shared/domain/book.js';
import {
  INITIAL_LIBRARY_SYNC_STATE,
  isLibraryLoading,
  resolveVisibleUserBooks,
  type LibrarySyncState,
} from '../src/client/services/library-cache.js';

function makeBook(id: string, ownerId: string): BookRecord {
  return {
    id,
    ownerId,
    title: `Livro ${id}`,
    author: 'Autor',
    sourceFormat: 'epub',
    language: 'pt-BR',
    chapterCount: 10,
    totalSegments: 100,
    totalWords: 12000,
    coverHue: 220,
    currentChapterIndex: 1,
    currentSegmentIndex: 5,
    playbackRate: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
  };
}

describe('library loading state', () => {
  it('stays loading while Firebase Auth is still resolving', () => {
    expect(
      isLibraryLoading({
        authLoading: true,
        userId: null,
        syncState: INITIAL_LIBRARY_SYNC_STATE,
      })
    ).toBe(true);
  });

  it('stops loading immediately for a confirmed signed-out guest', () => {
    expect(
      isLibraryLoading({
        authLoading: false,
        userId: null,
        syncState: INITIAL_LIBRARY_SYNC_STATE,
      })
    ).toBe(false);
  });

  it('stays loading with zero gap frame once auth resolves to a user before books arrive', () => {
    expect(
      isLibraryLoading({
        authLoading: false,
        userId: 'user-1',
        syncState: INITIAL_LIBRARY_SYNC_STATE,
      })
    ).toBe(true);
  });

  it('stops loading once cached or live books load for the active user', () => {
    const loadedState: LibrarySyncState = {
      ownerId: 'user-1',
      items: [makeBook('b1', 'user-1')],
      loaded: true,
    };

    expect(
      isLibraryLoading({
        authLoading: false,
        userId: 'user-1',
        syncState: loadedState,
      })
    ).toBe(false);
    expect(resolveVisibleUserBooks('user-1', loadedState)).toHaveLength(1);
  });

  it('returns to loading and hides stale books when switching accounts', () => {
    const previousUserState: LibrarySyncState = {
      ownerId: 'user-1',
      items: [makeBook('b1', 'user-1')],
      loaded: true,
    };

    expect(
      isLibraryLoading({
        authLoading: false,
        userId: 'user-2',
        syncState: previousUserState,
      })
    ).toBe(true);
    expect(resolveVisibleUserBooks('user-2', previousUserState)).toEqual([]);
  });

  it('hides cached books when signed out', () => {
    const previousUserState: LibrarySyncState = {
      ownerId: 'user-1',
      items: [makeBook('b1', 'user-1')],
      loaded: true,
    };

    expect(resolveVisibleUserBooks(null, previousUserState)).toEqual([]);
  });
});
