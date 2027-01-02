'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import Script from 'next/script';
import { useEffect } from 'react';
import { GA_ID, openScreen } from '@/client/usage';

/** Counts the screens that are opened. Loads Google's script last, so that it never slows the app down. */
export function Usage() {
  const pathname = usePathname();
  const inGroup = useSearchParams().has('g');
  const screen = pathname === '/app' && inGroup ? '/app/group' : pathname;
  useEffect(() => openScreen(screen), [screen]);
  if (!GA_ID) return null;
  return <Script src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`} strategy="lazyOnload" />;
}
