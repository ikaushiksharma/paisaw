'use client';

import { useMemo } from 'react';
import { totalSpent } from '@/lib/balances';
import type { Group } from '@/lib/types';
import { Card, Money } from './ui';

/** How much of the group's budget is left, for a group that has one. */
export function BudgetCard({ group }: { group: Group }) {
  const spent = useMemo(() => totalSpent(group), [group]);
  const { budget, currency } = group;
  if (!budget) return null;
  const left = budget - spent;
  const over = left < 0;

  return (
    <Card>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p>
          <Money amount={spent} currency={currency} className="font-semibold" />
          <span className="text-quiet">
            {' '}
            of <Money amount={budget} currency={currency} /> spent
          </span>
        </p>
        <p className={`text-sm font-medium ${over ? 'text-owe' : 'text-quiet'}`}>
          <Money amount={Math.abs(left)} currency={currency} /> {over ? 'over' : 'left'}
        </p>
      </div>
      <div aria-hidden className="mt-3 h-2 overflow-hidden rounded-full bg-sunken">
        <div
          className={`h-full rounded-full ${over ? 'bg-owe' : 'bg-brand'}`}
          style={{ width: `${Math.min(100, (spent / budget) * 100)}%` }}
        />
      </div>
    </Card>
  );
}
