import { CURRENCIES, currencySymbol } from '@/lib/money';

/**
 * The drawer registers these the first time it opens, which makes the browser work out the styles of the
 * whole page again, right when the sheet should start to move. Registered before, it skips them.
 */
const DRAWER_PROPERTIES = [
  ['--drawer-swipe-movement-x', '<length>', '0px'],
  ['--drawer-swipe-movement-y', '<length>', '0px'],
  ['--drawer-snap-point-offset', '<length>', '0px'],
  ['--drawer-swipe-progress', '<number>', '0'],
  ['--drawer-swipe-strength', '<number>', '1'],
] as const;

function warmUp(): void {
  for (const [name, syntax, initialValue] of DRAWER_PROPERTIES) {
    try {
      CSS.registerProperty({ name, syntax, initialValue, inherits: false });
    } catch {
      // Registered already, or a browser without this.
    }
  }
  // The amount's list of currencies needs a formatter for each, which are slow to make and then kept.
  for (const currency of CURRENCIES) currencySymbol(currency);
}

/** Does what the first sheet would otherwise wait for, once the screen is drawn and nothing else is going on. */
export function warmUpWhenIdle(): () => void {
  // iPhones don't have requestIdleCallback.
  if (!('requestIdleCallback' in window)) {
    const timer = setTimeout(warmUp, 500);
    return () => clearTimeout(timer);
  }
  const request = requestIdleCallback(warmUp, { timeout: 2000 });
  return () => cancelIdleCallback(request);
}
