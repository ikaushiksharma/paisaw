import type { OpInput } from '../lib/ops.ts';

/**
 * Basic Google Analytics: which screens are opened and what is done on them. Off without NEXT_PUBLIC_GA_ID.
 *
 * Left alone, Google would get the full address and title of every page, and here those hold invite codes
 * and the names of groups. So each screen is given a plain name, and that is all it gets.
 */
export const GA_ID = process.env.NEXT_PUBLIC_GA_ID;

declare global {
  interface Window {
    dataLayer?: IArguments[];
  }
}

// Google's script only reads `arguments` objects, not arrays. They wait here until it has loaded.
function gtag(..._command: unknown[]): void {
  window.dataLayer ??= [];
  // oxlint-disable-next-line prefer-rest-params
  window.dataLayer.push(arguments as unknown as IArguments);
}

let started = false;

/** The site someone came from, without the page. Coming back from Google's login doesn't count as one. */
function cameFrom(): string {
  if (!document.referrer) return '';
  const { origin, hostname } = new URL(document.referrer);
  return origin === window.location.origin || hostname === 'accounts.google.com' ? '' : origin;
}

export function openScreen(screen: string): void {
  if (!GA_ID) return;
  if (!started) gtag('js', new Date());
  gtag('set', {
    page_location: window.location.origin + screen,
    page_title: screen,
    page_referrer: started ? '' : cameFrom(),
  });
  if (!started) {
    gtag('config', GA_ID, {
      send_page_view: false,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
    });
  }
  started = true;
  gtag('event', 'page_view');
}

/** Only the name of what was done is sent: no amounts, names or IDs. */
export function count(event: string): void {
  if (GA_ID) gtag('event', event);
}

/** What a change is called in the usage statistics, such as expense_add or member_set_upi. */
export function eventOf(op: OpInput): string {
  if (op.type === 'expense.save') return `${op.kind}_${op.baseRev === 0 ? 'add' : 'edit'}`;
  return op.type.replace(/\.|(?=[A-Z])/g, '_').toLowerCase();
}
