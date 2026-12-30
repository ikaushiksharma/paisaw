'use client';

import { ImagePlus, X } from 'lucide-react';
import { type ChangeEvent, useRef, useState } from 'react';
import { attachPhoto, detachPhoto, explainPhoto } from '@/client/photo';
import { useStore } from '@/client/store';
import { photoUrl } from '@/lib/photo';
import type { Expense } from '@/lib/types';
import { Photo } from './Photo';
import { Button, IconButton, Problem } from './ui';

/** The photo of the bill, for when someone questions an amount. Attaching one is always a choice. */
export function BillPhoto({ expense, userId }: { expense: Expense; userId: string }) {
  const { pending, signedIn } = useStore();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Asked first, because it goes for everyone and there is no way back. */
  const [removing, setRemoving] = useState(false);
  // It goes to the server by itself, which has to know the expense first.
  const waiting = pending.some(
    ({ op, error: refused }) => !refused && 'expenseId' in op && op.expenseId === expense.id,
  );

  const run = async (work: Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work;
    } catch (problem) {
      setError(explainPhoto(problem));
    } finally {
      setBusy(false);
    }
  };
  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const photo = event.target.files?.[0];
    event.target.value = '';
    if (photo) void run(attachPhoto(userId, expense.id, photo));
  };

  if (expense.photoId) {
    const url = photoUrl(expense.photoId);
    return (
      <section aria-label="Photo of the bill">
        <div className="relative">
          <a href={url} target="_blank" rel="noreferrer" aria-label="Open the photo of the bill">
            <Photo
              src={url}
              className="max-h-72 w-full rounded-2xl bg-sunken object-contain"
              fallback={
                <span className="block rounded-2xl bg-sunken px-4 py-6 text-center text-sm text-quiet">
                  The photo of the bill needs internet to show.
                </span>
              }
            />
          </a>
          <IconButton
            label="Remove the photo of the bill"
            disabled={busy || !signedIn}
            onClick={() => setRemoving(true)}
            className="absolute top-2 right-2 size-9! bg-raised text-ink shadow-sm"
          >
            <X className="size-4" />
          </IconButton>
        </div>
        {removing && (
          <div className="mt-2 flex items-center gap-2">
            <p className="min-w-0 flex-1 text-sm">Remove it for everyone?</p>
            <Button size="small" disabled={busy} onClick={() => setRemoving(false)}>
              Keep
            </Button>
            <Button
              size="small"
              look="danger"
              disabled={busy}
              onClick={() => void run(detachPhoto(userId, expense.id)).then(() => setRemoving(false))}
            >
              Remove
            </Button>
          </div>
        )}
        {error && <Problem>{error}</Problem>}
      </section>
    );
  }
  if (!signedIn || waiting) return null;
  return (
    <div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        aria-label="Photo of the bill to attach"
        tabIndex={-1}
        className="sr-only"
        disabled={busy}
        onChange={choose}
      />
      <Button size="small" disabled={busy} onClick={() => input.current?.click()}>
        <ImagePlus className="size-4" aria-hidden /> {busy ? 'Saving…' : 'Attach a photo of the bill'}
      </Button>
      {error && <Problem>{error}</Problem>}
    </div>
  );
}
