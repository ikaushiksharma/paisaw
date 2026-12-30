'use client';

import { useMemo } from 'react';
import { openSheet } from '@/client/navigate';
import { netBalances, type Transfer, transfers } from '@/lib/balances';
import { findMe, nameOf, objectName } from '@/lib/people';
import type { Group } from '@/lib/types';
import { Avatar } from './icons';
import { RemindButton } from './RemindButton';
import { balanceColor, Button, Card, Money } from './ui';

type Props = { group: Group; userId: string };

export function Balances({ group, userId }: Props) {
  const plan = useMemo(() => transfers(group), [group]);
  const net = useMemo(() => netBalances(group), [group]);
  const me = findMe(group, userId)?.id;
  const isMine = (item: Transfer) => item.from === me || item.to === me;
  const ordered = plan.toSorted((a, b) => Number(isMine(b)) - Number(isMine(a)));
  const people = group.members
    .filter((member) => !member.removed || net.get(member.id))
    .toSorted((a, b) => (net.get(b.id) ?? 0) - (net.get(a.id) ?? 0));

  return (
    <div className="space-y-4">
      <Card title="Who pays whom">
        {plan.length === 0 ? (
          <p className="text-quiet">Everyone is settled up.</p>
        ) : (
          <>
            <ul className="divide-y divide-line">
              {ordered.map((item) => (
                <Payment key={`${item.from}${item.to}`} group={group} userId={userId} me={me} item={item} />
              ))}
            </ul>
            <p className="mt-2 text-sm text-pretty text-quiet">
              {group.simplify
                ? 'Simplified to the fewest payments.'
                : 'Shown as each expense was split. You can simplify debts in settings.'}
            </p>
          </>
        )}
      </Card>
      <Card title="Each person">
        <ul>
          {people.map((member) => {
            const amount = net.get(member.id) ?? 0;
            return (
              <li key={member.id} className="flex min-h-10 items-center justify-between gap-3">
                <span className="min-w-0 truncate">{nameOf(group, member.id, userId)}</span>
                <span className="shrink-0 text-sm text-quiet">
                  {amount === 0 ? 'settled up' : amount > 0 ? 'gets ' : 'owes '}
                  {amount !== 0 && (
                    <Money
                      amount={Math.abs(amount)}
                      currency={group.currency}
                      className={`ml-1 text-base font-medium ${balanceColor(amount)}`}
                    />
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}

function Payment({ group, userId, me, item }: Props & { me: string | undefined; item: Transfer }) {
  const { from, to, amount } = item;
  // The face of the other person, because you know your own.
  const shown = group.members.find((member) => member.id === (from === me ? to : from));
  return (
    <li className="flex items-center gap-3.5 py-3">
      {shown && <Avatar member={shown} className="size-10" />}
      <p className="min-w-0 flex-1">
        <span className="block text-sm wrap-anywhere text-quiet">
          {nameOf(group, from, userId)} {from === me ? 'pay' : 'pays'} {objectName(group, to, userId)}
        </span>
        <Money
          amount={amount}
          currency={group.currency}
          className={`font-medium ${to === me ? 'text-plus' : from === me ? 'text-owe' : ''}`}
        />
      </p>
      {to === me && shown && <RemindButton group={group} userId={userId} person={shown} amount={amount} />}
      <Button
        size="small"
        look={from === me ? 'primary' : 'plain'}
        onClick={() => openSheet(`settle.${from}.${to}`)}
      >
        {from === me ? 'Pay' : 'Settle'}
      </Button>
    </li>
  );
}
