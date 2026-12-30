'use client';

import { type FormEvent, useState } from 'react';
import { toast } from 'sonner';
import { currencyDigits, currencySymbol, parseDecimal, toDecimal } from '@/lib/money';
import type { OpInput } from '@/lib/ops';
import type { Group, Member } from '@/lib/types';
import { DefaultSplitForm } from './DefaultSplitForm';
import { DeletedExpenses } from './DeletedExpenses';
import { GroupFields } from './GroupFields';
import { People } from './People';
import { Button, Field, fieldClass, Problem } from './ui';
import { useSave } from './useSave';

type Props = { group: Group; groups: Group[]; me: Member; userId: string };

export function GroupSettings({ group, groups, me, userId }: Props) {
  const digits = currencyDigits(group.currency);
  const savedBudget = group.budget ? toDecimal(group.budget, digits) : '';
  const [name, setName] = useState(group.name);
  const [icon, setIcon] = useState(group.icon);
  /** Null until it is typed in, so that a budget a friend sets meanwhile isn't undone by saving a new name. */
  const [typedBudget, setTypedBudget] = useState<string | null>(null);
  const budgetText = typedBudget ?? savedBudget;
  const { save, saving, error, setError } = useSave();
  const renamed = name.trim() !== group.name || icon !== group.icon;
  const newBudget = budgetText.trim() !== savedBudget;
  const current = { type: 'group.update', groupId: group.id, name: group.name, icon: group.icon } as const;

  const saveDetails = async (event: FormEvent) => {
    event.preventDefault();
    const budget = budgetText.trim() ? parseDecimal(budgetText, digits) : null;
    if (budgetText.trim() && (budget === null || budget < 0)) {
      return setError('Enter the budget as a number, such as 50000.');
    }
    const changes: OpInput[] = [];
    if (renamed) changes.push({ ...current, name: name.trim(), icon, simplify: group.simplify });
    // Zero is no budget, the same as leaving it empty.
    if (newBudget) changes.push({ type: 'group.setBudget', groupId: group.id, budget: budget || null });
    if (!(await save(...changes))) return undefined;
    setTypedBudget(null);
    toast.success('Group updated');
    return undefined;
  };

  return (
    <div className="space-y-8">
      <People group={group} groups={groups} me={me} />

      <form onSubmit={(event) => void saveDetails(event)} className="space-y-5">
        <GroupFields name={name} onName={setName} icon={icon} onIcon={setIcon} />
        <Field label={`Budget in ${currencySymbol(group.currency)} (optional)`}>
          <input
            inputMode="decimal"
            autoComplete="off"
            placeholder="No budget"
            value={budgetText}
            onChange={(event) => setTypedBudget(event.target.value)}
            className={fieldClass}
          />
        </Field>
        {(renamed || newBudget) && (
          <Button look="primary" type="submit" disabled={saving} className="w-full">
            Save
          </Button>
        )}
        {error && <Problem>{error}</Problem>}
      </form>

      <DefaultSplitForm group={group} userId={userId} />

      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          aria-label="Simplify debts"
          checked={group.simplify}
          onChange={(event) => void save({ ...current, simplify: event.target.checked })}
          className="tick mt-0.5"
        />
        <span>
          <span className="font-medium">Simplify debts</span>
          <span className="block text-sm text-quiet">
            Combines debts so there are fewer payments. No one’s total changes.
          </span>
        </span>
      </label>

      <DeletedExpenses group={group} />
    </div>
  );
}
