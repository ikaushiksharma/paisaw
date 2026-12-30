'use client';

import { type FormEvent, useMemo, useRef, useState } from 'react';
import { suggestCategory } from '@/lib/categories';
import type { Draft } from '@/lib/draft';
import {
  hasTicks,
  type Line,
  linesFrom,
  linesTotal,
  newLine,
  readEntries,
  readLines,
  readPayers,
  type Typed,
  typedFrom,
  typedSplit,
} from '@/lib/form';
import { currencyDigits, toDecimal } from '@/lib/money';
import { suggestItems, type Suggestion } from '@/lib/overview';
import type { OpOf } from '@/lib/ops';
import { findMe } from '@/lib/people';
import type { Receipt } from '@/lib/receipt';
import { buildShares, itemEntries, RuleError } from '@/lib/split';
import type { Group, Share, SplitMethod } from '@/lib/types';
import { MainFields } from './MainFields';
import { type Extra, MoreOptions } from './MoreOptions';
import { SEVERAL } from './PayerPicker';
import { GroupTile } from './icons';
import { Button, FormActions, Money, selectClass } from './ui';
import { useAmount } from './useAmount';
import { useSave } from './useSave';

type Props = {
  group: Group;
  userId: string;
  draft: Draft;
  editing?: boolean;
  /** Lets a new expense go in another group. What has been typed so far moves with it. */
  switcher?: { groups: Group[]; onSwitch: (groupId: string, typed: Partial<Draft>) => void };
  /** On the page itself, where the button isn't pinned to the bottom. */
  inCard?: boolean;
  onSaved: () => void;
};

type FieldErrors = { amount?: string; item?: string };

/**
 * Only the amount and the item are needed. Who paid, the split, and the rest start with sensible
 * answers and stay folded away until someone wants to change them.
 */
