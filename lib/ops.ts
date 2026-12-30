import { z } from 'zod';
import { CATEGORY_IDS } from './categories.ts';
import { CURRENCIES, MAX_AMOUNT } from './money.ts';
import { type Group, REPEATS, SPLIT_METHODS, type User } from './types.ts';
import { UPI_PATTERN } from './upi.ts';

/** Every change to a group is one of these. They wait in the browser until the server has applied them. */

const id = z.uuid();
const name = z.string().trim().min(1).max(60);
const money = z.int().min(0).max(MAX_AMOUNT);
const base = { id, groupId: id, at: z.iso.datetime() };
const revision = { expenseId: id, baseRev: z.int().min(0) };

const item = z.object({
  name: z.string().trim().max(80),
  amount: money.min(1),
  memberIds: z.array(id).min(1).max(100),
});

const details = { name, icon: z.string().min(1).max(16) };

export const opSchema = z.discriminatedUnion('type', [
  z.object({
    ...base,
    ...details,
    type: z.literal('group.create'),
    currency: z.enum(CURRENCIES),
    memberId: id,
  }),
  z.object({ ...base, ...details, type: z.literal('group.update'), simplify: z.boolean() }),
  z.object({
    ...base,
    type: z.literal('group.setSplit'),
    split: z
      .object({
        method: z.enum(['percent', 'shares']),
        entries: z
          .array(z.object({ memberId: id, value: money }))
          .min(1)
          .max(100),
      })
      .nullable(),
  }),
  z.object({ ...base, type: z.literal('group.setBudget'), budget: money.min(1).nullable() }),
  z.object({ ...base, type: z.literal('group.archive'), archived: z.boolean() }),
  z.object({ ...base, type: z.literal('group.delete') }),
  z.object({ ...base, type: z.literal('group.resetInvite') }),
  z.object({
    ...base,
    type: z.literal('member.add'),
    memberId: id,
    name,
    userId: z.string().max(100).nullable(),
  }),
  z.object({ ...base, type: z.literal('member.rename'), memberId: id, name }),
  z.object({
    ...base,
    type: z.literal('member.setUpi'),
    memberId: id,
    upi: z.string().regex(UPI_PATTERN).nullable(),
  }),
  z.object({ ...base, type: z.literal('member.remove'), memberId: id }),
  z.object({
    ...base,
    ...revision,
    type: z.literal('expense.save'),
    kind: z.enum(['expense', 'payment']),
    description: z.string().trim().min(1).max(120),
    amount: money.min(1),
    category: z.enum(CATEGORY_IDS),
    date: z.iso.date(),
    note: z.string().trim().max(1000),
    method: z.enum(SPLIT_METHODS),
    /** Missing from changes made before repeating existed. */
    repeat: z.enum(REPEATS).nullable().default(null),
    items: z.array(item).min(1).max(100).nullable().default(null),
    spent: z
      .object({ currency: z.enum(CURRENCIES), amount: money.min(1), rate: z.number().positive() })
      .nullable()
      .default(null),
    payers: z.array(z.object({ memberId: id, value: money.min(1) })).max(100),
    entries: z.array(z.object({ memberId: id, value: z.int().min(-MAX_AMOUNT).max(MAX_AMOUNT) })).max(100),
  }),
  z.object({ ...base, ...revision, type: z.literal('expense.delete') }),
  z.object({ ...base, ...revision, type: z.literal('expense.restore') }),
  z.object({ ...base, ...revision, type: z.literal('payment.confirm') }),
  z.object({
    ...base,
    type: z.literal('comment.add'),
    expenseId: id,
    text: z.string().trim().min(1).max(500),
  }),
  z.object({ ...base, type: z.literal('comment.delete'), expenseId: id, commentId: id }),
]);

export type Op = z.infer<typeof opSchema>;
export type OpOf<Type extends Op['type']> = Extract<Op, { type: Type }>;

/** An op as the screens describe it. The store adds the ID and time. */
export type OpInput = { [Type in Op['type']]: Omit<OpOf<Type>, 'id' | 'at'> }[Op['type']];

export const syncRequestSchema = z.object({
  /** Whose changes these are, in case someone else has signed in on this browser since. */
  userId: z.string(),
  ops: z.array(z.unknown()).max(100),
  /** The version of each group the browser already has. */
  known: z.record(z.string(), z.int()),
});

export type OpResult = { id: string; error: string | null };

export type SyncResponse = {
  user: User;
  results: OpResult[];
  /** Every group the user is in. The rest should be forgotten. */
  groupIds: string[];
  /** Only the groups that differ from the known versions. */
  changed: Group[];
};
