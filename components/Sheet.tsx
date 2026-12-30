'use client';

import { Drawer } from '@base-ui/react/drawer';
import { X } from 'lucide-react';
import { memo, type ReactNode, useRef } from 'react';
import { closeSheet } from '@/client/navigate';
import { IconButton } from './ui';
import { useMedia } from './useMedia';

/** While a sheet slides away, it keeps showing what it had, even if that was just deleted. */
const Frozen = memo(
  ({ children }: { closing: boolean; children: ReactNode }) => children,
  (_before, after) => after.closing,
);

type Props = {
  open: boolean;
  name: string;
  title: string;
  /** On phones it takes the whole height, so that nothing in it moves when the keyboard comes or goes. */
  tall?: boolean;
  children: ReactNode;
};

/**
 * Slides up from the bottom on phones, where it can be swiped away. A centred dialog elsewhere. The swipe
 * takes over a mouse press on anything but a button or field, so a <summary> has to opt out of it.
 */
export function Sheet({ open, name, title, tall = false, children }: Props) {
  const popup = useRef<HTMLDivElement>(null);
  const wide = useMedia('(min-width: 640px)');
  return (
    <Drawer.Root open={open} onOpenChange={(next) => !next && closeSheet()} swipeDirection="down">
      <Drawer.VirtualKeyboardProvider>
        <Drawer.Portal>
          <Drawer.Backdrop className="sheet-backdrop" />
          <Drawer.Viewport className="sheet-view">
            <Drawer.Popup
              ref={popup}
              data-tall={tall || undefined}
              className="sheet bg-raised text-ink shadow-2xl"
              initialFocus={() => popup.current?.querySelector<HTMLElement>('[data-focus]') ?? popup.current}
            >
              <Frozen closing={!open}>
                <div
                  key={name}
                  className="flex min-h-0 flex-1 flex-col"
                  data-base-ui-swipe-ignore={wide || undefined}
                >
                  <div
                    aria-hidden
                    className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-pressed sm:hidden"
                  />
                  <header className="flex shrink-0 items-center justify-between py-1.5 pr-2 pl-5 sm:pt-3">
                    <Drawer.Title className="truncate font-display text-xl font-semibold tracking-[-0.01em]">
                      {title}
                    </Drawer.Title>
                    <IconButton label="Close" onClick={closeSheet}>
                      <X className="size-5" />
                    </IconButton>
                  </header>
                  <div className="sheet-body min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-2 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                    {children}
                  </div>
                </div>
              </Frozen>
            </Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.VirtualKeyboardProvider>
    </Drawer.Root>
  );
}
