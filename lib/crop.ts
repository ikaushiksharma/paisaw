/** Which square of a photo is used: its middle, as a part of the width and height, and how far in it is. */
export type Crop = { x: number; y: number; zoom: number };

export const MAX_ZOOM = 4;

/** What a photo starts with: the largest square in the middle. */
export const MIDDLE: Crop = { x: 0.5, y: 0.5, zoom: 1 };

type Size = { width: number; height: number };

const between = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

/** The square in the photo's own pixels. */
export function cropSquare({ width, height }: Size, { x, y, zoom }: Crop) {
  const side = Math.min(width, height) / zoom;
  return { left: x * width - side / 2, top: y * height - side / 2, side };
}

/** The nearest crop that has no empty edges. */
export function fitCrop(size: Size, crop: Crop): Crop {
  const zoom = between(crop.zoom, 1, MAX_ZOOM);
  const half = Math.min(size.width, size.height) / zoom / 2;
  const edge = { x: half / size.width, y: half / size.height };
  return { x: between(crop.x, edge.x, 1 - edge.x), y: between(crop.y, edge.y, 1 - edge.y), zoom };
}

/** Moves the photo under the square. 1 is as far as the square is wide. */
export function moveCrop(size: Size, crop: Crop, right: number, down: number): Crop {
  const { side } = cropSquare(size, crop);
  const x = crop.x - (right * side) / size.width;
  return fitCrop(size, { ...crop, x, y: crop.y - (down * side) / size.height });
}
