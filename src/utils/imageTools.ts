import { VALIDATION_LIMITS } from '../types';

const DB_NAME = 'metrocom_local_photos';
const STORE_NAME = 'photos';

function openPhotoDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const database = req.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB error'));
  });
}

export async function saveLocalPhoto(prospectId: string, dataUrl: string): Promise<void> {
  try {
    const database = await openPhotoDb();
    await new Promise<void>((resolve, reject) => {
      const tx = database.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(dataUrl, prospectId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    database.close();
  } catch {
    // Non-fatal: remote thumbnail still persists in Firestore
  }
}

export async function getLocalPhoto(prospectId: string): Promise<string | null> {
  try {
    const database = await openPhotoDb();
    const result = await new Promise<string | null>((resolve, reject) => {
      const tx = database.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(prospectId);
      req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
      req.onerror = () => reject(req.error);
    });
    database.close();
    return result;
  } catch {
    return null;
  }
}

export async function deleteLocalPhoto(prospectId: string): Promise<void> {
  try {
    const database = await openPhotoDb();
    await new Promise<void>((resolve, reject) => {
      const tx = database.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(prospectId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    database.close();
  } catch {
    // Ignore cleanup errors
  }
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo cargar la imagen'));
    img.src = src;
  });
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Error leyendo archivo'));
      }
    };
    reader.onerror = () => reject(new Error('Error leyendo archivo'));
    reader.readAsDataURL(blob);
  });
}

function drawResizedJpeg(
  img: HTMLImageElement,
  maxDimension: number,
  quality: number
): string {
  const canvas = document.createElement('canvas');
  let { width, height } = img;
  if (width > height && width > maxDimension) {
    height = Math.round((height * maxDimension) / width);
    width = maxDimension;
  } else if (height >= width && height > maxDimension) {
    width = Math.round((width * maxDimension) / height);
    height = maxDimension;
  }
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas no disponible');
  }
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', quality);
}

export interface PreparedImages {
  extractionBase64: string;
  extractionMimeType: 'image/jpeg';
  previewDataUrl: string;
  syncThumbnailDataUrl: string;
}

export async function processCapturedImage(fileOrBlob: Blob): Promise<PreparedImages> {
  const rawDataUrl = await readBlobAsDataUrl(fileOrBlob);
  const img = await loadImageElement(rawDataUrl);

  // High-clarity image for Gemini OCR extraction (max 1280px, quality 0.84)
  const previewDataUrl = drawResizedJpeg(img, 1280, 0.84);
  const extractionBase64 = previewDataUrl.split(',')[1] || '';

  // Compact thumbnail strictly bounded below Firestore's 120,000 char rule
  let maxThumbDim = 480;
  let thumbQuality = 0.62;
  let syncThumbnailDataUrl = drawResizedJpeg(img, maxThumbDim, thumbQuality);

  while (syncThumbnailDataUrl.length > VALIDATION_LIMITS.photoDataUrlMaxLength - 2000 && maxThumbDim >= 200) {
    maxThumbDim -= 80;
    thumbQuality = Math.max(0.4, thumbQuality - 0.08);
    syncThumbnailDataUrl = drawResizedJpeg(img, maxThumbDim, thumbQuality);
  }

  return {
    extractionBase64,
    extractionMimeType: 'image/jpeg',
    previewDataUrl,
    syncThumbnailDataUrl,
  };
}
