'use client';

import { Copy, Pencil, Repeat, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { closeSheet, openSheet } from '@/client/navigate';
import { categoryLabel } from '@/lib/categories';
import { dayLabel } from '@/lib/dates';
import { nameOf } from '@/lib/people';
import { nextDate } from '@/lib/repeat';
import type { Expense, Group } from '@/lib/types';
import { Activity } from './Activity';
import { BillPhoto } from './BillPhoto';
import { Avatar, CategoryTile } from './icons';
import { REPEAT_NAMES } from './MoreOptions';
import { BigMoney, Button, FormActions, Money } from './ui';
import { useSave } from './useSave';

/** Who paid and who owes what, before any thought of editing. */
export function ExpenseDetails({
  group,
  userId,
  expense,
}: {
  group: Group;
  userId: string;
  expense: Expense;
}) {
  const { save, saving, error } = useSave();
  const { currency } = group;

  const remove = async () => {
    const target = { groupId: group.id, expenseId: expense.id };
    if (!(await save({ type: 'expense.delete', ...target, baseRev: expense.rev }))) return;
    closeSheet();
    toast('Expense deleted', {
      action: {
        label: 'Undo',
        onClick: () => void save({ type: 'expense.restore', ...target, baseRev: expense.rev + 1 }),
      },
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-center pt-1 text-center">
        <CategoryTile category={expense.category} size="large" />
        <div className="mt-3 max-w-full">
          <h3 className="text-quiet wrap-anywhere">{expense.description}</h3>
          <BigMoney amount={expense.amount} currency={currency} className="mt-1 text-5xl leading-none" />
          {expense.spent && (
            <p className="mt-2 text-sm text-quiet">
              Paid as <Money amount={expense.spent.amount} currency={expense.spent.currency} />, at 1{' '}
              {expense.spent.currency} = {expense.spent.rate} {currency}
            </p>
          )}
          <p className="mt-3 text-sm text-quiet">
            {dayLabel(expense.date)} · {categoryLabel(expense.category)}
          </p>
        </div>
      </div>

      <ul className="divide-y divide-line">
        {expense.shares.map(({ memberId, paid, owed }) => {
          const member = group.members.find((item) => item.id === memberId);
          return (
            <li key={memberId} className="flex items-center gap-3.5 py-3">
              {member && <Avatar member={member} />}
              <span className="min-w-0 flex-1 truncate font-medium">{nameOf(group, memberId, userId)}</span>
              <span className="shrink-0 text-end text-sm leading-relaxed">
                {paid > 0 && (
                  <span className="block font-medium">
                    paid <Money amount={paid} currency={currency} />
                  </span>
                )}
                {owed > 0 && (
                  <span className="block text-quiet">
                    share <Money amount={owed} currency={currency} />
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>

      {expense.items && (
        <ul aria-label="The bill" className="space-y-2.5 rounded-2xl bg-sunken px-4 py-3.5 text-sm">
          {expense.items.map(({ name, amount, memberIds }, index) => (
            // Lines have no ID, and never move while this is open.
            // oxlint-disable-next-line react/no-array-index-key
            <li key={index} className="flex justify-between gap-4">
              <span className="min-w-0">
                <span className="block font-medium wrap-anywhere">{name || 'Item'}</span>
                <span className="block text-quiet">
                  {memberIds.map((id) => nameOf(group, id, userId)).join(', ')}
                </span>
              </span>
              <Money amount={amount} currency={expense.spent?.currency ?? currency} />
            </li>
          ))}
        </ul>
      )}

      {expense.note && <p className="rounded-2xl bg-sunken px-4 py-3 whitespace-pre-wrap">{expense.note}</p>}

      <BillPhoto expense={expense} userId={userId} />

      {expense.repeat && (
        <p className="flex items-center gap-2 text-sm">
          <Repeat className="size-4 shrink-0 text-quiet" aria-hidden />
          {REPEAT_NAMES[expense.repeat]}. Next on{' '}
          {dayLabel(nextDate(expense.date, expense.repeat, expense.repeatDay))}.
        </p>
      )}

      <Activity group={group} userId={userId} expense={expense} />

      <FormActions error={error}>
        <Button
          look="danger"
          aria-label="Delete"
          title="Delete"
          disabled={saving}
          onClick={() => void remove()}
          className="px-3.5!"
        >
          <Trash2 className="size-4" aria-hidden />
        </Button>
        <Button className="flex-1" onClick={() => openSheet(`copy.${expense.id}`)}>
          <Copy className="size-4" aria-hidden /> Duplicate
        </Button>
        <Button className="flex-1" onClick={() => openSheet(`edit.${expense.id}`)}>
          <Pencil className="size-4" aria-hidden /> Edit
        </Button>
      </FormActions>
    </div>
  );
}
