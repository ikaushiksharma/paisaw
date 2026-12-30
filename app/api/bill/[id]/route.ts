import { readPhoto } from '@/server/photos';
import { respondJpeg } from '@/server/respond';

/** The photo of a bill, for the people in its group. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return respondJpeg((db, user) => readPhoto(db, user.id, id));
}
