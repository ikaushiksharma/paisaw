import { netBalances } from './balances.ts';
import { checkDefaultSplit } from './default-split.ts';
import { changesBetween } from './history.ts';
import type { Op, OpOf } from './ops.ts';
import { confirmationOf, receiverOf } from './payments.ts';
import { buildShares, itemEntries, RuleError } from './split.ts';
import type { Expense, ExpenseEvent, Group, Member, User } from './types.ts';

const DAY = 86_400_000;

/**
 * The rules for every change. The browser uses this to show a change at once, and the server uses it
 * to decide whether to save the change. Throws RuleError if the change isn't allowed.
 */
export function applyOp(group: Group | null, op: Op, user: User, now: string): Group | null {
  if (op.type === 'group.create') {
    if (group) throw new RuleError('This group already exists.');
    return createGroup(op, user);
  }
  if (!group) throw new RuleError('This group no longer exists.');
  const me = group.members.find((member) => member.userId === user.id && !member.removed);
  if (!me) throw new RuleError('You are no longer in this group.');

  switch (op.type) {
    case 'group.update':
      return { ...group, name: op.name, icon: op.icon, simplify: op.simplify };
    case 'group.setSplit':
      if (op.split) checkDefaultSplit(group, op.split);
      return { ...group, defaultSplit: op.split };
    case 'group.setBudget':
      return { ...group, budget: op.budget };
    case 'group.archive':
      return changeMember(group, me.id, { archived: op.archived });
    case 'group.delete':
      if (group.ownerId !== user.id) throw new RuleError('Only the person who made the group can delete it.');
      return null;
    case 'group.resetInvite':
      return group;
    case 'member.add':
      return addMember(group, op);
    case 'member.rename':
      checkNameIsFree(group, op.name, op.memberId);
      return changeMember(group, op.memberId, { name: op.name });
    case 'member.setUpi': {
      const member = group.members.find((item) => item.id === op.memberId);
      if (member?.userId && member.userId !== user.id) {
        throw new RuleError(`Only ${member.name} can change their UPI ID.`);
      }
      return changeMember(group, op.memberId, { upi: op.upi });
    }
    case 'member.remove':
      // No one else could delete the group.
      if (group.members.some(({ id, userId }) => id === op.memberId && userId === group.ownerId)) {
        throw new RuleError('The person who made the group can’t be removed from it.');
      }
      if ((netBalances(group).get(op.memberId) ?? 0) !== 0) {
        throw new RuleError('Settle this person’s balance before removing them.');
      }
      if (group.expenses.some((item) => item.repeat && !item.deleted && isOn(item, op.memberId))) {
        throw new RuleError('This person is on a repeating expense. Change or stop that first.');
      }
      return changeMember(group, op.memberId, { removed: true, archived: false });
    case 'expense.save':
      return putExpense(group, saveExpense(group, op, me, now));
    case 'expense.delete':
    case 'expense.restore': {
      const expense = currentExpense(group, op.expenseId, op.baseRev);
      if (!expense) throw new RuleError('This expense no longer exists.');
      const deleted = op.type === 'expense.delete';
      return putExpense(group, {
        ...expense,
        deleted,
        // Bringing back a series after a while would add every date it missed. A day is counted in hours,
        // because the date changes at 5:30 in the morning in India.
        repeat: deleted || Date.parse(now) - Date.parse(expense.updatedAt) < DAY ? expense.repeat : null,
        rev: expense.rev + 1,
        updatedBy: me.id,
        updatedAt: now,
        events: [
          ...expense.events,
          { id: op.id, memberId: me.id, at: now, kind: deleted ? 'delete' : 'restore' },
        ],
      });
    }
    case 'payment.confirm': {
      // Also refused if it has changed: what arrived may not be what it says now.
      const payment = currentExpense(group, op.expenseId, op.baseRev);
      if (payment?.kind !== 'payment') throw new RuleError('This payment no longer exists.');
      if (receiverOf(payment) !== me.id)
        throw new RuleError('Only the person who was paid can confirm this.');
      if (confirmationOf(payment)) return group;
      return changeEvents(group, op.expenseId, (events) => [
        ...events,
        { id: op.id, memberId: me.id, at: now, kind: 'confirm' },
      ]);
    }
    case 'comment.add':
      return changeEvents(group, op.expenseId, (events) => [
        ...events,
        { id: op.id, memberId: me.id, at: now, kind: 'comment', text: op.text },
      ]);
    case 'comment.delete':
      return changeEvents(group, op.expenseId, (events) => {
        const comment = events.find((event) => event.id === op.commentId);
        if (comment?.kind !== 'comment') throw new RuleError('This comment no longer exists.');
        if (comment.memberId !== me.id) throw new RuleError('You can only delete your own comments.');
        return events.filter((event) => event !== comment);
      });
  }
}

