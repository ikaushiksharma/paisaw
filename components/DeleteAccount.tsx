'use client';

import { useMemo, useState } from 'react';
import { callApi, explain } from '@/client/api';
import { closeSheet } from '@/client/navigate';
import { turnOffPush } from '@/client/push';
import { eraseLocal, useStore } from '@/client/store';
import { friendBalances } from '@/lib/overview';
import type { Group } from '@/lib/types';
import { Button, FormActions, Money } from './ui';

/** Deleting your account. It says what is lost first, and what the others keep. */
export function DeleteAccount({ groups, userId }: { groups: Group[]; userId: string }) {
  const { pending, signedIn } = useStore();
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const unsettled = useMemo(() => friendBalances(groups, userId), [groups, userId]);

  const remove = async () => {
    setDeleting(true);
    setError(null);
    try {
      await callApi('/api/account', { userId }, 'DELETE');
    } catch (problem) {
      setError(explain(problem));
      setDeleting(false);
      return;
    }
    // The account is gone, so whatever goes wrong from here must not keep its data on the screen.
    await turnOffPush().catch(console.warn);
    await eraseLocal().catch(console.warn);
    window.location.assign('/');
  };

  return (
    <div className="space-y-5">
      <p className="text-pretty">
        Your login, picture and UPI ID are deleted, and you are signed out everywhere. This can’t be undone.
      </p>
      <ul className="list-disc space-y-1.5 pl-5 text-sm text-pretty text-quiet">
        <li>In groups with others, your name and expenses stay, so that everyone’s balances still add up.</li>
        <li>A group you made passes to someone else who has joined it.</li>
        <li>Groups that no one else has joined are deleted.</li>
      </ul>
      {unsettled.length > 0 && (
        <section aria-label="Not settled yet" className="rounded-2xl border border-line p-4">
          <h3 className="font-semibold">Not settled yet</h3>
          <p className="text-sm text-quiet">The others still see these, but you won’t.</p>
          <ul className="mt-3 space-y-1.5 border-t border-line pt-3">
            {unsettled.map(({ key, member, amount, currency }) => (
              <li key={key} className="flex justify-between gap-3">
                <span className="min-w-0 truncate">
                  {amount > 0 ? `${member.name} owes you` : `You owe ${member.name}`}
                </span>
                <Money amount={Math.abs(amount)} currency={currency} className="shrink-0 font-medium" />
              </li>
            ))}
          </ul>
        </section>
      )}
      {pending.length > 0 && (
        <p className="text-sm text-minus">
          {pending.length} unsent {pending.length === 1 ? 'change' : 'changes'} will be lost.
        </p>
      )}
      <FormActions error={error} note={signedIn ? null : 'Deleting your account needs internet.'}>
        <Button className="flex-1" disabled={deleting} onClick={closeSheet}>
          Cancel
        </Button>
        <Button
          look="danger"
          className="flex-1"
          disabled={deleting || !signedIn}
          onClick={() => void remove()}
        >
          {deleting ? 'Deleting…' : 'Delete my account'}
        </Button>
      </FormActions>
    </div>
  );
}
