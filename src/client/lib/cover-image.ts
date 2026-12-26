import { isValidCoverDataUrl, LIMITS } from '../../shared/validation/schemas';

const TARGET_MAX_WIDTH = 512;
const TARGET_MAX_HEIGHT = 768;
const MAX_PERSISTED_CHARS = LIMITS.MAX_COVER_DATA_URL;
const KEEP_ORIGINAL_THRESHOLD_CHARS = 75_000;

export function getCoverMimeType(dataUrl: string): string {
  const match = /^data:(image\/(?:jpeg|png|webp|gif));base64,/i.exec(dataUrl);
  return match ? match[1].toLowerCase() : 'image/jpeg';
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode cover image'));
    img.src = src;
  });
}

function renderResizedJpeg(
  img: HTMLImageElement,
  maxWidth: number,
  maxHeight: number,
  quality: number
): string | null {
  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;
  if (!naturalW || !naturalH) return null;

  const scale = Math.min(1, maxWidth / naturalW, maxHeight / naturalH);
  const width = Math.max(1, Math.round(naturalW * scale));
  const height = Math.max(1, Math.round(naturalH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  return canvas.toDataURL('image/jpeg', quality);
}

/**
 * Resizes and compresses an extracted EPUB cover data URL so it stays compact
 * for Firestore persistence and responsive on mobile lock-screen Media Session.
 */
export async function optimizeCoverDataUrl(rawDataUrl?: string): Promise<string | undefined> {
  if (!rawDataUrl || !/^data:image\/(jpeg|png|webp|gif);base64,/i.test(rawDataUrl)) {
    return undefined;
  }

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return isValidCoverDataUrl(rawDataUrl) ? rawDataUrl : undefined;
  }

  try {
    const img = await loadImage(rawDataUrl);
    const naturalW = img.naturalWidth || img.width;
    const naturalH = img.naturalHeight || img.height;

    // Keep already-compact covers as-is to preserve original quality/format
    if (
      rawDataUrl.length <= KEEP_ORIGINAL_THRESHOLD_CHARS &&
      naturalW <= TARGET_MAX_WIDTH &&
      naturalH <= TARGET_MAX_HEIGHT
    ) {
      return rawDataUrl;
    }

    const attempts: ReadonlyArray<{ maxW: number; maxH: number; quality: number }> = [
      { maxW: TARGET_MAX_WIDTH, maxH: TARGET_MAX_HEIGHT, quality: 0.82 },
      { maxW: 420, maxH: 630, quality: 0.74 },
      { maxW: 320, maxH: 480, quality: 0.65 },
    ];

    for (const attempt of attempts) {
      const candidate = renderResizedJpeg(img, attempt.maxW, attempt.maxH, attempt.quality);
      if (candidate && candidate.length <= MAX_PERSISTED_CHARS) {
        return candidate;
      }
    }
  } catch {
    // Fall back below if image decoding fails
  }

  return isValidCoverDataUrl(rawDataUrl) ? rawDataUrl : undefined;
}
