'use client';

import { Link2, Pencil, Plus, RotateCcw, UserMinus } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { APP_NAME } from '@/lib/brand';
import { activeMembers, knownPeople } from '@/lib/people';
import type { Group, Member } from '@/lib/types';
import { Avatar } from './icons';
import { Button, fieldClass, IconButton, Problem } from './ui';
import { useSave } from './useSave';

export function People({ group, groups, me }: { group: Group; groups: Group[]; me: Member }) {
  const [name, setName] = useState('');
  const { save, saving, error } = useSave();
  const suggestions = knownPeople(groups, group);

  const add = (person: { name: string; userId: string | null }) =>
    save({ type: 'member.add', groupId: group.id, memberId: crypto.randomUUID(), ...person });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (await add({ name: name.trim(), userId: null })) setName('');
  };

  return (
    <section>
      <h3 className="font-medium">People</h3>
      <ul className="mt-1">
        {activeMembers(group).map((member) => (
          <Person key={member.id} group={group} member={member} isMe={member.id === me.id} />
        ))}
      </ul>

      <form onSubmit={(event) => void submit(event)} className="mt-2 flex gap-2">
        <input
          required
          maxLength={60}
          aria-label="Name of the person to add"
          placeholder="Add someone by name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          className={fieldClass}
        />
        <Button type="submit" disabled={saving}>
          Add
        </Button>
      </form>
      {suggestions.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {suggestions.map((person) => (
            <Button
              key={person.userId}
              onClick={() => void add({ name: person.name, userId: person.userId })}
            >
              <Plus className="size-4" aria-hidden /> {person.name}
            </Button>
          ))}
        </div>
      )}
      {error && <Problem>{error}</Problem>}
      <InviteLink group={group} />
    </section>
  );
}

function Person({ group, member, isMe }: { group: Group; member: Member; isMe: boolean }) {
  const [newName, setNewName] = useState<string | null>(null);
  const { save, error } = useSave();
  const target = { groupId: group.id, memberId: member.id };

  const rename = async (event: FormEvent) => {
    event.preventDefault();
    if (await save({ type: 'member.rename', ...target, name: newName?.trim() ?? '' })) setNewName(null);
  };

  return (
    <li className="py-1.5">
      {newName === null ? (
        <div className="flex items-center gap-3">
          <Avatar member={member} />
          <span className="min-w-0 flex-1">
            <span className="block truncate">
              {member.name}
              {isMe && ' (you)'}
            </span>
            {!member.userId && <span className="block text-sm text-quiet">No account here</span>}
          </span>
          <IconButton label={`Rename ${member.name}`} onClick={() => setNewName(member.name)}>
            <Pencil className="size-4" />
          </IconButton>
          {!isMe && member.userId !== group.ownerId && (
            <IconButton
              label={`Remove ${member.name}`}
              onClick={() => void save({ type: 'member.remove', ...target })}
            >
              <UserMinus className="size-4" />
            </IconButton>
          )}
        </div>
      ) : (
        <form onSubmit={(event) => void rename(event)} className="flex gap-2">
          <input
            required
            maxLength={60}
            aria-label={`New name for ${member.name}`}
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            className={fieldClass}
          />
          <Button type="submit">Save</Button>
        </form>
      )}
      {error && <Problem>{error}</Problem>}
    </li>
  );
}

function InviteLink({ group }: { group: Group }) {
  const [message, setMessage] = useState<string | null>(null);
  const { save } = useSave();

  if (!group.inviteCode) {
    return <p className="mt-4 text-sm text-quiet">The invite link appears once this group has been sent.</p>;
  }
  const url = `${window.location.origin}/join?code=${group.inviteCode}`;

  const share = async () => {
    try {
      // Phones open their share menu, which has WhatsApp. Computers copy the link.
      if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
        await navigator.share({ title: `Join ${group.name} on ${APP_NAME}`, url });
      } else {
        await navigator.clipboard.writeText(url);
        setMessage('Link copied. Send it to your friends.');
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) setMessage(url);
    }
  };

  const reset = async () => {
    if (await save({ type: 'group.resetInvite', groupId: group.id })) {
      setMessage('The old link has stopped working. Share the new one in a moment.');
    }
  };

  return (
    <div className="mt-4">
      <div className="flex gap-2">
        <Button className="flex-1" onClick={() => void share()}>
          <Link2 className="size-4" aria-hidden /> Share invite link
        </Button>
        <IconButton label="Make a new link and stop the old one" onClick={() => void reset()}>
          <RotateCcw className="size-4" />
        </IconButton>
      </div>
      <p aria-live="polite" className="mt-2 text-sm wrap-anywhere text-quiet">
        {message ?? 'Anyone with the link can join and see every expense in this group.'}
      </p>
    </div>
  );
}
