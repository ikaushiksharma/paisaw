'use client';

import { Plus } from 'lucide-react';
import { memo, useMemo } from 'react';
import { openExpense, openSheet } from '@/client/navigate';
import { APP_NAME } from '@/lib/brand';
import { mainCurrency } from '@/lib/insights';
import { friendBalances, groupsInUse, isArchived, latestExpenses, myBalance } from '@/lib/overview';
import type { Group, User } from '@/lib/types';
import { AccountMenu } from './AccountMenu';
import { FloatingAddButton } from './AddButton';
import { AddExpense } from './AddExpense';
import { BalanceCard } from './BalanceCard';
import { ExpenseRow } from './ExpenseRow';
import { GroupStrip } from './GroupStrip';
import { NewGroup } from './NewGroup';
import { NotificationPrompt } from './Notifications';
import { PeopleCard } from './PeopleCard';
import { RepeatingCard } from './RepeatingCard';
import { Scale } from './Scale';
import { SpendingCard } from './SpendingCard';
import { Button, Card, Logo, Rows } from './ui';
import { useMedia } from './useMedia';

const RECENT = 8;

type Props = { groups: Group[]; user: User; signedIn: boolean };

/** Memoised so that opening a sheet doesn't redraw everything behind it. */
export const Home = memo(function Home({ groups, user, signedIn }: Props) {
  const wide = useMedia('(min-width: 1024px)');
  const choices = useMemo(() => groupsInUse(groups, user.id), [groups, user.id]);
  const rows = useMemo(
    () =>
      choices
        .filter((group) => !isArchived(group, user.id))
        .map((group) => ({ group, balance: myBalance(group, user.id) })),
    [choices, user.id],
  );
  const friends = useMemo(() => friendBalances(groups, user.id), [groups, user.id]);
  const recent = useMemo(() => latestExpenses(groups, RECENT), [groups]);
  const currency = useMemo(() => mainCurrency(groups), [groups]);
  const [latest] = choices;

  return (
    <main className="mx-auto max-w-xl px-4 pb-32 lg:max-w-7xl lg:px-6 lg:pb-8">
      <header className="flex min-h-16 items-center gap-2.5 lg:min-h-20">
        <Logo className="size-8 lg:hidden" />
        <h1 className="min-w-0 flex-1 truncate font-display text-xl font-semibold tracking-[-0.01em] lg:text-[1.75rem]">
          <span className="lg:hidden">{APP_NAME}</span>
          <span className="max-lg:hidden">Hi, {user.name.split(' ')[0]}</span>
        </h1>
        {latest && (
          <Button className="max-lg:hidden" onClick={() => openSheet('new-group')}>
            <Plus className="-ml-1 size-4" aria-hidden /> New group
          </Button>
        )}
        <div className="lg:hidden">
          <AccountMenu user={user} signedIn={signedIn} />
        </div>
      </header>
      {signedIn && <NotificationPrompt groups={groups} userId={user.id} />}

      {latest ? (
        // On wide screens these are two columns. On phones the wrappers vanish and `order` sorts the cards.
        <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_25rem]">
          <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-4">
            <div className="max-lg:-order-2">
              <BalanceCard friends={friends} currency={currency} />
            </div>
            <SpendingCard groups={groups} userId={user.id} currency={currency} />
            <div className="flex flex-col gap-4 max-lg:order-1 lg:flex-1 [&>:last-child]:flex-1">
              <PeopleCard friends={friends} userId={user.id} />
              <RepeatingCard groups={groups} />
            </div>
          </div>
          <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-4">
            {wide && (
              <Card title="Add an expense">
                <AddExpense groups={choices} group={latest} userId={user.id} canSwitch inCard />
              </Card>
            )}
            <GroupStrip rows={rows} archived={groups.length - rows.length} />
            <Card title="Recent" className="max-lg:order-2 lg:flex-1">
              {recent.length === 0 && <p className="text-quiet">Expenses you add show up here.</p>}
              <Rows>
                {recent.map(({ group, expense }) => (
                  <ExpenseRow
                    key={expense.id}
                    expense={expense}
                    group={group}
                    userId={user.id}
                    showGroup
                    onOpen={() => openExpense(group.id, expense.id)}
                  />
                ))}
              </Rows>
            </Card>
          </div>
          <FloatingAddButton />
        </div>
      ) : (
        <Welcome userId={user.id} wide={wide} />
      )}
    </main>
  );
});

/** Before the first group. Wide screens have room for the form itself. */
function Welcome({ userId, wide }: { userId: string; wide: boolean }) {
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_25rem]">
      <section className="flex flex-col items-center justify-center gap-6 rounded-[1.75rem] bg-brand px-6 py-14 text-center text-white">
        <Scale friends={[]} />
        <div>
          <h2 className="font-display text-3xl font-semibold tracking-[-0.01em]">Start with a group</h2>
          <p className="mx-auto mt-2 max-w-sm text-pretty text-white/90">
            Make one for a trip, a flat or a night out, then add the people you split with.
          </p>
        </div>
        <Button look="light" size="large" className="lg:hidden" onClick={() => openSheet('new-group')}>
          New group
        </Button>
      </section>
      {wide && (
        <Card title="New group">
          <NewGroup groups={[]} userId={userId} inCard />
        </Card>
      )}
    </div>
  );
}
