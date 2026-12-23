import { readImageFile } from '../import/images';
import type { LessonPhoto } from './layout';

/** Width the reader handles best for a full printed page (px) */
const READ_MIN = 1400;
const READ_MAX = 2600;

/** How much to scale an image of this width for reading */
export function readScale(width: number): number {
  if (width < READ_MIN) return Math.min(2.5, READ_MIN / width);
  if (width > READ_MAX) return READ_MAX / width;
  return 1;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image could not be decoded'));
    img.src = src;
  });
}

/**
 * A photo for the lesson: the picture to put on the board (phone photos scaled down) and a
 * grey copy at a size the reader likes.
 */
export async function preparePhoto(
  file: File,
): Promise<{ photo: LessonPhoto; forReading: HTMLCanvasElement }> {
  const photo = await readImageFile(file);
  const img = await loadImage(photo.dataUrl);
  const scale = readScale(photo.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(photo.width * scale);
  canvas.height = Math.round(photo.height * scale);
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.filter = 'grayscale(1) contrast(1.2)';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  }
  return { photo, forReading: canvas };
}
