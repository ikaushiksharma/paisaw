import { toast } from 'sonner';
import { today } from '@/lib/dates';
import { groupToCsv } from '@/lib/export';
import type { OpInput } from '@/lib/ops';
import { myBalance } from '@/lib/overview';
import { RuleError } from '@/lib/split';
import type { Group } from '@/lib/types';
import { change } from './store';

/** Makes changes started from a menu or a message, where there is no form to show a problem in. */
export async function changeNow(...inputs: OpInput[]): Promise<boolean> {
  try {
    await change(...inputs);
    return true;
  } catch (problem) {
    if (!(problem instanceof RuleError)) console.error(problem);
    toast.error(problem instanceof RuleError ? problem.message : 'Something went wrong. Please try again.');
    return false;
  }
}

const setArchived = (group: Group, archived: boolean) =>
  changeNow({ type: 'group.archive', groupId: group.id, archived });

export async function archive(group: Group, userId: string): Promise<boolean> {
  if (!(await setArchived(group, true))) return false;
  toast.success(`${group.name} is archived`, {
    position: 'bottom-center',
    description: myBalance(group, userId) === 0 ? undefined : 'Its balance still counts in your total.',
    action: { label: 'Undo', onClick: () => void setArchived(group, false) },
  });
  return true;
}

export async function unarchive(group: Group): Promise<void> {
  if (await setArchived(group, false)) toast.success(`${group.name} is back in your groups`);
}

export const fileName = (group: Group, extension: string) =>
  `${group.name.replaceAll(/[^\p{L}\p{N} -]/gu, '').trim() || 'group'} ${today()}.${extension}`;

export function saveFile(file: Blob, name: string): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export function download(group: Group): void {
  // The mark at the start tells Excel that the text is UTF-8.
  saveFile(new Blob(['\uFEFF', groupToCsv(group)], { type: 'text/csv' }), fileName(group, 'csv'));
}
