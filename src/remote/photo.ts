import type { Photo } from './RemoteChannel';

export const PHOTO_MAX_SIZE = 1600;

/**
 * Phone photos are 4–12 MB; shrink them to at most 1600 px (JPEG) before sending, so they arrive
 * quickly over school Wi-Fi. Falls back to the original file where the browser can't decode it.
 */
export async function preparePhoto(file: File, maxSize = PHOTO_MAX_SIZE): Promise<Photo> {
  const id = `ph${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const original = async (): Promise<Photo> => ({
    id,
    name: file.name || 'photo.jpg',
    type: file.type || 'image/jpeg',
    bytes: new Uint8Array(await file.arrayBuffer()),
  });
  if (typeof createImageBitmap !== 'function') return original();
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 1_500_000) {
      bitmap.close();
      return original();
    }
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
    if (!blob) return original();
    const name = (file.name || 'photo').replace(/\.[^.]+$/, '') + '.jpg';
    return { id, name, type: 'image/jpeg', bytes: new Uint8Array(await blob.arrayBuffer()) };
  } catch {
    return original();
  }
}
