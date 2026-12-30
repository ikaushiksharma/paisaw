import { readPicture } from '@/server/pictures';
import { respondJpeg } from '@/server/respond';

/** A picture someone chose, for them and the people in their groups. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return respondJpeg((db, user) => readPicture(db, user.id, id));
}
