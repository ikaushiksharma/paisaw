'use client';

import { useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { goHome } from '@/client/navigate';
import { mayArrive, sync, useStore } from '@/client/store';
import { warmUpWhenIdle } from '@/client/warm-up';
import { APP_NAME } from '@/lib/brand';
import { GroupView } from './GroupView';
import { Home } from './Home';
import { Sheets } from './Sheets';
import { Sidebar } from './Sidebar';
import { SyncBar } from './SyncBar';
import { Button, Empty, Loading } from './ui';
import { useSession } from './useSession';

export function App() {
  const { signedIn } = useSession();
  const store = useStore();
  const { user, groups, syncError } = store;
  const params = useSearchParams();
  const groupId = params.get('g');
  const group = groups?.find((item) => item.id === groupId);

  useEffect(() => {
    document.title = group ? `${group.name} · ${APP_NAME}` : APP_NAME;
  }, [group]);

  const loaded = groups !== null;
  useEffect(() => (loaded ? warmUpWhenIdle() : undefined), [loaded]);

  if (!user || !groups) {
    if (!syncError) return <Loading />;
    return (
      <Empty
        title="Couldn’t load your groups"
        text={syncError}
        action={<Button onClick={() => void sync()}>Try again</Button>}
      />
    );
  }

  return (
    <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <Sidebar groups={groups} user={user} signedIn={signedIn} currentId={groupId} />
      <div className="min-w-0">
        <SyncBar />
        {groupId && !group && mayArrive(store) && <Loading />}
        {groupId && !group && !mayArrive(store) && (
          <Empty
            title="This group isn’t here"
            text="It may have been deleted, or you may have left it."
            action={<Button onClick={goHome}>See your groups</Button>}
          />
        )}
        {group && <GroupView key={group.id} group={group} userId={user.id} tab={params.get('tab')} />}
        {!groupId && <Home groups={groups} user={user} signedIn={signedIn} />}
      </div>
      <Sheets sheet={params.get('sheet')} groups={groups} group={group} user={user} />
    </div>
  );
}
