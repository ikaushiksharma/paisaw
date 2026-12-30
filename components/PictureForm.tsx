'use client';

import { type ChangeEvent, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { explain } from '@/client/api';
import { closeSheet, isSheetOpen } from '@/client/navigate';
import { UnreadablePhoto } from '@/client/photo';
import { removePicture, savePicture } from '@/client/picture';
import { isOwnPicture } from '@/lib/picture';
import type { User } from '@/lib/types';
import { Avatar } from './icons';
import { Button, FormActions } from './ui';

/** Your own picture, in place of the one from Google. */
export function PictureForm({ user }: { user: User }) {
  const input = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const busy = useRef(false);
  const mounted = useRef(false);
  /** It may have been closed by the time a picture is saved, and an expense started in its place. */
  const isOpen = () => mounted.current && isSheetOpen('picture');

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = async (save: () => Promise<void>, done: string) => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setError(null);
    try {
      await save();
      if (isOpen()) closeSheet();
      toast.success(done);
    } catch (problem) {
      if (problem instanceof UnreadablePhoto) console.error(problem);
      const message =
        problem instanceof UnreadablePhoto
          ? 'That photo couldn’t be read. Try another one.'
          : explain(problem);
      if (isOpen()) setError(message);
      else toast.error(`Your picture wasn’t changed. ${message}`);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const photo = event.target.files?.[0];
    event.target.value = '';
    if (photo) void run(() => savePicture(user.id, photo), 'Picture saved');
  };

  return (
    <div className="space-y-5">
      <div className="flex justify-center">
        <Avatar member={user} className="size-28 text-4xl" />
      </div>
      <p className="text-center text-sm text-quiet">
        Friends in your groups see it. The middle of the photo is used.
      </p>
      <input
        ref={input}
        type="file"
        accept="image/*"
        aria-label="Photo of you"
        tabIndex={-1}
        className="sr-only"
        disabled={saving}
        onChange={choose}
      />
      <FormActions error={error}>
        {isOwnPicture(user.imageUrl) && (
          <Button
            look="danger"
            size="large"
            disabled={saving}
            onClick={() => void run(() => removePicture(user.id), 'Picture removed')}
          >
            Remove
          </Button>
        )}
        <Button
          look="primary"
          size="large"
          data-focus
          disabled={saving}
          onClick={() => input.current?.click()}
          className="flex-1"
        >
          {saving ? 'Saving…' : 'Choose a photo'}
        </Button>
      </FormActions>
    </div>
  );
}
