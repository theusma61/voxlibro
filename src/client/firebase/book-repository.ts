import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { BookRecord, ChapterRecord, NarrationSegment, ParsedBookDraft } from '../../shared/domain/book';
import {
  createDefaultSettings,
  migrateLegacyGeminiModel,
  type UserAiSettings,
} from '../../shared/domain/settings';
import {
  validateBookForPersistence,
  validateChapterForPersistence,
  validateSettingsForPersistence,
} from '../../shared/validation/schemas';
import { db, handleFirestoreError, OperationType } from './firebase';

const BOOKS_COLLECTION = 'books';
const CHAPTERS_COLLECTION = 'chapters';
const SETTINGS_COLLECTION = 'userSettings';

export function subscribeUserBooks(
  userId: string,
  onBooks: (books: BookRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, BOOKS_COLLECTION), where('ownerId', '==', userId));
  return onSnapshot(
    q,
    (snapshot) => {
      const books: BookRecord[] = snapshot.docs
        .map((docSnap) => ({ id: docSnap.id, ...(docSnap.data() as Omit<BookRecord, 'id'>) }))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      onBooks(books);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, BOOKS_COLLECTION);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveParsedBook(
  userId: string,
  draft: ParsedBookDraft
): Promise<BookRecord> {
  const now = new Date().toISOString();
  const bookRef = doc(collection(db, BOOKS_COLLECTION));
  const bookPayload = validateBookForPersistence({
    ownerId: userId,
    title: draft.title,
    author: draft.author,
    sourceFormat: draft.sourceFormat,
    language: draft.language,
    chapterCount: draft.chapters.length,
    totalSegments: draft.totalSegments,
    totalWords: draft.totalWords,
    coverHue: draft.coverHue,
    ...(draft.coverImage ? { coverImage: draft.coverImage } : {}),
    currentChapterIndex: 0,
    currentSegmentIndex: 0,
    playbackRate: 1.0,
    createdAt: now,
    updatedAt: now,
  });

  try {
    await setDoc(bookRef, bookPayload);

    // Commit chapters in chunks of 400 to stay comfortably under Firestore's 500-op batch cap
    for (let start = 0; start < draft.chapters.length; start += 400) {
      const batch = writeBatch(db);
      const slice = draft.chapters.slice(start, start + 400);
      for (const ch of slice) {
        const chapterRef = doc(collection(db, CHAPTERS_COLLECTION));
        const chapterPayload = validateChapterForPersistence({
          ownerId: userId,
          bookId: bookRef.id,
          index: ch.index,
          title: ch.title,
          segments: ch.segments,
          directed: false,
          createdAt: now,
          updatedAt: now,
        });
        batch.set(chapterRef, chapterPayload);
      }
      await batch.commit();
    }

    return { id: bookRef.id, ...bookPayload };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${BOOKS_COLLECTION}/${bookRef.id}`);
  }
}

export async function loadBookChapters(
  userId: string,
  bookId: string
): Promise<ChapterRecord[]> {
  try {
    const q = query(
      collection(db, CHAPTERS_COLLECTION),
      where('ownerId', '==', userId),
      where('bookId', '==', bookId)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((docSnap) => ({ id: docSnap.id, ...(docSnap.data() as Omit<ChapterRecord, 'id'>) }))
      .sort((a, b) => a.index - b.index);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, CHAPTERS_COLLECTION);
  }
}

export async function updateBookProgress(
  bookId: string,
  progress: {
    currentChapterIndex: number;
    currentSegmentIndex: number;
    playbackRate?: number;
  }
): Promise<void> {
  const ref = doc(db, BOOKS_COLLECTION, bookId);
  try {
    await updateDoc(ref, {
      currentChapterIndex: progress.currentChapterIndex,
      currentSegmentIndex: progress.currentSegmentIndex,
      ...(typeof progress.playbackRate === 'number' ? { playbackRate: progress.playbackRate } : {}),
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${BOOKS_COLLECTION}/${bookId}`);
  }
}

export async function updateChapterDirection(
  chapterId: string,
  segments: NarrationSegment[]
): Promise<void> {
  const ref = doc(db, CHAPTERS_COLLECTION, chapterId);
  try {
    await updateDoc(ref, {
      segments,
      directed: true,
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${CHAPTERS_COLLECTION}/${chapterId}`);
  }
}

export async function deleteUserBook(userId: string, bookId: string): Promise<void> {
  try {
    const chapters = await loadBookChapters(userId, bookId);
    for (let start = 0; start < chapters.length; start += 400) {
      const batch = writeBatch(db);
      for (const ch of chapters.slice(start, start + 400)) {
        batch.delete(doc(db, CHAPTERS_COLLECTION, ch.id));
      }
      await batch.commit();
    }
    const finalBatch = writeBatch(db);
    finalBatch.delete(doc(db, BOOKS_COLLECTION, bookId));
    await finalBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${BOOKS_COLLECTION}/${bookId}`);
  }
}

export async function loadUserSettings(userId: string): Promise<UserAiSettings> {
  const ref = doc(db, SETTINGS_COLLECTION, userId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      return createDefaultSettings(userId);
    }
    const merged: UserAiSettings = {
      ...createDefaultSettings(userId),
      ...(snap.data() as Partial<UserAiSettings>),
      ownerId: userId,
    };
    return {
      ...merged,
      ttsModel:
        merged.ttsProvider === 'gemini'
          ? migrateLegacyGeminiModel('tts', merged.ttsModel)
          : merged.ttsModel,
      llmModel:
        merged.llmProvider === 'gemini'
          ? migrateLegacyGeminiModel('llm', merged.llmModel)
          : merged.llmModel,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${SETTINGS_COLLECTION}/${userId}`);
  }
}

export async function saveUserSettings(
  userId: string,
  settings: UserAiSettings
): Promise<UserAiSettings> {
  const validated = validateSettingsForPersistence({ ...settings, ownerId: userId });
  const ref = doc(db, SETTINGS_COLLECTION, userId);
  try {
    await setDoc(ref, validated);
    return validated;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${SETTINGS_COLLECTION}/${userId}`);
  }
}
