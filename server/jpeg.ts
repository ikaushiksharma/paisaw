import { z } from 'zod';

/** A JPEG as the browser sends it, no longer than one of this many bytes can be. */
export const jpegSchema = (bytes: number) => z.base64().max(Math.ceil(bytes / 3) * 4);

type Limits = { bytes: number; pixels: number; fits: (width: number, height: number) => boolean };

/**
 * The JPEG in `base64`, or null if it isn't one that can be used. Reads every pixel, because a file can
 * start like a JPEG and be cut short or be something else.
 */
export async function readJpeg(base64: string | undefined, limits: Limits): Promise<Buffer | null> {
  const data = Buffer.from(base64 ?? '', 'base64');
  if (data.length === 0 || data.length > limits.bytes) return null;
  const { default: sharp } = await import('sharp');
  try {
    const image = sharp(data, { failOn: 'warning', limitInputPixels: limits.pixels });
    const { format, width, height } = await image.metadata();
    if (format !== 'jpeg' || !limits.fits(width, height)) return null;
    await image.raw().toBuffer();
    return data;
  } catch {
    return null;
  }
}
