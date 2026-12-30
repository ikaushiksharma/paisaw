'use client';

import { closeSheet, openSheet } from '@/client/navigate';
import { discard, useStore } from '@/client/store';
import { formatMoney } from '@/lib/money';
import type { Op } from '@/lib/ops';
import type { Group } from '@/lib/types';
import { Button, Empty } from './ui';

function describe(op: Op, group: Group | undefined): string {
  switch (op.type) {
    case 'expense.save':
      return `${op.description}, ${group ? formatMoney(op.amount, group.currency) : ''}`;
    case 'expense.delete':
    case 'expense.restore': {
      const name =
        group?.expenses.find((expense) => expense.id === op.expenseId)?.description ?? 'an expense';
      return `${op.type === 'expense.delete' ? 'Deleting' : 'Restoring'} ${name}`;
    }
    case 'payment.confirm':
      return 'Confirming a payment';
    case 'comment.add':
      return `Your comment “${op.text}”`;
    case 'comment.delete':
      return 'Deleting your comment';
    case 'member.add':
      return `Adding ${op.name}`;
    case 'member.rename':
      return `Renaming someone to ${op.name}`;
    case 'member.setUpi':
      return 'Changing a UPI ID';
    case 'member.remove':
      return `Removing ${group?.members.find((member) => member.id === op.memberId)?.name ?? 'someone'}`;
    case 'group.create':
      return `Creating ${op.name}`;
    case 'group.update':
      return `Changing the settings of ${op.name}`;
    case 'group.setSplit':
      return `Changing how ${group?.name ?? 'a group'} is split`;
    case 'group.setBudget':
      return `Changing the budget of ${group?.name ?? 'a group'}`;
    case 'group.archive':
      return `${op.archived ? 'Archiving' : 'Unarchiving'} ${group?.name ?? 'a group'}`;
    case 'group.delete':
      return `Deleting ${group?.name ?? 'a group'}`;
    case 'group.resetInvite':
      return 'Resetting the invite link';
  }
}

export function Refused({ groups }: { groups: Group[] }) {
  const refused = useStore().pending.filter((item) => item.error);
  if (refused.length === 0) {
    return (
      <Empty
        title="All sorted"
        text="Nothing here needs your attention."
        action={<Button onClick={closeSheet}>Close</Button>}
      />
    );
  }
  return (
    <ul className="divide-y divide-line">
      {refused.map(({ seq, op, error }) => {
        const group = groups.find((item) => item.id === op.groupId);
        return (
          <li key={seq} className="py-4 first:pt-0">
            <p className="font-medium">{describe(op, group)}</p>
            <p className="text-sm text-quiet">
              {group && `${group.name}. `}
              {error}
            </p>
            <div className="mt-3 flex gap-2">
              {op.type === 'expense.save' && op.kind === 'expense' && group && (
                <Button onClick={() => openSheet(`again.${seq}`)}>Enter it again</Button>
              )}
              <Button look="danger" onClick={() => void discard(seq)}>
                Discard
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
