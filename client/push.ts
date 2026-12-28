import { useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { ApiError, callApi, explain } from './api';

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
/** Remembers for whom this device was registered, and at which address. */
const SAVED_KEY = 'paisaw-push';
const LATER_KEY = 'paisaw-push-later';

/** Null while it isn't known, or when this browser or server can't do notifications. */
type PushState = 'blocked' | 'off' | 'on' | null;

let state: PushState = null;
const listeners = new Set<() => void>();

function setState(next: PushState): void {
  state = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const usePush = (): PushState =>
  useSyncExternalStore(
    subscribe,
    () => state,
    () => null,
  );

/** iPhones only allow notifications for apps on the Home Screen. */
export const needsInstall = () =>
  Boolean(PUBLIC_KEY) && !('PushManager' in window) && /iphone|ipad/i.test(navigator.userAgent);

/** Finds out how things stand, and registers again if the address, the key or the person has changed. */
export async function checkPush(userId: string): Promise<void> {
  // There is no service worker in development.
  if (process.env.NODE_ENV !== 'production' || !PUBLIC_KEY) return;
  if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) return;
  if (Notification.permission === 'denied') return setState('blocked');
  if (Notification.permission !== 'granted' || !localStorage.getItem(SAVED_KEY)) return setState('off');
  setState('on');
  // If this fails, the next time the app opens tries again.
  await register(userId).catch(console.warn);
}

async function register(userId: string): Promise<void> {
  const { pushManager } = await navigator.serviceWorker.ready;
  const markOf = ({ endpoint }: PushSubscription) => [userId, PUBLIC_KEY, endpoint].join(' ');
  const saved = localStorage.getItem(SAVED_KEY);
  let subscription = await pushManager.getSubscription();
  if (subscription && saved === markOf(subscription)) return;
  if (subscription && saved && !saved.includes(` ${PUBLIC_KEY} `)) {
    // The server has a new key, and the browser allows one at a time.
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await Promise.race([
    pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: PUBLIC_KEY }),
    // Chrome can take half a minute on an office network, and behind some firewalls it waits for ever.
    new Promise<never>((_, reject) => {
      setTimeout(reject, 60_000, new Error('The push service did not answer.'));
    }),
  ]);
  await callApi('/api/push', subscription);
  localStorage.setItem(SAVED_KEY, markOf(subscription));
}

/** Has to be called from a click, or the browser won't ask. */
export async function turnOnPush(userId: string): Promise<void> {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return setState(permission === 'denied' ? 'blocked' : 'off');
  try {
    await register(userId);
    setState('on');
    toast.success('Notifications are on for this device');
  } catch (error) {
    console.warn(error);
    toast.error(
      error instanceof ApiError || (error instanceof DOMException && error.name === 'TimeoutError')
        ? explain(error)
        : 'This browser couldn’t reach its notification service. It may be turned off in the browser’s settings, or blocked by a VPN or firewall.',
    );
  }
}

/** Without internet the server isn't told, but the browser still stops showing them. */
export async function turnOffPush(): Promise<void> {
  localStorage.removeItem(SAVED_KEY);
  if (state === 'on') setState('off');
  const registration = await navigator.serviceWorker?.getRegistration();
  const subscription = await registration?.pushManager?.getSubscription();
  if (!subscription) return;
  await callApi('/api/push', { endpoint: subscription.endpoint }, 'DELETE').catch(console.warn);
  await subscription.unsubscribe();
}

export const askedLater = () => localStorage.getItem(LATER_KEY) !== null;
export const askLater = () => localStorage.setItem(LATER_KEY, 'yes');
