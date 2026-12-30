'use client';

import type { ComponentProps } from 'react';
import { ChevronDown } from 'lucide-react';
import { CURRENCIES, currencyDigits, currencySymbol } from '@/lib/money';

type Props = Omit<ComponentProps<'input'>, 'value' | 'onChange'> & {
  currency: string;
  value: string;
  onChange: (text: string) => void;
  /** Lets the symbol be tapped to choose another currency. */
  onCurrency?: (currency: string) => void;
};

/**
 * Longer numbers are set smaller, so nine digits still fit on the narrowest phone. The line stays as high, so
 * that nothing below it moves.
 */
function sizeFor(length: number): string {
  if (length > 8) return 'text-[2.25rem] leading-[2.1333]';
  return length > 5 ? 'text-[3rem] leading-[1.6]' : 'text-[4rem] leading-[1.2]';
}

/** A large centred number that grows as you type, with the currency beside it. */
export function AmountInput({ currency, value, onChange, onCurrency, placeholder = '0', ...props }: Props) {
  return (
    <span
      className={`flex h-[4.8rem] items-start justify-center font-display font-semibold tracking-[-0.01em] tabular-nums ${sizeFor((value || placeholder).length)}`}
    >
      <span
        className={`relative mt-[0.25em] mr-1 flex items-center rounded-lg text-[0.45em] has-focus-visible:outline-2 has-focus-visible:outline-brand ${value ? '' : 'text-quiet'}`}
      >
        <span aria-hidden>{currencySymbol(currency)}</span>
        {onCurrency && (
          <>
            <ChevronDown aria-hidden className="-mr-1 size-3.5 text-quiet" />
            <select
              aria-label="Currency"
              value={currency}
              onChange={(event) => onCurrency(event.target.value)}
              className="absolute -inset-2 min-h-11 cursor-pointer text-base text-ink opacity-0"
            >
              {CURRENCIES.map((code) => (
                <option key={code} value={code}>
                  {code} {currencySymbol(code)}
                </option>
              ))}
            </select>
          </>
        )}
      </span>
      <span className="grid max-w-full min-w-0">
        {/* An unseen copy of the number gives the field its width. */}
        <span aria-hidden className="invisible col-start-1 row-start-1 overflow-hidden px-0.5 whitespace-pre">
          {value || placeholder}
        </span>
        <input
          inputMode={currencyDigits(currency) > 0 ? 'decimal' : 'numeric'}
          autoComplete="off"
          placeholder={placeholder}
          size={1}
          aria-required
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="amount col-start-1 row-start-1 w-full min-w-0 bg-transparent px-0.5 caret-ink outline-none placeholder:text-quiet"
          {...props}
        />
      </span>
    </span>
  );
}
