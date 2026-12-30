import type { ComponentProps, ReactNode } from 'react';
import { formatMoney, moneyParts } from '@/lib/money';

const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ');

const BUTTONS = {
  primary: 'bg-brand text-white hover:bg-brand-hover',
  /** The main action where the background is already the strong colour. */
  light: 'bg-white text-[#14141b] hover:bg-white/90 focus-visible:outline-white',
  glass: 'bg-black/22 text-white hover:bg-black/32 focus-visible:outline-white',
  plain: 'bg-sunken hover:bg-pressed',
  quiet: 'text-quiet hover:bg-sunken hover:text-ink',
  danger: 'bg-sunken text-minus hover:bg-pressed',
};

const BUTTON_SIZES = {
  small: 'min-h-9 px-3.5 text-sm',
  medium: 'min-h-11 px-5 text-[15px]',
  large: 'min-h-13 px-7 text-base',
};

type Look = keyof typeof BUTTONS;
type Size = keyof typeof BUTTON_SIZES;

/** Also for links that look like a button. */
export const buttonClass = (look: Look, size: Size) =>
  cx(
    'inline-flex items-center justify-center gap-2 rounded-full font-semibold whitespace-nowrap',
    'transition-[background-color,color,opacity,scale] duration-150 disabled:opacity-50 not-disabled:active:scale-[0.98]',
    BUTTONS[look],
    BUTTON_SIZES[size],
  );

type ButtonProps = ComponentProps<'button'> & { look?: Look; size?: Size };

export function Button({
  look = 'plain',
  size = 'medium',
  className,
  type = 'button',
  ...props
}: ButtonProps) {
  return <button type={type} className={cx(buttonClass(look, size), className)} {...props} />;
}

export function IconButton({ label, className, ...props }: ComponentProps<'button'> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx(
        'inline-flex size-11 shrink-0 items-center justify-center rounded-full text-quiet',
        'transition-[background-color,color,scale] duration-150 hover:bg-sunken hover:text-ink active:scale-[0.98]',
        className,
      )}
      {...props}
    />
  );
}

export const fieldClass =
  'min-h-12 w-full min-w-0 rounded-xl bg-sunken px-3.5 text-ink placeholder:text-quiet focus-visible:outline-offset-0 aria-invalid:outline-2 aria-invalid:outline-minus';

/** Fields with an arrow at the end need room for it. */
export const selectClass = `${fieldClass} pr-9`;

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1.5 block text-sm text-quiet">{label}</span>
      {children}
    </label>
  );
}

type SegmentedProps<Value extends string> = {
  label: string;
  options: { value: Value; label: string }[];
  value: Value;
  onChange: (value: Value) => void;
};

export function Segmented<Value extends string>({ label, options, value, onChange }: SegmentedProps<Value>) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cx('rounded-xl bg-sunken p-1', options.length > 5 ? 'grid grid-cols-3' : 'flex flex-wrap')}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={cx(
            'min-h-9 min-w-fit flex-1 rounded-lg px-2 text-[13px] font-medium transition-colors sm:text-sm',
            option.value === value ? 'bg-tab text-ink shadow-xs' : 'text-quiet hover:text-ink',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** The words or the sign beside it say the same as the colour. */
export function balanceColor(amount: number): string {
  if (amount === 0) return 'text-quiet';
  return amount > 0 ? 'text-plus' : 'text-owe';
}

type MoneyProps = { amount: number; currency: string; className?: string };

export function Money({ amount, currency, className }: MoneyProps) {
  return (
    <span className={cx('whitespace-nowrap tabular-nums', className)}>{formatMoney(amount, currency)}</span>
  );
}

/** The one large figure on a screen, with the symbol and decimals set small. */
export function BigMoney({ amount, currency, className }: MoneyProps) {
  return (
    <span
      className={cx(
        'block font-display font-semibold tracking-[-0.01em] whitespace-nowrap tabular-nums',
        className,
      )}
    >
      {moneyParts(amount, currency).map(({ type, text }) =>
        type === 'main' ? (
          text
        ) : (
          <span key={type} className="mx-[0.06em] text-[0.62em]">
            {text}
          </span>
        ),
      )}
    </span>
  );
}

type CardProps = { title?: string; action?: ReactNode; className?: string; children: ReactNode };

export function Card({ title, action, className, children }: CardProps) {
  return (
    <section
      aria-label={title}
      className={cx('min-w-0 rounded-[1.375rem] border border-line bg-card p-5', className)}
    >
      {title && <SectionTitle action={action}>{title}</SectionTitle>}
      {children}
    </section>
  );
}

/** Rows inside a card. Their highlight reaches past the text to the card's edge. */
export const Rows = ({ children }: { children: ReactNode }) => (
  <div className="-mx-2.5 -mb-2.5">{children}</div>
);

export const rowClass =
  'flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-start transition-colors';

type EmptyProps = { icon?: ReactNode; title: string; text: string; action?: ReactNode };

export function Empty({ icon, title, text, action }: EmptyProps) {
  return (
    <div className="px-6 py-14 text-center">
      {icon && <div className="mb-4 flex justify-center">{icon}</div>}
      <h2 className="font-display text-xl font-semibold tracking-[-0.01em]">{title}</h2>
      <p className="mx-auto mt-1.5 max-w-sm text-pretty text-quiet">{text}</p>
      {action && <div className="mt-6 flex justify-center">{action}</div>}
    </div>
  );
}

function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-1.5 flex min-h-8 items-center justify-between gap-3">
      <h2 className="font-display text-[17px] font-semibold tracking-[-0.01em]">{children}</h2>
      {action}
    </div>
  );
}

export function Problem({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="text-sm font-medium text-minus">
      {children}
    </p>
  );
}

/** A seesaw with a coin on it. The same drawing as app/icon.svg. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 512 512" aria-hidden className={className}>
      <rect width="512" height="512" rx="128" className="fill-brand" />
      <path d="M256 292 324 398H188Z" fill="#fff" stroke="#fff" strokeWidth="28" strokeLinejoin="round" />
      <path d="M104 214 408 306" stroke="#fff" strokeWidth="44" strokeLinecap="round" />
      <circle cx="366" cy="200" r="62" className="fill-coin" />
    </svg>
  );
}

export function Loading() {
  return (
    <main className="mx-auto max-w-5xl animate-pulse px-4 pt-20" aria-label="Loading">
      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <div className="h-64 rounded-[1.75rem] bg-card" />
        <div className="h-64 rounded-[1.375rem] bg-card" />
        <div className="h-72 rounded-[1.375rem] bg-card" />
        <div className="h-72 rounded-[1.375rem] bg-card" />
      </div>
    </main>
  );
}

type FormActionsProps = { error: string | null; note?: ReactNode; inCard?: boolean; children: ReactNode };

/** Keeps a form's buttons in reach at the bottom of the sheet, however long the form is. */
export function FormActions({ error, note, inCard = false, children }: FormActionsProps) {
  return (
    <div
      className={cx(
        'space-y-3',
        !inCard &&
          'form-actions sticky -bottom-[max(1.25rem,env(safe-area-inset-bottom))] -mx-5 -mb-[max(1.25rem,env(safe-area-inset-bottom))] bg-raised px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]',
      )}
    >
      {error && <Problem>{error}</Problem>}
      {note && !error && <p className="form-note min-h-5 text-center text-sm text-quiet">{note}</p>}
      <div className="flex gap-3">{children}</div>
    </div>
  );
}
