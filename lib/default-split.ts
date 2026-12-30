import { activeMembers } from './people.ts';
import { RuleError, splitAmount } from './split.ts';
import type { DefaultSplit, Group } from './types.ts';

/** Throws RuleError if new expenses could not be split like this. */
export function checkDefaultSplit(group: Group, { method, entries }: DefaultSplit): void {
  const here = new Set(activeMembers(group).map(({ id }) => id));
  for (const { memberId } of entries) {
    // Deleted as it is found, so that being listed twice is refused too.
    if (!here.delete(memberId)) throw new RuleError('The people in this group have changed. Try again.');
  }
  splitAmount(1, method, entries);
}

/**
 * The group's own split, or null for an equal one. When someone has joined or left since it was saved,
 * nobody has said what they should pay, so new expenses are split equally until it is saved again.
 */
export function splitInUse(group: Group): DefaultSplit | null {
  const split = group.defaultSplit;
  if (!split) return null;
  const here = new Set(activeMembers(group).map(({ id }) => id));
  const listed = new Set(split.entries.map(({ memberId }) => memberId));
  const nobodyJoined = [...here].every((id) => listed.has(id));
  const nobodyLeft = split.entries.every(({ memberId, value }) => value === 0 || here.has(memberId));
  return nobodyJoined && nobodyLeft ? split : null;
}
