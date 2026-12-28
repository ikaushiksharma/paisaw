'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { readLogin } from '@/client/login';
import { checkPush } from '@/client/push';
import { connect, openStore, sync, useStore } from '@/client/store';

const REFRESH_MS = 30_000;

/**
 * Opens this device's copy of the data at once, then connects it to the server when the login is
 * confirmed. With no internet the app carries on with what it has, and tries again later.
 */
export function useSession(): { signedIn: boolean } {
  const { signedIn } = useStore();
  const router = useRouter();

  useEffect(() => {
    let current = true;

    const confirm = async () => {
      const userId = await readLogin().catch(() => undefined);
      if (!current || userId === undefined) return;
      if (userId) {
        void checkPush(userId);
        await connect(userId);
      } else if (!document.querySelector('[role=dialog]')) {
        // Nothing typed is lost: this waits while a form is open.
        const here = window.location.pathname + window.location.search;
        router.replace(`/sign-in?redirect_url=${encodeURIComponent(here)}`);
      }
    };
    const check = () => {
      if (document.visibilityState === 'visible') void (signedIn ? sync() : confirm());
    };

    if (!signedIn) {
      void openStore();
      void confirm();
    }
    const timer = setInterval(check, REFRESH_MS);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('online', check);
    // A notification has arrived, so there is something new.
    navigator.serviceWorker?.addEventListener('message', check);
    return () => {
      current = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('online', check);
      navigator.serviceWorker?.removeEventListener('message', check);
    };
  }, [signedIn, router]);

  return { signedIn };
}
