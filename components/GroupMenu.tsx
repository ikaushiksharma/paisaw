'use client';

import { Menu } from '@base-ui/react/menu';
import {
  Archive,
  ArchiveRestore,
  Download,
  Ellipsis,
  FileInput,
  LogOut,
  type LucideIcon,
  Settings,
  Share2,
  Trash2,
} from 'lucide-react';
import { archive, download, unarchive } from '@/client/groups';
import { goHome, openSheet } from '@/client/navigate';
import { isArchived } from '@/lib/overview';
import type { Group } from '@/lib/types';

/** Everything that can be done with a group as a whole. */
export function GroupMenu({ group, userId }: { group: Group; userId: string }) {
  const archived = isArchived(group, userId);
  const isOwner = group.ownerId === userId;
  const putAway = async () => {
    if (await archive(group, userId)) goHome();
  };

  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label="Group menu"
        title="Group menu"
        className="-mr-3 -ml-1.5 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-quiet transition-colors hover:bg-sunken hover:text-ink data-popup-open:bg-sunken"
      >
        <Ellipsis className="size-5" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={6} className="z-30">
          <Menu.Popup className="popover w-64 rounded-2xl border border-line bg-raised p-1.5 text-ink shadow-xl outline-none">
            <Item icon={Settings} onClick={() => openSheet('settings')}>
              People and settings
            </Item>
            <Item icon={FileInput} onClick={() => openSheet('import-into')}>
              Import spreadsheet
            </Item>
            <Item icon={Download} onClick={() => download(group)}>
              Download spreadsheet
            </Item>
            <Item icon={Share2} onClick={() => openSheet('summary')}>
              Share summary
            </Item>
            <Menu.Separator className="mx-3 my-1.5 h-px bg-line" />
            {archived ? (
              <Item icon={ArchiveRestore} onClick={() => void unarchive(group)}>
                Unarchive
              </Item>
            ) : (
              <Item icon={Archive} onClick={() => void putAway()}>
                Archive for me
              </Item>
            )}
            <Item icon={isOwner ? Trash2 : LogOut} danger onClick={() => openSheet('remove')}>
              {isOwner ? 'Delete group' : 'Leave group'}
            </Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

type ItemProps = { icon: LucideIcon; danger?: boolean; onClick: () => void; children: string };

function Item({ icon: Icon, danger = false, onClick, children }: ItemProps) {
  return (
    <Menu.Item
      onClick={onClick}
      className={`flex min-h-11 cursor-default items-center gap-3 rounded-xl px-3 text-[15px] font-medium outline-none select-none data-highlighted:bg-sunken ${danger ? 'text-minus' : ''}`}
    >
      <Icon className={`size-[18px] shrink-0 ${danger ? '' : 'text-quiet'}`} aria-hidden />
      {children}
    </Menu.Item>
  );
}
