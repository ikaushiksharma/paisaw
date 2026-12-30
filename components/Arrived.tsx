'use client';

import { CircleCheck } from 'lucide-react';
import { dayLabel, dayOf } from '@/lib/dates';
import { confirmationOf, receiverOf } from '@/lib/payments';
import { findMe, nameOf } from '@/lib/people';
import type { Expense, Group } from '@/lib/types';
import { Button, Problem } from './ui';
import { useSave } from './useSave';

type Props = { group: Group; userId: string; payment: Expense };

/** Whether a payment arrived. The app can't see that, so it asks the person who was paid. */
export function Arrived({ group, userId, payment }: Props) {
  const { save, saving, error } = useSave();
  const confirmed = confirmationOf(payment);
  const receiver = receiverOf(payment);

  if (confirmed) {
    return (
      <p className="flex items-center justify-center gap-2 text-sm text-plus">
        <CircleCheck className="size-4 shrink-0" aria-hidden />
        {nameOf(group, confirmed.memberId, userId)} got it · {dayLabel(dayOf(confirmed.at))}
      </p>
    );
  }
  // Someone who recorded it themselves already knows.
  if (receiver !== findMe(group, userId)?.id || payment.createdBy === receiver) return null;
  const confirm = () =>
    save({ type: 'payment.confirm', groupId: group.id, expenseId: payment.id, baseRev: payment.rev });
  return (
    <div className="rounded-2xl bg-sunken py-2 pr-2 pl-4">
      <div className="flex items-center gap-3">
        <p className="min-w-0 flex-1 text-sm">Has this arrived?</p>
        <Button look="primary" size="small" disabled={saving} onClick={() => void confirm()}>
          Got it
        </Button>
      </div>
      {error && <Problem>{error}</Problem>}
    </div>
  );
}
