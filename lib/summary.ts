import { totalSpent, transfers } from './balances.ts';
import type { Group } from './types.ts';

export type Summary = {
  total: number;
  /** The days of the first and the last expense. */
  from: string;
  to: string;
  /** What each person's part of the spending came to, largest first. */
  shares: { name: string; amount: number }[];
  /** Who still has to pay whom. */
  payments: { from: string; to: string; amount: number }[];
};

/** A trip in numbers, for the people who were on it. Null before anything was spent. */
export function summarize(group: Group): Summary | null {
  const spent = group.expenses.filter((expense) => !expense.deleted && expense.kind === 'expense');
  const days = spent.map(({ date }) => date).toSorted();
  const [from] = days;
  const to = days.at(-1);
  if (!from || !to) return null;

  const owed = new Map<string, number>();
  for (const { shares } of spent) {
    for (const share of shares) owed.set(share.memberId, (owed.get(share.memberId) ?? 0) + share.owed);
  }
  const names = new Map(group.members.map(({ id, name }) => [id, name]));
  const nameOf = (id: string) => names.get(id) ?? 'Someone';
  return {
    total: totalSpent(group),
    from,
    to,
    shares: group.members
      .map(({ id, name }) => ({ name, amount: owed.get(id) ?? 0 }))
      .filter(({ amount }) => amount > 0)
      .toSorted((a, b) => b.amount - a.amount),
    payments: transfers(group).map((item) => ({
      from: nameOf(item.from),
      to: nameOf(item.to),
      amount: item.amount,
    })),
  };
}
