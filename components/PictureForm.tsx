'use client';

import { type ChangeEvent, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { explain } from '@/client/api';
import { closeSheet, isSheetOpen } from '@/client/navigate';
import { openPhoto, UnreadablePhoto } from '@/client/photo';
import { removePicture, savePicture } from '@/client/picture';
import { type Crop, MIDDLE } from '@/lib/crop';
import { isOwnPicture } from '@/lib/picture';
import type { User } from '@/lib/types';
import { CropPhoto } from './CropPhoto';
import { Avatar } from './icons';
import { Button, FormActions } from './ui';

/** Your own picture, in place of the one from Google. */
export function PictureForm({ user }: { user: User }) {
  const input = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState<ImageBitmap | null>(null);
  const [crop, setCrop] = useState<Crop>(MIDDLE);
  const [working, setWorking] = useState<'opening' | 'saving' | null>(null);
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
  // A large photo takes a lot of memory.
  useEffect(() => () => photo?.close(), [photo]);

  const run = async (kind: 'opening' | 'saving', work: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    setWorking(kind);
    setError(null);
    try {
      await work();
    } catch (problem) {
      if (problem instanceof UnreadablePhoto) console.error(problem);
      const message =
        problem instanceof UnreadablePhoto
          ? 'That photo couldn’t be read. Try another one.'
          : explain(problem);
      if (isOpen()) setError(message);
      else if (kind === 'saving') toast.error(`Your picture wasn’t changed. ${message}`);
    } finally {
      busy.current = false;
      setWorking(null);
    }
  };

  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    void run('opening', async () => {
      const opened = await openPhoto(file);
      if (!mounted.current) return opened.close();
      setCrop(MIDDLE);
      setPhoto(opened);
      return undefined;
    });
  };
  const save = (change: () => Promise<void>, done: string) =>
    void run('saving', async () => {
      await change();
      if (isOpen()) closeSheet();
      toast.success(done);
    });

  return (
    <div className="space-y-5">
      {photo ? (
        <CropPhoto photo={photo} crop={crop} onCrop={setCrop} disabled={working !== null} />
      ) : (
        <div className="flex justify-center">
          <Avatar member={user} className="size-28 text-4xl" />
        </div>
      )}
      <p className="text-center text-sm text-quiet">
        {photo ? 'Drag the photo to move it.' : 'Friends in your groups see it.'}
      </p>
      <input
        ref={input}
        type="file"
        accept="image/*"
        aria-label="Photo of you"
        tabIndex={-1}
        className="sr-only"
        disabled={working !== null}
        onChange={choose}
      />
      <FormActions error={error}>
        {!photo && isOwnPicture(user.imageUrl) && (
          <Button
            look="danger"
            size="large"
            disabled={working !== null}
            onClick={() => save(() => removePicture(user.id), 'Picture removed')}
          >
            Remove
          </Button>
        )}
        <Button
          look={photo ? 'plain' : 'primary'}
          size="large"
          data-focus={photo ? undefined : true}
          disabled={working !== null}
          onClick={() => input.current?.click()}
          className={photo ? '' : 'flex-1'}
        >
          {photo ? 'Change' : working === 'opening' ? 'Opening…' : 'Choose a photo'}
        </Button>
        {photo && (
          <Button
            look="primary"
            size="large"
            disabled={working !== null}
            onClick={() => save(() => savePicture(user.id, photo, crop), 'Picture saved')}
            className="flex-1"
          >
            {working === 'saving' ? 'Saving…' : 'Save'}
          </Button>
        )}
      </FormActions>
    </div>
  );
}
