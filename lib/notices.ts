import { changesText } from './history.ts';
import { formatMoney } from './money.ts';
import { activeMembers, objectName } from './people.ts';
import { payerOf, receiverOf } from './payments.ts';
import type { Expense, ExpenseEvent, Group } from './types.ts';

/** A notification for one person, on every device where they turned them on. */
export type Notice = {
  userId: string;
  title: string;
  body: string;
  /** What opens when it is tapped. */
  url: string;
  /** It replaces an earlier one with the same tag. */
  tag?: string;
};

/** More than this at once, such as an import, becomes a single notification. */
const MAX_SEPARATE = 5;
/** Push services refuse anything above 4 KB. */
const MAX_LENGTH = 400;

/**
 * What everyone else in a group should hear after `userId` changed it: expenses, payments and comments.
 * With `repeated`, the new expenses are ones that added themselves.
 */
export function noticesFor(before: Group | null, after: Group, userId: string, repeated = false): Notice[] {
  const old = new Map(before?.expenses.map((expense) => [expense.id, expense]));
  const news = after.expenses.flatMap((expense) => {
    const known = old.get(expense.id);
    const seen = new Set(known?.events.map((event) => event.id));
    const events = expense.events.filter((event) => !seen.has(event.id));
    const isNews = known ? events.length > 0 : !expense.deleted;
    return isNews ? [{ expense, known, events }] : [];
  });
  if (news.length === 0) return [];

  const actor = after.members.find((member) => member.userId === userId)?.name ?? 'Someone';
  const title = `${after.icon} ${after.name}`;
  const groupUrl = `/app?g=${after.id}`;
  const readers = activeMembers(after).flatMap((member) =>
    member.userId && member.userId !== userId ? [member.userId] : [],
  );

  if (news.length > MAX_SEPARATE) {
    const verb = news.every(({ known }) => !known) ? 'added' : 'changed';
    const body = repeated ? 'Several expenses repeated.' : `${actor} ${verb} several expenses.`;
    // A long import arrives in parts, which should not each leave a notification behind.
    return readers.map((reader) => ({ userId: reader, title, body, url: groupUrl, tag: after.id }));
  }

  return readers.flatMap((reader) =>
    news.flatMap(({ expense, known, events: all }) => {
      // That a payment arrived only matters to the person who sent it.
      const sentIt = after.members.some(({ id, userId: who }) => id === payerOf(expense) && who === reader);
      const events = all.filter((event) => event.kind !== 'confirm' || sentIt);
      if (known && events.length === 0) return [];
      const share = shareText(after, expense, reader);
      const lines = known
        ? events.map((event) => eventText(event, expense, actor, after.currency))
        : [addedText(after, expense, reader, actor, repeated)];
      if (expense.kind === 'expense' && (!known || shareText(after, known, reader) !== share)) {
        lines.push(share);
      }
      const body = lines.filter(Boolean).join('\n');
      return [
        {
          userId: reader,
          title,
          body: body.length > MAX_LENGTH ? `${body.slice(0, MAX_LENGTH)}…` : body,
          url: expense.deleted ? groupUrl : `${groupUrl}&sheet=expense.${expense.id}`,
        },
      ];
    }),
  );
}

function addedText(group: Group, expense: Expense, reader: string, actor: string, repeated: boolean): string {
  const amount = formatMoney(expense.amount, group.currency);
  if (repeated) return `${expense.description} repeated: ${amount}`;
  if (expense.kind === 'expense') return `${actor} added ${expense.description}: ${amount}`;
  const [from, to] = [payerOf(expense), receiverOf(expense)];
  const payment = `${objectName(group, from, reader)} paid ${objectName(group, to, reader)} ${amount}`;
  return expense.createdBy === from ? payment : `${actor} recorded that ${payment}`;
}

function eventText(event: ExpenseEvent, expense: Expense, actor: string, currency: string): string {
  const name = expense.kind === 'payment' ? 'a payment' : expense.description;
  switch (event.kind) {
    case 'comment':
      return `${actor} on ${name}: ${event.text}`;
    case 'edit': {
      // "Today" may be wrong by the time it is read, so a new date is only mentioned.
      const changes = event.changes.map((change) =>
        change.field === 'date' ? { field: change.field } : change,
      );
      return `${actor} changed ${name}: ${changesText(changes, currency)}`;
    }
    case 'delete':
      return `${actor} deleted ${name} (${formatMoney(expense.amount, currency)})`;
    case 'confirm':
      return `${actor} got your ${formatMoney(expense.amount, currency)}`;
    case 'restore':
      return `${actor} brought back ${name} (${formatMoney(expense.amount, currency)})`;
  }
}

/** What one expense means for the person reading about it. */
function shareText(group: Group, expense: Expense, reader: string): string {
  const memberId = group.members.find((member) => member.userId === reader)?.id;
  const share = expense.shares.find((item) => item.memberId === memberId);
  if (!share) return 'You’re not part of this one.';
  const net = share.paid - share.owed;
  if (net === 0) return '';
  return `${net > 0 ? 'You get back' : 'You owe'} ${formatMoney(Math.abs(net), group.currency)}`;
}
