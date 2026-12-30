'use client';

import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { closeSheet } from '@/client/navigate';
import { type Draft, newDraft } from '@/lib/draft';
import { splitInUse } from '@/lib/default-split';
import { activeMembers, findMe } from '@/lib/people';
import type { Group, Repeat } from '@/lib/types';
import { ExpenseForm } from './ExpenseForm';
import { useToday } from './useToday';

type Props = {
  groups: Group[];
  group: Group;
  userId: string;
  canSwitch: boolean;
  inCard?: boolean;
  repeat?: Repeat;
};

/** A new expense. From the home screen you can also choose which group it goes in. */
export function AddExpense({ groups, group: first, userId, canSwitch, inCard = false, repeat }: Props) {
  const [groupId, setGroupId] = useState(first.id);
  const [kept, setKept] = useState<Partial<Draft>>({});
  const [added, setAdded] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const group = groups.find((item) => item.id === groupId) ?? first;
  const me = findMe(group, userId)?.id ?? '';
  const people = activeMembers(group).map((member) => member.id);

  // Ready for the next one straight away.
  useEffect(() => {
    if (added > 0) box.current?.querySelector<HTMLElement>('[data-focus]')?.focus();
  }, [added]);

  const day = useToday();
  // The one on the page stays open for days, so it starts again when the people, their split or the date change.
  const split = splitInUse(group);
  const version = inCard ? `${added} ${day} ${people.join(' ')} ${JSON.stringify(split)}` : '';

  return (
    <div ref={box} className="fill">
      <ExpenseForm
        key={`${group.id} ${version}`}
        inCard={inCard}
        group={group}
        userId={userId}
        draft={{ ...newDraft(me, people, split), repeat: repeat ?? null, ...kept }}
        switcher={
          canSwitch && groups.length > 1
            ? {
                groups,
                onSwitch: (id, typed) => {
                  setKept(typed);
                  setGroupId(id);
                },
              }
            : undefined
        }
        onSaved={() => {
          if (inCard) {
            setKept({});
            setAdded(added + 1);
          } else closeSheet();
          toast.success(canSwitch ? `Added to ${group.name}` : 'Expense added');
        }}
      />
    </div>
  );
}
