'use client';

import { type FormEvent, useState } from 'react';
import { toast } from 'sonner';
import { splitInUse } from '@/lib/default-split';
import { leftToSplit, readEntries, type Typed, typedFrom } from '@/lib/form';
import { activeMembers, nameOf } from '@/lib/people';
import { RuleError } from '@/lib/split';
import type { DefaultSplit, Group } from '@/lib/types';
import { Button, fieldClass, Problem, Segmented } from './ui';
import { useSave } from './useSave';

type Method = 'equal' | DefaultSplit['method'];

const METHODS: { value: Method; label: string }[] = [
  { value: 'equal', label: 'Equally' },
  { value: 'percent', label: 'Percent' },
  { value: 'shares', label: 'Shares' },
];

const typedFor = ({ defaultSplit }: Group): Typed => (defaultSplit ? typedFrom(defaultSplit.entries, 2) : {});

/** How new expenses in this group start out split. Each one can still be split another way. */
export function DefaultSplitForm({ group, userId }: { group: Group; userId: string }) {
  const [method, setMethod] = useState<Method>(group.defaultSplit?.method ?? 'equal');
  const [typed, setTyped] = useState(() => typedFor(group));
  const { save, saving, error, setError } = useSave();
  const people = activeMembers(group);
  const ids = people.map(({ id }) => id);
  const outdated = Boolean(group.defaultSplit) && !splitInUse(group);
  const edited =
    method !== (group.defaultSplit?.method ?? 'equal') ||
    (method !== 'equal' && ids.some((id) => (typed[id] ?? '') !== (typedFor(group)[id] ?? '')));

  const read = () => (method === 'equal' ? [] : readEntries(method, ids, new Set(), typed, group.currency));
  let left: string | null = null;
  try {
    left = leftToSplit(method, 0, read(), group.currency);
  } catch (problem) {
    if (!(problem instanceof RuleError)) throw problem;
    left = problem.message;
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    let split: DefaultSplit | null = null;
    try {
      const values = new Map(read().map(({ memberId, value }) => [memberId, value]));
      const entries = ids.map((memberId) => ({ memberId, value: values.get(memberId) ?? 0 }));
      if (method !== 'equal') split = { method, entries };
    } catch (problem) {
      if (!(problem instanceof RuleError)) throw problem;
      return setError(problem.message);
    }
    if (!(await save({ type: 'group.setSplit', groupId: group.id, split }))) return undefined;
    setTyped(split ? typedFrom(split.entries, 2) : {});
    toast.success('Default split saved');
    return undefined;
  };

  return (
    <form noValidate onSubmit={(event) => void submit(event)}>
      <h3 className="font-medium">Default split</h3>
      <p className="mt-0.5 mb-2.5 text-sm text-pretty text-quiet">
        New expenses start like this. You can still change each one.
      </p>
      <Segmented
        label="Default split"
        options={METHODS}
        value={method}
        onChange={(next) => {
          setTyped(next === 'shares' ? Object.fromEntries(ids.map((id) => [id, '1'])) : {});
          setError(null);
          setMethod(next);
        }}
      />
      {method !== 'equal' && (
        <div className="mt-2">
          {people.map((member) => (
            <label key={member.id} className="flex min-h-13 items-center gap-3">
              <span className="min-w-0 flex-1 truncate">{nameOf(group, member.id, userId)}</span>
              <span aria-hidden className="text-sm text-quiet">
                {method === 'percent' ? '%' : '×'}
              </span>
              <input
                inputMode="decimal"
                autoComplete="off"
                placeholder="0"
                value={typed[member.id] ?? ''}
                onChange={(event) => {
                  setError(null);
                  setTyped({ ...typed, [member.id]: event.target.value });
                }}
                className={`${fieldClass} w-24! text-right tabular-nums`}
              />
            </label>
          ))}
          {left && (
            <p aria-live="polite" className="pt-1.5 text-right text-sm font-medium">
              {left}
            </p>
          )}
        </div>
      )}
      {outdated && (
        <p className="mt-2 text-sm text-pretty text-owe">
          Someone joined or left after this was saved, so new expenses are split equally for now. Check it and
          save it again.
        </p>
      )}
      {(edited || outdated) && (
        <Button look="primary" type="submit" disabled={saving} className="mt-3 w-full">
          Save split
        </Button>
      )}
      {error && (
        <div className="mt-2">
          <Problem>{error}</Problem>
        </div>
      )}
    </form>
  );
}
