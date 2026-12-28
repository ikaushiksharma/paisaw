'use client';

import { Bell, BellOff, X } from 'lucide-react';
import { useState } from 'react';
import { askedLater, askLater, needsInstall, turnOffPush, turnOnPush, usePush } from '@/client/push';
import type { Group } from '@/lib/types';
import { Button, IconButton } from './ui';

/** Keeps a button from being pressed twice while the browser is asking. */
function useSwitch(userId: string) {
  const [busy, setBusy] = useState(false);
  const run = (work: Promise<void>) => {
    setBusy(true);
    void work.finally(() => setBusy(false));
  };
  return { busy, turnOn: () => run(turnOnPush(userId)), turnOff: () => run(turnOffPush()) };
}

/** In the account menu. */
export function NotificationSwitch({ userId }: { userId: string }) {
  const push = usePush();
  const { busy, turnOn, turnOff } = useSwitch(userId);
  if (push === 'on' || push === 'off') {
    const Icon = push === 'on' ? BellOff : Bell;
    return (
      <Button
        look="quiet"
        className="w-full justify-start!"
        disabled={busy}
        onClick={push === 'on' ? turnOff : turnOn}
      >
        <Icon className="size-4" aria-hidden />
        {push === 'on' ? 'Turn off notifications' : busy ? 'Turning on…' : 'Turn on notifications'}
      </Button>
    );
  }
  const hint =
    push === 'blocked'
      ? 'Notifications are blocked. You can allow them in your browser’s settings for this site.'
      : needsInstall() && 'To get notifications, add the app to your Home Screen and open it from there.';
  return hint && <p className="px-2 py-1.5 text-sm text-pretty text-quiet">{hint}</p>;
}

/** On the home screen until it is answered, once there is someone who could cause a notification. */
export function NotificationPrompt({ groups, userId }: { groups: Group[]; userId: string }) {
  const push = usePush();
  const [dismissed, setDismissed] = useState(askedLater);
  const { busy, turnOn } = useSwitch(userId);
  const hasFriends = groups.some((group) =>
    group.members.some((member) => member.userId && member.userId !== userId && !member.removed),
  );
  if (push !== 'off' || dismissed || !hasFriends) return null;

  const dismiss = () => {
    askLater();
    setDismissed(true);
  };
  return (
    <section
      aria-label="Notifications"
      className="mb-4 flex items-center gap-3 rounded-2xl border border-line bg-card py-2 pr-2 pl-4"
    >
      <Bell className="size-5 shrink-0 text-brand-text" aria-hidden />
      <p className="min-w-0 flex-1 text-sm text-pretty">Know when someone adds or changes an expense.</p>
      <Button look="primary" size="small" disabled={busy} onClick={turnOn}>
        {busy ? 'Turning on…' : 'Turn on'}
      </Button>
      <IconButton label="Not now" onClick={dismiss} className="-ml-2 size-9">
        <X className="size-4" />
      </IconButton>
    </section>
  );
}
