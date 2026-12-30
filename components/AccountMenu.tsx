'use client';

import { Popover } from '@base-ui/react/popover';
import { Camera, IndianRupee, LogOut, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { signOut } from '@/client/login';
import { openSheet } from '@/client/navigate';
import { turnOffPush } from '@/client/push';
import { eraseLocal, useStore } from '@/client/store';
import type { User } from '@/lib/types';
import { Avatar } from './icons';
import { NotificationSwitch } from './Notifications';
import { Button, buttonClass } from './ui';

type Props = { user: User; signedIn: boolean; showName?: boolean };

export function AccountMenu({ user, signedIn, showName = false }: Props) {
  const { groups, pending } = useStore();
  const [leaving, setLeaving] = useState(false);

  const leave = async () => {
    setLeaving(true);
    // Or the next person here would see this one's notifications. It needs the login, so it comes first.
    await turnOffPush().catch(console.warn);
    try {
      await signOut();
    } catch {
      setLeaving(false);
      toast.error('Signing out needs internet. Try again in a moment.');
      return;
    }
    await eraseLocal();
    window.location.assign('/');
  };

  return (
    <Popover.Root>
      <Popover.Trigger
        aria-label="Account"
        className="flex min-h-11 min-w-11 items-center justify-center gap-2.5 rounded-full px-1.5 text-start transition-colors hover:bg-sunken data-popup-open:bg-sunken"
      >
        <Avatar member={user} className="size-8 text-sm" />
        {showName && <span className="min-w-0 flex-1 truncate text-sm font-medium">{user.name}</span>}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="end" sideOffset={8} className="z-30">
          <Popover.Popup className="popover w-64 rounded-2xl border border-line bg-raised p-2 text-ink shadow-xl outline-none">
            <Popover.Title className="truncate px-2 pt-1.5 font-medium">{user.name}</Popover.Title>
            {pending.length > 0 && (
              <p className="px-2 pt-1 text-sm text-minus">
                {pending.length} unsent {pending.length === 1 ? 'change' : 'changes'} will be lost if you sign
                out.
              </p>
            )}
            {!signedIn && <p className="px-2 pt-1 text-sm text-quiet">Signing out needs internet.</p>}
            <Popover.Close
              onClick={() => openSheet('picture')}
              className={`${buttonClass('quiet', 'medium')} mt-2 w-full justify-start!`}
            >
              <Camera className="size-4" aria-hidden /> Your picture
            </Popover.Close>
            {groups && groups.length > 0 && (
              <Popover.Close
                onClick={() => openSheet('upi')}
                className={`${buttonClass('quiet', 'medium')} w-full justify-start!`}
              >
                <IndianRupee className="size-4" aria-hidden /> Your UPI ID
              </Popover.Close>
            )}
            {signedIn && <NotificationSwitch userId={user.id} />}
            <Button
              look="quiet"
              className="w-full justify-start!"
              disabled={!signedIn || leaving}
              onClick={() => void leave()}
            >
              <LogOut className="size-4" aria-hidden />
              {pending.length > 0 ? 'Sign out anyway' : 'Sign out'}
            </Button>
            <Popover.Close
              onClick={() => openSheet('delete-account')}
              className={`${buttonClass('quiet', 'medium')} w-full justify-start!`}
            >
              <Trash2 className="size-4" aria-hidden /> Delete my account
            </Popover.Close>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
