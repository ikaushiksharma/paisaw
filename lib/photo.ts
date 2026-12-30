/** In pixels, along the longer side. Enough to read small print on a long bill. */
export const PHOTO_SIDE = 1600;

/** What the browser aims for and the server insists on. Thousands of these fit in the free database. */
export const PHOTO_BYTES = 400_000;

export const photoUrl = (id: string) => `/api/bill/${id}`;
