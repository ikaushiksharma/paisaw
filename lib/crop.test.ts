import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Crop, cropSquare, fitCrop, MAX_ZOOM, MIDDLE, moveCrop } from './crop.ts';

const wide = { width: 600, height: 400 };
const square = (crop: Crop) => {
  const { left, top, side } = cropSquare(wide, crop);
  return [left, top, side].map(Math.round);
};

test('a photo starts with the largest square in its middle', () => {
  assert.deepEqual(square(MIDDLE), [100, 0, 400]);
  assert.deepEqual(cropSquare({ width: 300, height: 900 }, MIDDLE), { left: 0, top: 300, side: 300 });
});

test('dragging stops at the edges of the photo', () => {
  const left = moveCrop(wide, MIDDLE, 5, 5);
  assert.deepEqual(square(left), [0, 0, 400]);
  const bit = moveCrop(wide, { ...MIDDLE, zoom: 2 }, -0.5, 0);
  assert.deepEqual(square(bit), [300, 100, 200]);
});

test('zooming out at an edge brings the square back inside', () => {
  const corner = moveCrop(wide, { ...MIDDLE, zoom: MAX_ZOOM }, -9, -9);
  assert.deepEqual(square(corner), [500, 300, 100]);
  assert.deepEqual(square(fitCrop(wide, { ...corner, zoom: 1 })), [200, 0, 400]);
  assert.equal(fitCrop(wide, { ...MIDDLE, zoom: 99 }).zoom, MAX_ZOOM);
});
