import type { Metadata } from 'next';
import Link from 'next/link';
import { Logo } from '@/components/ui';
import { APP_NAME } from '@/lib/brand';

export const metadata: Metadata = { title: 'Privacy' };

const PARTS = [
  {
    title: 'What is kept',
    text: 'Your name, email address and picture from Google, another picture if you choose one, your UPI ID if you add one, and the groups, people, expenses, comments and photos of bills you add. They are in the app’s database so that your group can see them. Your email address is only used to sign you in, and your group doesn’t see it.',
  },
  {
    title: 'Who can see it',
    text: 'The people in a group see everything in that group. Anyone with a group’s invite link can join it, and the link can be reset in the group’s settings. Whoever runs this copy of the app can read its database.',
  },
  {
    title: 'What stays on your device',
    text: 'A copy of your groups, so that the app opens without internet. Signing out erases it. When you scan a bill or import a file from Splitwise, it is read on your device and not uploaded. A photo of a bill is only uploaded if you attach it to an expense, and then your group can see it.',
  },
  {
    title: 'Deleting your account',
    text: 'You can do this from the account menu. It deletes your login, email address, picture and UPI ID, and every group that no one else has joined. In groups with others, your name, expenses and comments stay, because their balances depend on them.',
  },
  {
    title: 'Other services',
    text: 'Google confirms who you are when you sign in, and the app gets nothing else from your Google account. If you turn on notifications, they travel through your browser’s own service, such as Google’s for Chrome, encrypted so that only your device can read them. Exchange rates come from a public list, which is asked for by the server and not by your device. There are no ads.',
  },
  {
    title: 'Usage statistics',
    text: 'To see how much the app is used, Google Analytics counts which screens are opened and what is done on them, such as “an expense was added”. Google keeps an ID in a cookie for this, and sees your kind of device and roughly where you are. It is never sent names, amounts, groups or invite links. A browser that blocks trackers blocks this too, and the app works the same.',
  },
];

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-2xl px-5 py-8 sm:py-14">
      <Link
        href="/"
        className="flex w-fit items-center gap-2.5 font-display text-2xl font-semibold tracking-[-0.01em]"
      >
        <Logo className="size-9" /> {APP_NAME}
      </Link>
      <h1 className="mt-12 font-display text-5xl font-semibold tracking-[-0.025em]">Privacy</h1>
      {PARTS.map(({ title, text }) => (
        <section key={title} className="mt-9">
          <h2 className="font-display text-2xl font-semibold tracking-[-0.01em]">{title}</h2>
          <p className="mt-2 text-lg text-pretty text-quiet">{text}</p>
        </section>
      ))}
    </main>
  );
}
