import { type Crop, cropSquare } from '@/lib/crop';
import { PICTURE_SIZE as SIZE } from '@/lib/picture';
import { callApi } from './api';
import { toJpeg } from './photo';
import { sync } from './store';

/** Fills a square canvas with the part of the photo that was chosen. */
export function drawCrop(canvas: HTMLCanvasElement, photo: ImageBitmap, crop: Crop): void {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser can’t read photos.');
  const { left, top, side } = cropSquare(photo, crop);
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(photo, left, top, side, side, 0, 0, canvas.width, canvas.height);
}

let last: Promise<unknown> = Promise.resolve();

/** One at a time, even if the form was closed and opened again, so that the newest choice is what stays. */
function inOrder(task: () => Promise<void>): Promise<void> {
  const run = last.then(task);
  last = run.catch(() => {});
  return run;
}

/**
 * Unlike changes to a group, this needs internet. The sync brings the new picture into every group. The
 * server refuses it if `userId`, the person on the screen, is no longer the one signed in.
 */
export function savePicture(userId: string, photo: ImageBitmap, crop: Crop): Promise<void> {
  // Drawn now, because the form lets go of the photo when it closes.
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  drawCrop(canvas, photo, crop);
  const jpeg = toJpeg(canvas, 0.85);
  return inOrder(async () => {
    await callApi('/api/picture', { userId, jpeg }, 'PUT');
    await sync();
  });
}

/** Goes back to the picture from Google. */
export const removePicture = (userId: string): Promise<void> =>
  inOrder(async () => {
    await callApi('/api/picture', { userId }, 'DELETE');
    await sync();
  });
