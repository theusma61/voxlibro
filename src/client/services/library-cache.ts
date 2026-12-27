import type { BookRecord } from '../../shared/domain/book';

const DB_NAME = 'voxlibro_library_cache_v1';
const STORE_NAME = 'user_libraries';

interface CachedUserLibrary {
  ownerId: string;
  books: BookRecord[];
  updatedAt: number;
}

export interface LibrarySyncState {
  ownerId: string | null;
  items: BookRecord[];
  loaded: boolean;
}

export const INITIAL_LIBRARY_SYNC_STATE: LibrarySyncState = {
  ownerId: null,
  items: [],
  loaded: false,
};

/**
 * Computes whether the library UI is still resolving authentication or the
 * signed-in user's initial book list. Deriving this synchronously from
 * `ownerId !== userId` prevents any single-frame flash of the guest sample
 * book between auth resolution and the Firestore effect starting.
 */
export function isLibraryLoading(params: {
  authLoading: boolean;
  userId: string | null;
  syncState: LibrarySyncState;
}): boolean {
  if (params.authLoading) return true;
  if (!params.userId) return false;
  return !params.syncState.loaded || params.syncState.ownerId !== params.userId;
}

/**
 * Returns only books belonging to the currently authenticated user so stale
 * records from a previous session never leak during account transitions.
 */
export function resolveVisibleUserBooks(
  userId: string | null,
  syncState: LibrarySyncState
): BookRecord[] {
  if (!userId || syncState.ownerId !== userId) return [];
  return syncState.items;
}

function openLibraryCacheDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'ownerId' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function isValidCachedBook(value: unknown, ownerId: string): value is BookRecord {
  if (!value || typeof value !== 'object') return false;
  const record = value as Partial<BookRecord>;
  return (
    typeof record.id === 'string' &&
    record.ownerId === ownerId &&
    typeof record.title === 'string' &&
    typeof record.author === 'string' &&
    typeof record.updatedAt === 'string'
  );
}

export async function loadCachedUserBooks(ownerId: string): Promise<BookRecord[] | null> {
  if (!ownerId || typeof indexedDB === 'undefined') return null;
  try {
    const db = await openLibraryCacheDb();
    return await new Promise<BookRecord[] | null>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(ownerId);
      req.onsuccess = () => {
        const entry = req.result as CachedUserLibrary | undefined;
        if (!entry || !Array.isArray(entry.books)) {
          resolve(null);
          return;
        }
        const validBooks = entry.books.filter((item) => isValidCachedBook(item, ownerId));
        resolve(validBooks);
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function saveCachedUserBooks(ownerId: string, books: BookRecord[]): Promise<void> {
  if (!ownerId || typeof indexedDB === 'undefined') return;
  try {
    const db = await openLibraryCacheDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const entry: CachedUserLibrary = {
        ownerId,
        books,
        updatedAt: Date.now(),
      };
      tx.objectStore(STORE_NAME).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Cache is best-effort; never interrupt library sync on quota or privacy mode errors
  }
}

export async function clearCachedUserBooks(ownerId: string): Promise<void> {
  if (!ownerId || typeof indexedDB === 'undefined') return;
  try {
    const db = await openLibraryCacheDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(ownerId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore cleanup errors
  }
}
