import { removePhoto, savePhoto } from '@/server/photos';
import { respond } from '@/server/respond';

/** Attaches a photo of the bill to an expense. */
export function PUT(request: Request) {
  return respond(async (db, user) => {
    await savePhoto(db, user, await request.json().catch(() => null));
    return {};
  });
}

/** Takes it off again. */
export function DELETE(request: Request) {
  return respond(async (db, user) => {
    await removePhoto(db, user, await request.json().catch(() => null));
    return {};
  });
}
