'use client';

import { type ReactNode, useState } from 'react';

type Props = { src: string; className: string; fallback: ReactNode };

/** Someone's picture, or the fallback when it can't be loaded: it is gone, or there is no internet. */
export function Photo({ src, className, fallback }: Props) {
  const [failed, setFailed] = useState<string | null>(null);
  if (failed === src) return fallback;
  return (
    // Small pictures, from Google or cropped by client/picture.ts, which gain nothing from Next's image
    // service. Google refuses some of them when it is told which site is asking.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" referrerPolicy="no-referrer" onError={() => setFailed(src)} className={className} />
  );
}