export function ExpenseForm({
  group,
  userId,
  draft,
  editing = false,
  switcher,
  inCard = false,
  onSaved,
}: Props) {
  // The form keeps the version it opened with. If a friend changes the expense meanwhile, saving is
  // refused instead of overwriting theirs.
  const [start] = useState(draft);
  const { currency } = group;
  const digits = currencyDigits(currency);
  const { save, saving, error, setError } = useSave();
  const amountRef = useRef<HTMLInputElement>(null);
  const itemRef = useRef<HTMLInputElement>(null);

  const [description, setDescription] = useState(start.description);
  const money = useAmount(start, currency);
  const [date, setDate] = useState(start.date);
  const [note, setNote] = useState(start.note);
  const [repeat, setRepeat] = useState(start.repeat);
  const [chosenCategory, setChosenCategory] = useState(start.category);
  const [payer, setPayer] = useState(
    start.payers.length === 1 ? (start.payers[0]?.memberId ?? SEVERAL) : SEVERAL,
  );
  const [paidTyped, setPaidTyped] = useState<Typed>(typedFrom(start.payers, digits));
  const [method, setMethod] = useState(start.method);
  const [included, setIncluded] = useState(new Set(start.entries.map((entry) => entry.memberId)));
  const [typed, setTyped] = useState<Typed>(typedSplit(start, currency));
  const [lines, setLines] = useState<Line[]>(linesFrom(start.items ?? [], money.currency));
  const [open, setOpen] = useState<Extra | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const people = useMemo(() => {
    const onExpense = new Set([...start.payers, ...start.entries].map((entry) => entry.memberId));
    return group.members.filter((member) => !member.removed || onExpense.has(member.id));
  }, [group.members, start]);
  const ids = people.map((member) => member.id);
  const suggestions = useMemo(() => (editing ? [] : suggestItems(group)), [editing, group]);
  const category = chosenCategory ?? suggestCategory(description) ?? 'other';
  // With the bill typed line by line, its total can be left out.
  const billed = method === 'items' && !money.text.trim() ? linesTotal(lines, money.currency) : money.typed;
  const amount = money.toGroup(billed);
  const everyone = people.filter((member) => !member.removed).map((member) => member.id);

  const payers = () =>
    payer === SEVERAL ? readPayers(ids, paidTyped, currency) : [{ memberId: payer, value: amount }];
  const items = () => (method === 'items' ? readLines(lines, money.currency) : null);
  const entries = () =>
    method === 'items'
      ? itemEntries(amount, readLines(lines, money.currency))
      : readEntries(method, ids, included, typed, currency);

  const changeMethod = (next: SplitMethod) => {
    // Amounts, percentages and shares mean different things, so what was typed doesn't carry over.
    setTyped(next === 'shares' ? Object.fromEntries(ids.map((id) => [id, '1'])) : {});
    if (hasTicks(next) && !hasTicks(method)) setIncluded(new Set(ids));
    if (next === 'items' && lines.length === 0) setLines([newLine(everyone)]);
    setMethod(next);
  };

  const useReceipt = ({ total, items: found }: Receipt) => {
    if (total !== null) money.setText(toDecimal(total, money.digits));
    setFieldErrors((errors) => ({ ...errors, amount: undefined }));
    setError(null);
    if (found.length === 0) return;
    setLines(
      found.map((item) =>
        newLine(everyone, item.name, item.amount === null ? '' : toDecimal(item.amount, money.digits)),
      ),
    );
    setMethod('items');
    setOpen('split');
  };

  const useSuggestion = (item: Suggestion) => {
    setDescription(item.description);
    setChosenCategory(item.category);
    setFieldErrors((errors) => ({ ...errors, item: undefined }));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const missing: FieldErrors = {
      ...(amount <= 0 && {
        amount: amountProblem(money.text, money.typed > 0 && amount <= 0),
      }),
      ...(!description.trim() && { item: 'Say what it was for.' }),
    };
    setFieldErrors(missing);
    if (missing.amount) return amountRef.current?.focus();
    if (missing.item) return itemRef.current?.focus();

    let part: Extra = 'payer';
    try {
      const paid = payers();
      const paidTotal = paid.reduce((sum, item) => sum + item.value, 0);
      if (paidTotal === amount) part = 'split';
      const split = entries();
      buildShares(amount, method, paid, split);
      const done = await save({
        type: 'expense.save',
        groupId: group.id,
        expenseId: start.expenseId,
        baseRev: start.baseRev,
        kind: 'expense',
        description: description.trim(),
        amount,
        category,
        date,
        note: note.trim(),
        method,
        repeat,
        items: items(),
        spent: money.spent && ({ ...money.spent, amount: billed } as OpOf<'expense.save'>['spent']),
        payers: paid,
        entries: split,
      });
      if (done) onSaved();
    } catch (problem) {
      if (!(problem instanceof RuleError)) throw problem;
      setOpen(part);
      setError(problem.message);
    }
    return undefined;
  };

  let shares: Share[] = [];
  try {
    if (amount > 0) shares = buildShares(amount, method, payers(), entries());
  } catch (problem) {
    if (!(problem instanceof RuleError)) throw problem;
  }

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="fill space-y-4">
      {switcher && (
        <GroupSwitch
          group={group}
          groups={switcher.groups}
          onChange={(id) =>
            switcher.onSwitch(id, {
              amount: money.typed || null,
              // The rate is looked up again, as the other group can be in another currency.
              spent: money.spent && { ...money.spent, rate: 0 },
              description,
              category: chosenCategory,
            })
          }
        />
      )}
      <MainFields
        amountRef={amountRef}
        itemRef={itemRef}
        groupCurrency={currency}
        money={money}
        amount={amount}
        billed={billed}
        onReceipt={useReceipt}
        onScanError={setError}
        description={description}
        onDescription={setDescription}
        category={category}
        errors={fieldErrors}
        suggestions={suggestions}
        onSuggestion={useSuggestion}
        startHere={!editing}
      />
      <MoreOptions
        group={group}
        userId={userId}
        people={people}
        amount={amount}
        open={open}
        onOpen={setOpen}
        payer={payer}
        onPayer={setPayer}
        paidTyped={paidTyped}
        onPaidTyped={setPaidTyped}
        method={method}
        onMethod={changeMethod}
        included={included}
        onIncluded={setIncluded}
        typed={typed}
        onTyped={setTyped}
        lines={lines}
        onLines={setLines}
        billed={billed}
        billCurrency={money.currency}
        date={date}
        onDate={setDate}
        repeat={repeat}
        onRepeat={setRepeat}
        category={category}
        onCategory={setChosenCategory}
        note={note}
        onNote={setNote}
      />
      <FormActions
        inCard={inCard}
        error={error}
        note={<Outcome shares={shares} me={findMe(group, userId)?.id} currency={currency} />}
      >
        <Button look="primary" type="submit" disabled={saving} size="large" className="flex-1">
          {editing ? 'Save changes' : 'Add expense'}
        </Button>
      </FormActions>
    </form>
  );
}

function amountProblem(text: string, noRate: boolean): string {
  if (noRate) return 'Enter the exchange rate.';
  return text.trim() ? 'Enter a number, such as 250.' : 'Enter the amount.';
}

/** What the expense will do to your balance, before it is saved. */
function Outcome({ shares, me, currency }: { shares: Share[]; me: string | undefined; currency: string }) {
  if (shares.length === 0) return null;
  const mine = shares.find((share) => share.memberId === me);
  const net = mine ? mine.paid - mine.owed : 0;
  if (net === 0) return 'This won’t change your balance.';
  return (
    <>
      {net > 0 ? 'You’ll get back ' : 'You’ll owe '}
      <Money amount={Math.abs(net)} currency={currency} className="font-medium text-ink" />
    </>
  );
}

type GroupSwitchProps = { group: Group; groups: Group[]; onChange: (groupId: string) => void };

function GroupSwitch({ group, groups, onChange }: GroupSwitchProps) {
  return (
    <label className="flex items-center gap-3">
      <GroupTile icon={group.icon} />
      <span className="sr-only">Group</span>
      <select
        value={group.id}
        onChange={(event) => onChange(event.target.value)}
        className={`${selectClass} font-medium`}
      >
        {groups.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
        ))}
      </select>
    </label>
  );
}
