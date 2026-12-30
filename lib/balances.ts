import type { Expense, Group } from './types.ts';

export type Transfer = { from: string; to: string; amount: number };

type Balance = { memberId: string; amount: number };

const active = (group: Group) => group.expenses.filter((expense) => !expense.deleted);

/** Paid minus owed for every member. Positive means the others owe them. Always adds up to zero. */
export function netBalances(group: Group): Map<string, number> {
  const net = new Map(group.members.map((member) => [member.id, 0]));
  for (const expense of active(group)) {
    for (const share of expense.shares) {
      net.set(share.memberId, (net.get(share.memberId) ?? 0) + share.paid - share.owed);
    }
  }
  return net;
}

/** Turns balances into payments: equal pairs first, then the largest debtor pays the largest creditor. */
function settle(balances: Balance[]): Transfer[] {
  const creditors = balances.filter((balance) => balance.amount > 0).map((balance) => ({ ...balance }));
  const debtors = balances
    .filter((balance) => balance.amount < 0)
    .map((balance) => ({ memberId: balance.memberId, amount: -balance.amount }));
  const payments: Transfer[] = [];

  const pay = (debtor: Balance, creditor: Balance) => {
    const amount = Math.min(debtor.amount, creditor.amount);
    payments.push({ from: debtor.memberId, to: creditor.memberId, amount });
    debtor.amount -= amount;
    creditor.amount -= amount;
  };
  const largest = (list: Balance[]) =>
    list.reduce<Balance | null>((best, item) => (item.amount > (best?.amount ?? 0) ? item : best), null);

  for (const debtor of debtors) {
    const match = creditors.find((creditor) => creditor.amount === debtor.amount);
    if (match && debtor.amount > 0) pay(debtor, match);
  }
  for (;;) {
    const debtor = largest(debtors);
    const creditor = largest(creditors);
    if (!debtor || !creditor) return payments;
    pay(debtor, creditor);
  }
}

/** Who owes whom from each expense, with debts in opposite directions cancelled out. */
function directDebts(expenses: Expense[]): Transfer[] {
  const debts = new Map<string, Transfer>();
  for (const expense of expenses) {
    const balances = expense.shares.map((share) => ({
      memberId: share.memberId,
      amount: share.paid - share.owed,
    }));
    for (const { from, to, amount } of settle(balances)) {
      const reverse = debts.get(`${to}>${from}`);
      if (reverse) {
        reverse.amount -= amount;
        continue;
      }
      const debt = debts.get(`${from}>${to}`) ?? { from, to, amount: 0 };
      debt.amount += amount;
      debts.set(`${from}>${to}`, debt);
    }
  }
  return [...debts.values()]
    .filter((debt) => debt.amount !== 0)
    .map((debt) => (debt.amount > 0 ? { ...debt } : { from: debt.to, to: debt.from, amount: -debt.amount }));
}

/** The payments that would settle the group. */
export function transfers(group: Group): Transfer[] {
  const list = group.simplify
    ? settle([...netBalances(group)].map(([memberId, amount]) => ({ memberId, amount })))
    : directDebts(active(group));
  return list.toSorted((a, b) => b.amount - a.amount);
}

/** Everything the group spent. Payments between people are not spending. */
export const totalSpent = (group: Group): number =>
  active(group).reduce((sum, { kind, amount }) => (kind === 'payment' ? sum : sum + amount), 0);

/** Spending by category, largest first. Payments between people are not spending. */
export function categoryTotals(group: Group, memberId: string | null) {
  const totals = new Map<string, { total: number; mine: number }>();
  for (const expense of active(group)) {
    if (expense.kind === 'payment') continue;
    const row = totals.get(expense.category) ?? { total: 0, mine: 0 };
    row.total += expense.amount;
    row.mine += expense.shares.find((share) => share.memberId === memberId)?.owed ?? 0;
    totals.set(expense.category, row);
  }
  return [...totals].map(([category, row]) => ({ category, ...row })).toSorted((a, b) => b.total - a.total);
}
