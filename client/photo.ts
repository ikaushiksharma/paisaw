import { PHOTO_BYTES, PHOTO_SIDE } from '@/lib/photo';
import { callApi } from './api';
import { sync } from './store';

export class UnreadablePhoto extends Error {}

/** Opens a photo the right way up. */
export const openPhoto = (photo: File): Promise<ImageBitmap> =>
  createImageBitmap(photo, { imageOrientation: 'from-image' }).catch((cause: unknown) => {
    throw new UnreadablePhoto('This photo could not be read.', { cause });
  });

/** A canvas to draw a photo on. JPEG has no transparency and would show it as black, so it starts white. */
export function whiteCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser can’t read photos.');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, width, height);
  context.imageSmoothingQuality = 'high';
  return { canvas, context };
}

/** As base64, the way it is sent. */
export const toJpeg = (canvas: HTMLCanvasElement, quality: number): string =>
  canvas.toDataURL('image/jpeg', quality).replace(/^.*,/, '');

/** Smaller, and without where it was taken, which drawing it again leaves out. */
async function shrink(photo: File): Promise<string> {
  const image = await openPhoto(photo);
  const scale = Math.min(1, PHOTO_SIDE / Math.max(image.width, image.height));
  const [width, height] = [image.width, image.height].map((side) => Math.max(1, Math.round(side * scale)));
  const { canvas, context } = whiteCanvas(width ?? 1, height ?? 1);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  for (const quality of [0.75, 0.6, 0.45]) {
    const jpeg = toJpeg(canvas, quality);
    if (jpeg.length * 0.75 <= PHOTO_BYTES) return jpeg;
  }
  return toJpeg(canvas, 0.3);
}

/** Like profile pictures, these need internet, and the expense has to be on the server already. */
export async function attachPhoto(userId: string, expenseId: string, photo: File): Promise<void> {
  await callApi('/api/bill', { userId, expenseId, jpeg: await shrink(photo) }, 'PUT');
  await sync();
}

export async function detachPhoto(userId: string, expenseId: string): Promise<void> {
  await callApi('/api/bill', { userId, expenseId }, 'DELETE');
  await sync();
}
