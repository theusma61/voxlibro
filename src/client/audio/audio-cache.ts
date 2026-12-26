const DB_NAME = 'voxlibro_audio_cache_v1';
const STORE_NAME = 'segments';
const MAX_CACHED_SEGMENTS = 600;

interface CachedAudioEntry {
  cacheKey: string;
  bookId: string;
  blob: Blob;
  updatedAt: number;
}

function openCacheDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'cacheKey' });
        store.createIndex('bookId', 'bookId', { unique: false });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export function buildAudioCacheKey(params: {
  bookId: string;
  segmentId: string;
  provider: string;
  model: string;
  voiceName: string;
  styleHint?: string;
}): string {
  const hintHash = (params.styleHint ?? '').slice(0, 48);
  return `v2|${params.bookId}|${params.segmentId}|${params.provider}|${params.model}|${params.voiceName}|${hintHash}`;
}

export async function getCachedAudioBlob(cacheKey: string): Promise<Blob | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await openCacheDb();
    return await new Promise<Blob | null>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(cacheKey);
      req.onsuccess = () => {
        const entry = req.result as CachedAudioEntry | undefined;
        resolve(entry?.blob ?? null);
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function putCachedAudioBlob(
  cacheKey: string,
  bookId: string,
  blob: Blob
): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openCacheDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const entry: CachedAudioEntry = {
        cacheKey,
        bookId,
        blob,
        updatedAt: Date.now(),
      };
      store.put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    void pruneOldestEntries(db);
  } catch {
    // Cache is best-effort; never interrupt playback on quota errors
  }
}

export async function clearBookAudioCache(bookId: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openCacheDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const index = tx.objectStore(STORE_NAME).index('bookId');
      const cursorReq = index.openCursor(IDBKeyRange.only(bookId));
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore cleanup errors
  }
}

async function pruneOldestEntries(db: IDBDatabase): Promise<void> {
  try {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const countReq = store.count();
    countReq.onsuccess = () => {
      const overflow = countReq.result - MAX_CACHED_SEGMENTS;
      if (overflow <= 0) return;
      let removed = 0;
      const cursorReq = store.index('updatedAt').openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor && removed < overflow) {
          cursor.delete();
          removed += 1;
          cursor.continue();
        }
      };
    };
  } catch {
    // Ignore pruning failures
  }
}
