import { PHOTO_BYTES, PHOTO_SIDE } from '@/lib/photo';
import { callApi, explain } from './api';
import { sync } from './store';

class UnreadablePhoto extends Error {}

/** What to tell someone when a photo wasn't saved. */
export const explainPhoto = (problem: unknown): string =>
  problem instanceof UnreadablePhoto ? 'That photo couldn’t be read. Try another one.' : explain(problem);

/** Opens a photo the right way up. */
export const openPhoto = (photo: File): Promise<ImageBitmap> =>
  createImageBitmap(photo, { imageOrientation: 'from-image' }).catch((cause: unknown) => {
    throw new UnreadablePhoto('This photo could not be read.', { cause });
  });

/** As base64, the way it is sent. */
export const toJpeg = (canvas: HTMLCanvasElement, quality: number): string =>
  canvas.toDataURL('image/jpeg', quality).replace(/^.*,/, '');

/** Smaller, and without where it was taken, which drawing it again leaves out. */
async function shrink(photo: File): Promise<string> {
  const image = await openPhoto(photo);
  const scale = Math.min(1, PHOTO_SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser can’t read photos.');
  // JPEG has no transparency, and would show it as black.
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = 'high';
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
