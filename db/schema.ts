import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import type { Change, DefaultSplit, ExpenseEvent, Item, Repeat, Spent, SplitMethod } from '../lib/types.ts';

const money = (name: string) => bigint(name, { mode: 'number' });
const time = (name: string) => timestamp(name, { withTimezone: true, mode: 'string' });

const bytes = customType<{ data: Uint8Array }>({ dataType: () => 'bytea' });

/** Better Auth reads and writes these four itself, and expects these columns. */
const moment = (name: string) => timestamp(name, { withTimezone: true });
const madeAndChanged = {
  createdAt: moment('created_at').notNull().defaultNow(),
  updatedAt: moment('updated_at').notNull().defaultNow(),
};
const userId = () =>
  text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' });

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  imageUrl: text('image_url'),
  ...madeAndChanged,
});

export const sessions = pgTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    token: text('token').notNull().unique(),
    userId: userId(),
    expiresAt: moment('expires_at').notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    ...madeAndChanged,
  },
  (table) => [index('sessions_user').on(table.userId)],
);

/** Which Google account belongs to whom. */
export const accounts = pgTable(
  'accounts',
  {
    id: text('id').primaryKey(),
    providerId: text('provider_id').notNull(),
    accountId: text('account_id').notNull(),
    userId: userId(),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: moment('access_token_expires_at'),
    refreshTokenExpiresAt: moment('refresh_token_expires_at'),
    scope: text('scope'),
    password: text('password'),
    ...madeAndChanged,
  },
  (table) => [
    index('accounts_user').on(table.userId),
    uniqueIndex('accounts_provider').on(table.providerId, table.accountId),
  ],
);

/** Logins that have left for Google and are not back yet. */
export const verifications = pgTable(
  'verifications',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: moment('expires_at').notNull(),
    ...madeAndChanged,
  },
  (table) => [index('verifications_identifier').on(table.identifier)],
);

export const groups = pgTable('groups', {
  id: uuid('id').primaryKey(),
  name: text('name').notNull(),
  icon: text('icon').notNull(),
  currency: text('currency').notNull(),
  simplify: boolean('simplify').notNull(),
  defaultSplit: jsonb('default_split').$type<DefaultSplit>(),
  budget: money('budget'),
  ownerId: text('owner_id')
    .notNull()
    .references(() => users.id),
  inviteCode: text('invite_code').notNull().unique(),
  /** Goes up on every change to anything in the group, so browsers know when to fetch it again. */
  version: integer('version').notNull(),
  deletedAt: time('deleted_at'),
});

export const members = pgTable(
  'members',
  {
    id: uuid('id').primaryKey(),
    groupId: uuid('group_id')
      .notNull()
      .references(() => groups.id),
    /** Keeps the order people were added in. */
    position: integer('position').generatedAlwaysAsIdentity(),
    name: text('name').notNull(),
    userId: text('user_id').references(() => users.id),
    upi: text('upi'),
    removed: boolean('removed').notNull(),
    archived: boolean('archived').notNull().default(false),
  },
  (table) => [
    index('members_group').on(table.groupId),
    uniqueIndex('members_user_group').on(table.userId, table.groupId),
  ],
);

export const expenses = pgTable(
  'expenses',
  {
    id: uuid('id').primaryKey(),
    groupId: uuid('group_id')
      .notNull()
      .references(() => groups.id),
    kind: text('kind').$type<'expense' | 'payment'>().notNull(),
    description: text('description').notNull(),
    amount: money('amount').notNull(),
    category: text('category').notNull(),
    date: date('date', { mode: 'string' }).notNull(),
    note: text('note').notNull(),
    method: text('method').$type<SplitMethod>().notNull(),
    items: jsonb('items').$type<Item[]>(),
    spent: jsonb('spent').$type<Spent>(),
    repeat: text('repeat').$type<Repeat>(),
    repeatDay: integer('repeat_day').notNull().default(1),
    rev: integer('rev').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => members.id),
    createdAt: time('created_at').notNull(),
    updatedBy: uuid('updated_by')
      .notNull()
      .references(() => members.id),
    updatedAt: time('updated_at').notNull(),
    deleted: boolean('deleted').notNull(),
  },
  (table) => [index('expenses_group').on(table.groupId), check('amount_positive', sql`${table.amount} > 0`)],
);

export const expenseShares = pgTable(
  'expense_shares',
  {
    expenseId: uuid('expense_id')
      .notNull()
      .references(() => expenses.id, { onDelete: 'cascade' }),
    memberId: uuid('member_id')
      .notNull()
      .references(() => members.id),
    position: integer('position').notNull(),
    paid: money('paid').notNull(),
    owed: money('owed').notNull(),
    input: money('input'),
  },
  (table) => [
    primaryKey({ columns: [table.expenseId, table.memberId] }),
    check('share_not_negative', sql`${table.paid} >= 0 and ${table.owed} >= 0`),
  ],
);

/** Comments, and a record of every edit. */
export const expenseEvents = pgTable(
  'expense_events',
  {
    id: uuid('id').primaryKey(),
    expenseId: uuid('expense_id')
      .notNull()
      .references(() => expenses.id, { onDelete: 'cascade' }),
    memberId: uuid('member_id')
      .notNull()
      .references(() => members.id),
    at: time('at').notNull(),
    kind: text('kind').$type<ExpenseEvent['kind']>().notNull(),
    text: text('text'),
    changes: jsonb('changes').$type<Change[]>(),
  },
  (table) => [index('expense_events_expense').on(table.expenseId)],
);

/** Where notifications go: one address for each browser that turned them on. */
export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    endpoint: text('endpoint').primaryKey(),
    userId: userId(),
    /** The browser's own keys. Only it can read what is sent. */
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
  },
  (table) => [index('push_subscriptions_user').on(table.userId)],
);

/** The photo of a bill, for an expense that has one. */
export const billPhotos = pgTable('bill_photos', {
  expenseId: uuid('expense_id')
    .primaryKey()
    .references(() => expenses.id, { onDelete: 'cascade' }),
  /** New for every photo, so that browsers can keep each one for good. */
  id: uuid('id').notNull().unique(),
  jpeg: bytes('jpeg').notNull(),
});

/** The last time each person reminded each other person to pay. It keeps them to one a day. */
export const reminders = pgTable(
  'reminders',
  {
    fromUser: text('from_user')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    toUser: text('to_user')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    sentAt: moment('sent_at').notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.fromUser, table.toUser] })],
);

/** The picture someone chose instead of the one from Google. `users.image_url` points to it. */
export const pictures = pgTable('pictures', {
  userId: userId().primaryKey(),
  /** New for every picture, so that browsers can keep each one for good. */
  id: uuid('id').notNull().unique(),
  jpeg: bytes('jpeg').notNull(),
  /** The one from Google, for going back to it. */
  originalUrl: text('original_url'),
});

/** Changes already saved. A browser that never got the reply sends them again, and they are skipped. */
export const appliedOps = pgTable('applied_ops', {
  id: uuid('id').primaryKey(),
  appliedAt: time('applied_at').notNull().defaultNow(),
});
