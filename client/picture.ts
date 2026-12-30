import { PICTURE_SIZE as SIZE } from '@/lib/picture';
import { callApi } from './api';
import { openPhoto, toJpeg, whiteCanvas } from './photo';
import { sync } from './store';

/** The middle of the photo as a small square JPEG. */
async function cropPicture(photo: File): Promise<string> {
  const image = await openPhoto(photo);
  const side = Math.min(image.width, image.height);
  const { canvas, context } = whiteCanvas(SIZE, SIZE);
  context.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
  image.close();
  return toJpeg(canvas, 0.85);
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
export const savePicture = (userId: string, photo: File): Promise<void> =>
  inOrder(async () => {
    const jpeg = await cropPicture(photo);
    await callApi('/api/picture', { userId, jpeg }, 'PUT');
    await sync();
  });

/** Goes back to the picture from Google. */
export const removePicture = (userId: string): Promise<void> =>
  inOrder(async () => {
    await callApi('/api/picture', { userId }, 'DELETE');
    await sync();
  });
