'use client';

import { type RefObject, useId } from 'react';
import { toDecimal } from '@/lib/money';
import type { Suggestion } from '@/lib/overview';
import type { Receipt } from '@/lib/receipt';
import { AmountInput } from './AmountInput';
import { CategoryTile } from './icons';
import { RateLine } from './RateLine';
import { ScanBill } from './ScanBill';
import type { useAmount } from './useAmount';

type Props = {
  groupCurrency: string;
  money: ReturnType<typeof useAmount>;
  /** In the group's currency, and in the one it was typed in. */
  amount: number;
  billed: number;
  onReceipt: (receipt: Receipt) => void;
  onScanError: (message: string) => void;
  amountRef: RefObject<HTMLInputElement | null>;
  itemRef: RefObject<HTMLInputElement | null>;
  description: string;
  onDescription: (text: string) => void;
  category: string;
  errors: { amount?: string; item?: string };
  suggestions: Suggestion[];
  onSuggestion: (item: Suggestion) => void;
  /** Puts the cursor in the amount. Off when editing, so the keyboard doesn't cover the form. */
  startHere: boolean;
};

/** The two things every expense needs, in one block. Nothing else on the form is filled in like this. */
export function MainFields(props: Props) {
  const { groupCurrency, money, amount, billed, amountRef, itemRef, description, onDescription } = props;
  const { category, errors, suggestions, onSuggestion, startHere } = props;
  // The form can be on the page and in a sheet at the same time.
  const id = useId();

  return (
    <div>
      <div className="rounded-2xl bg-sunken has-aria-invalid:outline-2 has-aria-invalid:outline-minus">
        <div className="relative px-4 pt-4 pb-2 text-center">
          <div className="absolute top-2.5 right-2.5">
            <ScanBill digits={money.digits} onRead={props.onReceipt} onError={props.onScanError} />
          </div>
          <label htmlFor={`${id}amount`} className="block pr-24 text-start text-sm text-quiet">
            Amount
          </label>
          <AmountInput
            id={`${id}amount`}
            ref={amountRef}
            data-focus={startHere || undefined}
            currency={money.currency}
            onCurrency={money.setCurrency}
            placeholder={billed > 0 ? toDecimal(billed, money.digits) : '0'}
            enterKeyHint="next"
            aria-invalid={errors.amount ? true : undefined}
            aria-describedby={errors.amount ? `${id}amount-error` : undefined}
            value={money.text}
            onChange={money.setText}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || description) return;
              event.preventDefault();
              itemRef.current?.focus();
            }}
          />
          {money.spent && (
            <RateLine
              spent={money.spent}
              amount={amount}
              currency={groupCurrency}
              rateText={money.rateText}
              onRate={money.setRateText}
            />
          )}
          {errors.amount && <FieldError id={`${id}amount-error`}>{errors.amount}</FieldError>}
        </div>
        <div className="mx-4 border-t border-line" />
        <div className="flex items-center gap-3 px-4 py-3.5">
          <CategoryTile category={category} />
          <div className="min-w-0 flex-1">
            <label htmlFor={`${id}item`} className="block text-sm text-quiet">
              What was it for?
            </label>
            <input
              id={`${id}item`}
              ref={itemRef}
              enterKeyHint="done"
              autoComplete="off"
              maxLength={120}
              placeholder="Dinner, taxi, rent"
              aria-required
              aria-invalid={errors.item ? true : undefined}
              aria-describedby={errors.item ? `${id}item-error` : undefined}
              value={description}
              onChange={(event) => onDescription(event.target.value)}
              className="amount w-full bg-transparent text-lg font-semibold outline-none placeholder:font-normal placeholder:text-quiet"
            />
            {errors.item && <FieldError id={`${id}item-error`}>{errors.item}</FieldError>}
          </div>
        </div>
      </div>
      {suggestions.length > 0 && (
        <div className="no-scrollbar -mx-5 mt-3 flex gap-1.5 overflow-x-auto px-5">
          {suggestions.map((item) => (
            <button
              key={item.description}
              type="button"
              aria-pressed={item.description === description}
              onClick={() => onSuggestion(item)}
              className="min-h-9 shrink-0 rounded-full border border-line px-3.5 text-sm text-quiet transition-colors hover:bg-sunken hover:text-ink aria-pressed:border-brand aria-pressed:text-ink"
            >
              {item.description}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function FieldError({ id, children }: { id: string; children: string }) {
  return (
    <p id={id} className="mt-1 text-sm text-minus">
      {children}
    </p>
  );
}
