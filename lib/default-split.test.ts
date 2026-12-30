import assert from 'node:assert/strict';
import { test } from 'node:test';
import { splitInUse } from './default-split.ts';
import { newDraft } from './draft.ts';
import type { DefaultSplit, Group, Member } from './types.ts';

const member = (id: string, removed = false): Member => ({
  id,
  name: id,
  userId: null,
  imageUrl: null,
  upi: null,
  removed,
  archived: false,
});
const flat = (members: Member[], defaultSplit: DefaultSplit | null): Group => ({
  id: 'g',
  name: 'Flat',
  icon: '🏠',
  currency: 'INR',
  simplify: true,
  defaultSplit,
  budget: null,
  ownerId: 'a',
  inviteCode: null,
  version: 1,
  members,
  expenses: [],
});
const rent: DefaultSplit = {
  method: 'percent',
  entries: [
    { memberId: 'a', value: 60_00 },
    { memberId: 'b', value: 40_00 },
    { memberId: 'c', value: 0 },
  ],
};
const [a, b, c] = [member('a'), member('b'), member('c')];

test('a new expense starts with the group’s split, without those who pay nothing', () => {
  const split = splitInUse(flat([a, b, c], rent));
  const draft = newDraft('a', ['a', 'b', 'c'], split);
  assert.deepEqual([draft.method, draft.entries], ['percent', rent.entries.slice(0, 2)]);
});

test('it is set aside when someone joins or leaves, and equal without one', () => {
  assert.equal(splitInUse(flat([a, b, c, member('d')], rent)), null, 'd has no share yet');
  assert.equal(splitInUse(flat([a, member('b', true), c], rent)), null, 'b’s 40% is gone');
  assert.equal(splitInUse(flat([a, b, member('c', true)], rent)), rent, 'c paid nothing anyway');
  const draft = newDraft('a', ['a', 'b'], splitInUse(flat([a, b], null)));
  assert.deepEqual(
    [draft.method, draft.entries],
    [
      'equal',
      [
        { memberId: 'a', value: 1 },
        { memberId: 'b', value: 1 },
      ],
    ],
  );
});
