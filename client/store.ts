import { deleteDB } from 'idb';
import { useSyncExternalStore } from 'react';
import { applyOp } from '@/lib/apply';
import { USER_KEY } from '@/lib/brand';
import type { Op, OpInput, SyncResponse } from '@/lib/ops';
import { RuleError } from '@/lib/split';
import type { Group, User } from '@/lib/types';
import { ApiError, callApi, explain } from './api';
import { databaseName, type LocalDb, openLocal, type Pending, readLocal } from './local-db';
import { count, eventOf } from './usage';

/**
 * What the screens show is always the last copy from the server with the waiting changes applied on
 * top. Both parts are kept in IndexedDB, so they survive a reload with no internet.
 */
type State = {
  user: User | null;
  /** Null until the first copy has arrived. */
  groups: Group[] | null;
  pending: Pending[];
  syncError: string | null;
  /** The server has confirmed who this is, so changes can be sent. */
  signedIn: boolean;
  /** The server has answered since the app opened, so what isn't here doesn't exist. */
  upToDate: boolean;
};

const EMPTY: State = {
  user: null,
  groups: null,
  pending: [],
  syncError: null,
  signedIn: false,
  upToDate: false,
};
const MAX_OPS_PER_SYNC = 100;

let state = EMPTY;
let local: LocalDb | null = null;
/** Whose data `local` is. Known before their name is. */
let openId: string | null = null;
const listeners = new Set<() => void>();
const otherTabs = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('paisaw');

function setState(update: Partial<State>): void {
  state = { ...state, ...update };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Something isn't here, but may be about to arrive: a notification opens expenses this device hasn't seen. */
export const mayArrive = ({ upToDate, syncError }: State): boolean =>
  !upToDate && !syncError && navigator.onLine;

export function useStore(): State {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => EMPTY,
  );
}

function withPending(saved: Group[], pending: Pending[], user: User): Group[] {
  const groups = new Map(saved.map((group) => [group.id, group]));
  for (const { op, error } of pending) {
    if (error) continue;
    try {
      const next = applyOp(groups.get(op.groupId) ?? null, op, user, op.at);
      if (next) groups.set(op.groupId, next);
      else groups.delete(op.groupId);
    } catch (problem) {
      // The group changed underneath this one. The server will refuse it and say why.
      if (!(problem instanceof RuleError)) throw problem;
    }
  }
  return [...groups.values()];
}

async function refresh(): Promise<void> {
  const { user } = state;
  if (!local || !user) return;
  const { groups, pending } = await readLocal(local);
  setState({ groups: withPending(groups, pending, user), pending });
}

function readSavedUser(): User | null {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY) ?? 'null') as User | null;
  } catch {
    return null;
  }
}

let opening: Promise<void> = Promise.resolve();

/**
 * Shows what this device already has. With no userId, uses whoever was signed in last. Calls run in
 * order, so a slow first one can't put the last person's data over the current person's.
 */
export function openStore(userId?: string): Promise<void> {
  opening = opening.catch(() => {}).then(() => open(userId));
  return opening;
}

async function open(userId?: string): Promise<void> {
  const saved = readSavedUser();
  const id = userId ?? saved?.id;
  if (!id || openId === id) return;
  local?.close();
  local = await openLocal(id);
  openId = id;
  if (saved?.id === id) {
    setState({ ...EMPTY, user: saved });
    await refresh();
  } else {
    setState(EMPTY);
  }
}

/** Called once the login is confirmed. */
export async function connect(userId: string): Promise<void> {
  await openStore(userId);
  setState({ signedIn: true });
  await sync();
}

/**
 * Makes changes, all or none of them. They show at once and are sent when possible. Throws RuleError if
 * one isn't allowed.
 */
export async function change(...inputs: OpInput[]): Promise<void> {
  const { user, groups } = state;
  if (!local || !user) throw new RuleError('Your groups are still loading.');
  const now = Date.now();
  const current = new Map(groups?.map((group) => [group.id, group]));
  const ops = inputs.map((input, index) => {
    // A millisecond apart, so that things added together keep their order.
    const op = { ...input, id: crypto.randomUUID(), at: new Date(now + index).toISOString() } as Op;
    const next = applyOp(current.get(op.groupId) ?? null, op, user, op.at);
    if (next) current.set(op.groupId, next);
    else current.delete(op.groupId);
    return op;
  });
  const tx = local.transaction('pending', 'readwrite');
  await Promise.all([...ops.map((op) => tx.store.add({ op, error: null })), tx.done]);
  await refresh();
  otherTabs?.postMessage('changed');
  void sync();
  // Once for each kind of change, so that importing a file doesn't count as hundreds.
  for (const event of new Set(ops.map(eventOf))) count(event);
}

/** Removes a change the server refused. */
export async function discard(seq: number): Promise<void> {
  await local?.delete('pending', seq);
  await refresh();
  otherTabs?.postMessage('changed');
}

let running: Promise<void> | null = null;
let again = false;

/** Sends waiting changes and fetches what is new. Calls made while one is running share the next run. */
export function sync(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      // Only one tab sends at a time.
      await navigator.locks.request('paisaw-sync', syncOnce);
    } while (again);
  })().finally(() => {
    running = null;
  });
  return running;
}

async function syncOnce(): Promise<void> {
  const db = local;
  const userId = openId;
  if (!db || !userId || !state.signedIn || !navigator.onLine) return;
  const { groups, pending } = await readLocal(db);
  const waiting = pending.filter((item) => !item.error);
  const sending = waiting.slice(0, MAX_OPS_PER_SYNC);

  let reply: SyncResponse;
  try {
    reply = await callApi<SyncResponse>('/api/sync', {
      userId,
      ops: sending.map((item) => item.op),
      known: Object.fromEntries(groups.map((group) => [group.id, group.version])),
    });
  } catch (error) {
    // The login has run out. The app checks it again and asks for a new one.
    if (error instanceof ApiError && error.status === 401) setState({ signedIn: false });
    setState({ syncError: explain(error) });
    return;
  }
  // Someone else signed in while this was on its way.
  if (db !== local) return;

  const tx = db.transaction(['groups', 'pending'], 'readwrite');
  const errors = new Map(reply.results.map((result) => [result.id, result.error]));
  const keep = new Set(reply.groupIds);
  await Promise.all([
    ...sending.map(({ seq, op }) => {
      const error = errors.get(op.id);
      if (error === undefined) return undefined;
      return error
        ? tx.objectStore('pending').put({ op, error }, seq)
        : tx.objectStore('pending').delete(seq);
    }),
    ...groups
      .filter((group) => !keep.has(group.id))
      .map((group) => tx.objectStore('groups').delete(group.id)),
    ...reply.changed.map((group) => tx.objectStore('groups').put(group)),
    tx.done,
  ]);

  localStorage.setItem(USER_KEY, JSON.stringify(reply.user));
  const nothingNew = state.groups && sending.length === 0 && reply.changed.length === 0;
  const nothingGone = groups.every((group) => keep.has(group.id));
  setState({ user: reply.user, syncError: null });
  if (!nothingNew || !nothingGone) {
    await refresh();
    otherTabs?.postMessage('changed');
  }
  if (!state.upToDate) setState({ upToDate: true });
  if (waiting.length > sending.length) again = true;
}

/** Forgets everything on this device, for signing out. */
export async function eraseLocal(): Promise<void> {
  const id = openId;
  local?.close();
  local = null;
  openId = null;
  localStorage.removeItem(USER_KEY);
  if (id) await deleteDB(databaseName(id));
  setState(EMPTY);
}

otherTabs?.addEventListener('message', () => void refresh());
