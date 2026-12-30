'use client';

import { ArrowLeftRight, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { toast } from 'sonner';
import { closeSheet } from '@/client/navigate';
import { transfers } from '@/lib/balances';
import { today } from '@/lib/dates';
import { paymentOp } from '@/lib/draft';
import { currencyDigits, parseDecimal, toDecimal } from '@/lib/money';
import { payerOf, receiverOf } from '@/lib/payments';
import { findMe, nameOf } from '@/lib/people';
import type { Expense, Group, Member } from '@/lib/types';
import { findUpi, upiLink } from '@/lib/upi';
import { AmountInput } from './AmountInput';
import { Avatar } from './icons';
import { Arrived } from './Arrived';
import { PayByUpi } from './PayByUpi';
import { Button, buttonClass, Field, fieldClass, FormActions, IconButton, selectClass } from './ui';
import { useSave } from './useSave';

type Props = { groups: Group[]; group: Group; userId: string; from?: string; to?: string; payment?: Expense };

/** The payment to suggest: the pair asked for, else one of yours, else the largest in the group. */
function suggest(group: Group, userId: string, from?: string, to?: string) {
  const plan = transfers(group);
  if (from && to) {
    return plan.find((item) => item.from === from && item.to === to) ?? { from, to, amount: 0 };
  }
  const me = findMe(group, userId)?.id;
  return plan.find((item) => item.from === me) ?? plan.find((item) => item.to === me) ?? plan[0];
}

export function SettleForm({ groups, group, userId, from, to, payment }: Props) {
  const digits = currencyDigits(group.currency);
  const [expenseId] = useState(() => payment?.id ?? crypto.randomUUID());
  // As it was when this opened. If a friend changes it meanwhile, saving is refused.
  const [before] = useState(payment);
  const baseRev = before?.rev ?? 0;
  const [start] = useState(() =>
    payment
      ? {
          from: payerOf(payment),
          to: receiverOf(payment),
          amount: payment.amount,
        }
      : suggest(group, userId, from, to),
  );
  const people = group.members.filter(
    (member) => !member.removed || member.id === start?.from || member.id === start?.to,
  );
  const [payer, setPayer] = useState(start?.from ?? people[0]?.id ?? '');
  const [receiver, setReceiver] = useState(start?.to ?? people[1]?.id ?? '');
  const [amountText, setAmountText] = useState(start?.amount ? toDecimal(start.amount, digits) : '');
  const [date, setDate] = useState(payment?.date ?? today());
  const { save, saving, error, setError } = useSave();
  const [openedUpi, setOpenedUpi] = useState(false);
  const choices = { group, userId, people };

  const receiving = people.find((member) => member.id === receiver);
  const iPay = payer === findMe(group, userId)?.id && payer !== receiver;
  const byUpi = !payment && iPay && group.currency === 'INR' && receiving;
  const upi = byUpi ? findUpi(groups, receiving) : null;
  const paise = parseDecimal(amountText, digits) ?? 0;
  const link =
    byUpi && upi && paise > 0 ? upiLink({ upi, name: receiving.name, paise, note: group.name }) : null;
  const onPhone = window.matchMedia('(pointer: coarse)').matches;
  const payHere = link && onPhone && !openedUpi;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const amount = parseDecimal(amountText, digits) ?? 0;
    if (amount <= 0) return setError('Enter the amount.');
    if (payer === receiver) return setError('Choose two different people.');
    const done = await save(
      paymentOp({ groupId: group.id, expenseId, from: payer, to: receiver, amount, date }, before),
    );
    if (!done) return undefined;
    closeSheet();
    if (!payment) toast.success('Payment recorded');
    return undefined;
  };

  const remove = async () => {
    const target = { groupId: group.id, expenseId };
    if (!(await save({ type: 'expense.delete', ...target, baseRev }))) return;
    closeSheet();
    toast('Payment deleted', {
      action: {
        label: 'Undo',
        onClick: () => void save({ type: 'expense.restore', ...target, baseRev: baseRev + 1 }),
      },
    });
  };

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="fill space-y-5">
      {payment && <Arrived group={group} userId={userId} payment={payment} />}
      {!start && <p className="text-quiet">Everyone is settled up, but you can still record a payment.</p>}
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-1.5">
        <PersonSelect label="Who paid" value={payer} onChange={setPayer} {...choices} />
        <IconButton
          label="Swap the two people"
          onClick={() => {
            setPayer(receiver);
            setReceiver(payer);
          }}
        >
          <ArrowLeftRight className="size-5" />
        </IconButton>
        <PersonSelect label="Who got it" value={receiver} onChange={setReceiver} {...choices} />
      </div>
      <div className="rounded-3xl bg-sunken px-4 pt-5 pb-3 text-center">
        <label htmlFor="payment" className="text-sm text-quiet">
          Amount
        </label>
        <AmountInput id="payment" currency={group.currency} value={amountText} onChange={setAmountText} />
      </div>
      <Field label="Date">
        <input
          type="date"
          required
          value={date}
          onChange={(event) => event.target.value && setDate(event.target.value)}
          className={fieldClass}
        />
      </Field>
      {byUpi && (
        <PayByUpi key={receiver} group={group} receiver={receiving} upi={upi} link={link} onPhone={onPhone} />
      )}
      <FormActions
        error={error}
        note={openedUpi ? 'Once the payment has gone through, record it here.' : null}
      >
        {payment && (
          <Button look="danger" size="large" disabled={saving} onClick={() => void remove()}>
            <Trash2 className="size-4" aria-hidden /> Delete
          </Button>
        )}
        <Button
          look={payHere ? 'plain' : 'primary'}
          size="large"
          type="submit"
          disabled={saving}
          className={payHere ? '' : 'flex-1'}
        >
          {payment ? 'Save changes' : payHere ? 'Record' : 'Record payment'}
        </Button>
        {payHere && (
          <a
            href={link}
            onClick={() => setOpenedUpi(true)}
            className={`${buttonClass('primary', 'large')} flex-1`}
          >
            Pay with UPI
          </a>
        )}
      </FormActions>
    </form>
  );
}

type PersonSelectProps = {
  label: string;
  value: string;
  onChange: (id: string) => void;
  group: Group;
  userId: string;
  people: Member[];
};

function PersonSelect({ label, value, onChange, group, userId, people }: PersonSelectProps) {
  const person = people.find((member) => member.id === value);
  return (
    <div className="flex min-w-0 flex-col items-center gap-2 text-center">
      {person && <Avatar member={person} className="size-14 text-xl" />}
      <Field label={label}>
        <select value={value} onChange={(event) => onChange(event.target.value)} className={selectClass}>
          {people.map((member) => (
            <option key={member.id} value={member.id}>
              {nameOf(group, member.id, userId)}
            </option>
          ))}
        </select>
      </Field>
    </div>
  );
}
