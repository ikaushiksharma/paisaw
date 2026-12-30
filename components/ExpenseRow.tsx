'use client';

import { Clock, MessageCircle, Repeat } from 'lucide-react';
import { memo } from 'react';
import { openSheet } from '@/client/navigate';
import { findMe, objectName, payerText } from '@/lib/people';
import { confirmationOf } from '@/lib/payments';
import type { Expense, Group } from '@/lib/types';
import { CategoryTile, PaymentTile } from './icons';
import { balanceColor, Money, rowClass } from './ui';

type Props = {
  expense: Expense;
  group: Group;
  userId: string;
  waiting?: boolean;
  /** Shown instead of who paid, where expenses from several groups are listed together. */
  showGroup?: boolean;
  onOpen?: () => void;
};

export const ExpenseRow = memo(function ExpenseRow(props: Props) {
  const { expense, group, userId, waiting = false, showGroup = false, onOpen } = props;
  const payment = expense.kind === 'payment';
  const mine = expense.shares.find((share) => share.memberId === findMe(group, userId)?.id);
  const net = mine ? mine.paid - mine.owed : 0;
  const receiver = expense.shares.find((share) => share.owed > 0);
  const payer = payerText(group, expense, userId);
  const comments = expense.events.filter((event) => event.kind === 'comment').length;
  const title = payment
    ? `${payer} paid ${receiver ? objectName(group, receiver.memberId, userId) : ''}`
    : expense.description;

  return (
    <button
      type="button"
      onClick={onOpen ?? (() => openSheet(`expense.${expense.id}`))}
      className={`${rowClass} [contain-intrinsic-size:auto_66px] [content-visibility:auto] hover:bg-sunken`}
    >
      {payment ? <PaymentTile /> : <CategoryTile category={expense.category} />}
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate font-medium">{title}</span>
          {expense.repeat && (
            <Repeat className="size-3.5 shrink-0 text-quiet" role="img" aria-label="Repeats" />
          )}
          {comments > 0 && (
            <span className="flex shrink-0 items-center gap-0.5 text-xs text-quiet">
              <MessageCircle className="size-3.5" aria-hidden /> {comments}
              <span className="sr-only">{comments === 1 ? 'comment' : 'comments'}</span>
            </span>
          )}
          {waiting && (
            <Clock className="size-3.5 shrink-0 text-quiet" role="img" aria-label="Waiting to be sent" />
          )}
        </span>
        <span className="block truncate text-sm text-quiet">
          {showGroup
            ? group.name
            : payment
              ? confirmationOf(expense)
                ? 'Payment, arrived'
                : 'Payment'
              : `${payer} paid`}
        </span>
      </span>
      <span className="shrink-0 text-end">
        <Money amount={expense.amount} currency={group.currency} className="block font-semibold" />
        {!payment && (
          <span className={`block text-sm ${balanceColor(net)}`}>
            {net === 0 ? (
              mine ? (
                'even'
              ) : (
                'not yours'
              )
            ) : (
              <>
                {net > 0 ? 'you get ' : 'you owe '}
                <Money amount={Math.abs(net)} currency={group.currency} />
              </>
            )}
          </span>
        )}
      </span>
    </button>
  );
});
