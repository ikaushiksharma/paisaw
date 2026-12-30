'use client';

import { BellRing } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { callApi, explain } from '@/client/api';
import { APP_NAME } from '@/lib/brand';
import { formatMoney } from '@/lib/money';
import type { Group, Member } from '@/lib/types';
import { findUpi } from '@/lib/upi';
import { IconButton } from './ui';

type Props = { group: Group; userId: string; person: Member; amount: number };

/** Asks someone who owes you to pay: with a notification, or in WhatsApp if those don't reach them. */
export function RemindButton({ group, userId, person, amount }: Props) {
  const [busy, setBusy] = useState(false);

  const openWhatsApp = () => {
    const me = group.members.find((member) => member.userId === userId);
    const upi = group.currency === 'INR' && me ? findUpi([group], me) : null;
    const text = [
      `Hi ${person.name}, a reminder from ${APP_NAME}: you owe me ${formatMoney(amount, group.currency)} for ${group.name}.`,
      upi && `My UPI ID is ${upi}.`,
    ];
    const message = encodeURIComponent(text.filter(Boolean).join(' '));
    window.open(`https://wa.me/?text=${message}`, '_blank', 'noopener');
  };

  const remind = async () => {
    // Someone without an account can't have notifications.
    if (!person.userId) return openWhatsApp();
    setBusy(true);
    try {
      const { sent } = await callApi<{ sent: boolean }>('/api/remind', {
        userId,
        groupId: group.id,
        memberId: person.id,
      });
      if (sent) toast.success(`${person.name} was reminded`);
      else {
        // Browsers only open another app from a tap, so this needs one more.
        toast(`${person.name} hasn’t turned on notifications`, {
          duration: 10_000,
          action: { label: 'WhatsApp', onClick: openWhatsApp },
        });
      }
    } catch (error) {
      toast.error(explain(error));
    } finally {
      setBusy(false);
    }
    return undefined;
  };

  return (
    <IconButton
      label={`Remind ${person.name}`}
      disabled={busy}
      onClick={() => void remind()}
      className="-mr-2"
    >
      <BellRing className="size-[18px]" />
    </IconButton>
  );
}
