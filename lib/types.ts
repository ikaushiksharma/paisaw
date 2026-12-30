/** All money is in whole minor units (paise). Percentages and share ratios are in hundredths. */

export const SPLIT_METHODS = ['equal', 'exact', 'percent', 'shares', 'adjust', 'items'] as const;
export type SplitMethod = (typeof SPLIT_METHODS)[number];

/** How often an expense adds itself again. */
export const REPEATS = ['week', 'month'] as const;
export type Repeat = (typeof REPEATS)[number];

export type Share = {
  memberId: string;
  paid: number;
  owed: number;
  /** What was typed for this person, or null if they only paid. */
  input: number | null;
};

/** One line of a bill, shared equally by the people on it. In the currency the bill was in. */
export type Item = { name: string; amount: number; memberIds: string[] };

/** What was really paid, when it was in another currency than the group's. */
export type Spent = { currency: string; amount: number; rate: number };

export type Change = {
  field: 'description' | 'amount' | 'date' | 'category' | 'note' | 'payers' | 'split' | 'repeat';
  /** Only for the fields that read well as "from this to that". */
  from?: string | number;
  to?: string | number;
};

/** Something that happened to an expense after it was added. The ID is that of the change that made it. */
export type ExpenseEvent = { id: string; memberId: string; at: string } & (
  | { kind: 'comment'; text: string }
  | { kind: 'edit'; changes: Change[] }
  | { kind: 'delete' | 'restore' | 'confirm' }
);

export type Expense = {
  id: string;
  kind: 'expense' | 'payment';
  description: string;
  amount: number;
  category: string;
  /** Calendar day, YYYY-MM-DD. */
  date: string;
  note: string;
  method: SplitMethod;
  shares: Share[];
  /** The bill, line by line, when it was split that way. */
  items: Item[] | null;
  spent: Spent | null;
  /** The photo of the bill, if someone attached one. It is kept on the server only. */
  photoId: string | null;
  /** Oldest first. */
  events: ExpenseEvent[];
  /** Set only on the newest expense of a series. */
  repeat: Repeat | null;
  /** The day of the month the series started on. */
  repeatDay: number;
  /** Goes up by one on every change, so an edit made against an old copy can be refused. */
  rev: number;
  createdBy: string;
  createdAt: string;
  updatedBy: string;
  updatedAt: string;
  deleted: boolean;
};

export type Member = {
  id: string;
  name: string;
  userId: string | null;
  imageUrl: string | null;
  /** Where to pay them. Once they have joined, only they can change it. */
  upi: string | null;
  removed: boolean;
  /** They moved the group out of their own lists. It changes nothing for anyone else. */
  archived: boolean;
};

/**
 * How new expenses start out split. Everyone who was in the group when it was saved is listed, with 0 for
 * those left out, so that it shows when people have joined or left since.
 */
export type DefaultSplit = {
  method: 'percent' | 'shares';
  entries: { memberId: string; value: number }[];
};

export type Group = {
  id: string;
  name: string;
  icon: string;
  currency: string;
  simplify: boolean;
  /** Null for an equal split. */
  defaultSplit: DefaultSplit | null;
  /** What the group means to spend at most, if it has set that. */
  budget: number | null;
  ownerId: string;
  /** Null until the server has created the group. */
  inviteCode: string | null;
  version: number;
  members: Member[];
  expenses: Expense[];
};

export type User = { id: string; name: string; imageUrl: string | null };

export type Invite = {
  groupId: string;
  name: string;
  icon: string;
  joined: boolean;
  unclaimed: { id: string; name: string }[];
};
