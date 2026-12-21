export interface LoadedImage {
  dataUrl: string;
  mimeType: string;
  width: number;
  height: number;
}

export function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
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
 * Read an image file. Very large photos (e.g. from a phone camera) are scaled down so boards stay
 * small enough to save and sync; SVGs are kept as they are.
 */
export async function readImageFile(file: File, maxSize = 2400): Promise<LoadedImage> {
  const dataUrl = await readAsDataUrl(file);
  const img = await loadImage(dataUrl);
  const width = img.naturalWidth || 800;
  const height = img.naturalHeight || 600;
  const longest = Math.max(width, height);
  if (file.type === 'image/svg+xml' || longest <= maxSize) {
    return { dataUrl, mimeType: file.type || 'image/png', width, height };
  }
  const scale = maxSize / longest;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  const mimeType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
  return {
    dataUrl: canvas.toDataURL(mimeType, 0.88),
    mimeType,
    width: canvas.width,
    height: canvas.height,
  };
}