/** Comments leave the revision alone, so writing one never gets in the way of someone's edit. */
function changeEvents(
  group: Group,
  expenseId: string,
  change: (events: ExpenseEvent[]) => ExpenseEvent[],
): Group {
  const expense = group.expenses.find((item) => item.id === expenseId);
  if (!expense || expense.deleted) throw new RuleError('This expense no longer exists.');
  return putExpense(group, { ...expense, events: change(expense.events) });
}

const isOn = (expense: Expense, memberId: string) =>
  expense.shares.some((share) => share.memberId === memberId);

function createGroup(op: OpOf<'group.create'>, user: User): Group {
  return {
    id: op.groupId,
    name: op.name,
    icon: op.icon,
    currency: op.currency,
    simplify: true,
    defaultSplit: null,
    budget: null,
    ownerId: user.id,
    inviteCode: null,
    version: 0,
    members: [
      {
        id: op.memberId,
        name: user.name,
        userId: user.id,
        imageUrl: user.imageUrl,
        upi: null,
        removed: false,
        archived: false,
      },
    ],
    expenses: [],
  };
}

/** `memberId` is the person getting the name, who can keep the one they have. */
function checkNameIsFree(group: Group, name: string, memberId?: string): void {
  const taken = group.members.some(
    (member) => !member.removed && member.id !== memberId && member.name.toLowerCase() === name.toLowerCase(),
  );
  if (taken) throw new RuleError(`There is already a ${name} in this group.`);
}

function addMember(group: Group, op: OpOf<'member.add'>): Group {
  const existing = op.userId ? group.members.find((member) => member.userId === op.userId) : undefined;
  if (existing?.removed) return changeMember(group, existing.id, { removed: false });
  if (existing) throw new RuleError(`${existing.name} is already in this group.`);
  checkNameIsFree(group, op.name);
  const member: Member = {
    id: op.memberId,
    name: op.name,
    userId: op.userId,
    imageUrl: null,
    upi: null,
    removed: false,
    archived: false,
  };
  return { ...group, members: [...group.members, member] };
}

function changeMember(group: Group, memberId: string, change: Partial<Member>): Group {
  if (!group.members.some((member) => member.id === memberId)) {
    throw new RuleError('This person is not in the group.');
  }
  return {
    ...group,
    members: group.members.map((member) => (member.id === memberId ? { ...member, ...change } : member)),
  };
}

function currentExpense(group: Group, expenseId: string, baseRev: number): Expense | null {
  const expense = group.expenses.find((item) => item.id === expenseId);
  if (!expense) return null;
  if (expense.rev !== baseRev) {
    const editor = group.members.find((member) => member.id === expense.updatedBy)?.name ?? 'Someone';
    throw new RuleError(`${editor} changed this expense first, so yours was not saved.`);
  }
  return expense;
}

function saveExpense(group: Group, op: OpOf<'expense.save'>, me: Member, now: string): Expense {
  const before = currentExpense(group, op.expenseId, op.baseRev);
  if (!before && op.baseRev !== 0) throw new RuleError('This expense no longer exists.');
  if (before?.deleted) throw new RuleError('This expense was deleted.');

  const items = op.method === 'items' ? (op.items ?? []) : null;
  const shares = buildShares(
    op.amount,
    op.method,
    op.payers,
    items ? itemEntries(op.amount, items) : op.entries,
  );
  if (op.spent?.currency === group.currency) throw new RuleError('Choose a currency other than the group’s.');
  // Someone who has left can stay on an old expense, but can't be added to one.
  const allowed = new Set([
    ...group.members.filter((member) => !member.removed).map((member) => member.id),
    ...(before?.shares.map((share) => share.memberId) ?? []),
  ]);
  if (shares.some((share) => !allowed.has(share.memberId))) {
    throw new RuleError('Someone on this expense is no longer in the group.');
  }
  if (op.kind === 'payment' && (shares.length !== 2 || op.payers.length !== 1)) {
    throw new RuleError('A payment is from one person to another.');
  }
  const after: Expense = {
    id: op.expenseId,
    kind: op.kind,
    description: op.description,
    amount: op.amount,
    category: op.category,
    date: op.date,
    note: op.note,
    method: op.method,
    shares,
    items,
    spent: op.spent ?? null,
    photoId: before?.photoId ?? null,
    events: before?.events ?? [],
    repeat: op.repeat ?? null,
    repeatDay: before?.date === op.date && before.repeat ? before.repeatDay : Number(op.date.slice(-2)),
    rev: op.baseRev + 1,
    createdBy: before?.createdBy ?? me.id,
    createdAt: before?.createdAt ?? now,
    updatedBy: me.id,
    updatedAt: now,
    deleted: false,
  };
  const changes = before ? changesBetween(before, after) : [];
  if (changes.length === 0) return after;
  return {
    ...after,
    events: [...after.events, { id: op.id, memberId: me.id, at: now, kind: 'edit', changes }],
  };
}

function putExpense(group: Group, expense: Expense): Group {
  const others = group.expenses.filter((item) => item.id !== expense.id);
  return { ...group, expenses: [...others, expense] };
}
