'use client';

import { type ReactNode, useState } from 'react';
import { toast } from 'sonner';
import { closeSheet } from '@/client/navigate';
import { discard, mayArrive, useStore } from '@/client/store';
import { draftFromCopy, draftFromExpense, draftFromRefused } from '@/lib/draft';
import { groupsInUse } from '@/lib/overview';
import { activeMembers, findMe } from '@/lib/people';
import type { Group, User } from '@/lib/types';
import { AddExpense } from './AddExpense';
import { ArchivedGroups } from './ArchivedGroups';
import { DeleteAccount } from './DeleteAccount';
import { ExpenseDetails } from './ExpenseDetails';
import { ExpenseForm } from './ExpenseForm';
import { GroupSettings } from './GroupSettings';
import { ImportGroup } from './import/ImportGroup';
import { ImportInto } from './import/ImportInto';
import { NewGroup } from './NewGroup';
import { PictureForm } from './PictureForm';
import { Refused } from './Refused';
import { DeleteGroup, LeaveGroup } from './RemoveGroup';
import { SettleForm } from './SettleForm';
import { ShareSummary } from './ShareSummary';
import { Sheet } from './Sheet';
import { Empty } from './ui';
import { UpiForm } from './UpiForm';

type Props = { sheet: string | null; groups: Group[]; group: Group | undefined; user: User };
type Content = { title: string; body: ReactNode; tall?: boolean };

/** Shows the sheet named in the URL, such as "settings" or "expense.<id>". */
export function Sheets({ sheet, ...props }: Props) {
  // Remembers the last one, so there is something to show while it slides away.
  const [last, setLast] = useState(sheet);
  if (sheet && sheet !== last) setLast(sheet);
  const name = sheet ?? last ?? '';
  const { title, body, tall } = useContent(name, props);
  return (
    <Sheet open={sheet !== null} name={name} title={title} tall={tall}>
      {body}
    </Sheet>
  );
}

const copyAdded = () => {
  closeSheet();
  toast.success('Expense added');
};

function useContent(sheet: string, { groups, group, user }: Omit<Props, 'sheet'>): Content {
  const store = useStore();
  const { pending } = store;
  const [name, first, second] = sheet.split('.');

  // The shortcut on the app's icon opens the expense form, also before there is a group to add it to.
  if (name === 'new-group' || (name === 'expense' && !first && groups.length === 0))
    return { title: 'New group', body: <NewGroup groups={groups} userId={user.id} /> };
  if (name === 'import') return { title: 'Import from Splitwise', body: <ImportGroup user={user} /> };
  if (name === 'archived') {
    return { title: 'Archived groups', body: <ArchivedGroups groups={groups} userId={user.id} /> };
  }
  if (name === 'upi') {
    return { title: 'Your UPI ID', body: <UpiForm groups={groups} userId={user.id} /> };
  }
  if (name === 'picture') return { title: 'Your picture', body: <PictureForm user={user} /> };
  if (name === 'delete-account') {
    return { title: 'Delete your account?', body: <DeleteAccount groups={groups} userId={user.id} /> };
  }
  if (name === 'refused') {
    return { title: 'Changes that couldn’t be saved', body: <Refused groups={groups} /> };
  }
  if (name === 'again') {
    const item = pending.find(({ seq }) => String(seq) === first);
    const target = groups.find(({ id }) => id === item?.op.groupId);
    if (item?.op.type === 'expense.save' && target) {
      const { op, seq } = item;
      const saved = () => {
        void discard(seq);
        closeSheet();
      };
      const draft = draftFromRefused(
        op,
        target.expenses.find(({ id }) => id === op.expenseId),
      );
      const body = <ExpenseForm group={target} userId={user.id} draft={draft} onSaved={saved} />;
      return { title: 'Enter it again', body, tall: true };
    }
  }

  const choices = groupsInUse(groups, user.id);
  const target = group ?? choices[0];
  if (name === 'expense' && !first && target) {
    const body = <AddExpense groups={choices} group={target} userId={user.id} canSwitch={!group} />;
    return { title: 'Add expense', body, tall: true };
  }
  if (name === 'repeat' && target) {
    const body = (
      <AddExpense groups={choices} group={target} userId={user.id} canSwitch={!group} repeat="month" />
    );
    return { title: 'Repeating expense', body, tall: true };
  }

  const me = group && findMe(group, user.id);
  if (group && me) {
    if (name === 'settings') {
      return {
        title: 'Group settings',
        body: <GroupSettings group={group} groups={groups} me={me} userId={user.id} />,
      };
    }
    if (name === 'summary') return { title: 'Share summary', body: <ShareSummary group={group} /> };
    if (name === 'import-into') {
      return { title: 'Import spreadsheet', body: <ImportInto group={group} user={user} /> };
    }
    if (name === 'remove') {
      return group.ownerId === user.id
        ? { title: `Delete ${group.name}?`, body: <DeleteGroup group={group} userId={user.id} /> }
        : { title: `Leave ${group.name}?`, body: <LeaveGroup group={group} userId={user.id} me={me} /> };
    }
    if (name === 'settle') {
      const body = <SettleForm groups={groups} group={group} userId={user.id} from={first} to={second} />;
      return { title: 'Settle up', body, tall: true };
    }
    const expense = group.expenses.find(({ id }) => id === first);
    if (expense && !expense.deleted) {
      if (expense.kind === 'payment') {
        return {
          title: 'Payment',
          body: <SettleForm groups={groups} group={group} userId={user.id} payment={expense} />,
          tall: true,
        };
      }
      if (name === 'edit') {
        const draft = draftFromExpense(expense);
        const body = (
          <ExpenseForm group={group} userId={user.id} draft={draft} editing onSaved={closeSheet} />
        );
        return { title: 'Edit expense', body, tall: true };
      }
      if (name === 'copy') {
        const people = activeMembers(group).map(({ id }) => id);
        const draft = draftFromCopy(expense, me.id, people);
        const body = <ExpenseForm group={group} userId={user.id} draft={draft} onSaved={copyAdded} />;
        return { title: 'Duplicate expense', body, tall: true };
      }
      return {
        title: 'Expense',
        body: <ExpenseDetails group={group} userId={user.id} expense={expense} />,
      };
    }
  }
  if (mayArrive(store)) {
    return { title: 'Loading', body: <p className="py-14 text-center text-quiet">Getting the latest…</p> };
  }
  return {
    title: 'Not found',
    body: <Empty title="This isn’t here any more" text="It may have been deleted by someone in the group." />,
  };
}
