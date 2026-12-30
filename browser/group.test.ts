import assert from 'node:assert/strict';
import { after, afterEach, beforeEach, test } from 'node:test';
import type { BrowserContext, Page, Route } from 'playwright-core';
import sharp from 'sharp';
import type { Op } from '../lib/ops.ts';
import type { Group, Member } from '../lib/types.ts';
import { startApp } from './start.ts';

const { site, browser, stop } = await startApp(4362);
const me = { id: 'asha', name: 'Asha', imageUrl: null };
const groupId = '0f8fad5b-d9cb-469f-a165-70867728950e';
const expenseId = '33333333-3333-4333-8333-333333333333';
const [ashaId, raviId] = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'];
let context: BrowserContext;
let page: Page;
let groups: Group[];
let sent: Op[];
let removed: number;

const member = (id: string, name: string, userId: string): Member => ({
  id,
  name,
  userId,
  imageUrl: null,
  upi: null,
  removed: false,
  archived: false,
});
const goa = (amount: number, change: Partial<Group> = {}): Group => ({
  id: groupId,
  name: 'Goa',
  icon: '🏖️',
  currency: 'INR',
  simplify: true,
  defaultSplit: null,
  budget: null,
  ownerId: me.id,
  inviteCode: 'code',
  version: 1,
  members: [member(ashaId, 'Asha', me.id), member(raviId, 'Ravi', 'ravi')],
  expenses: [
    {
      id: expenseId,
      kind: 'expense',
      description: 'Villa',
      amount,
      category: 'stay',
      date: '2026-12-28',
      note: '',
      method: 'equal',
      shares: [
        { memberId: ashaId, paid: amount, owed: amount / 2, input: 1 },
        { memberId: raviId, paid: 0, owed: amount / 2, input: 1 },
      ],
      items: null,
      spent: null,
      photoId: 'photo',
      events: [],
      repeat: null,
      repeatDay: 28,
      rev: 1,
      createdBy: ashaId,
      createdAt: '2026-12-28T10:00:00.000Z',
      updatedBy: ashaId,
      updatedAt: '2026-12-28T10:00:00.000Z',
      deleted: false,
    },
  ],
  ...change,
});

async function api(route: Route) {
  const request = route.request();
  const { pathname } = new URL(request.url());
  if (pathname === '/api/auth/get-session') return route.fulfill({ json: { user: me } });
  if (pathname === '/api/sync') {
    const { ops } = request.postDataJSON() as { ops: Op[] };
    sent.push(...ops);
    const results = ops.map(({ id }) => ({ id, error: null }));
    return route.fulfill({
      json: { user: me, results, groupIds: groups.map(({ id }) => id), changed: groups },
    });
  }
  if (pathname === '/api/bill') {
    removed += 1;
    return route.fulfill({ json: {} });
  }
  if (pathname === '/api/bill/photo') return route.fulfill({ path: 'public/icon-192.png' });
  return route.fulfill({ status: 404, body: '' });
}

const open = (query: string) => page.goto(`${site}/app?${query}`);
/** What happens when a friend's change comes in. */
const syncNow = async () => {
  const answered = page.waitForResponse((response) => response.url().endsWith('/api/sync'));
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await answered;
};

after(stop);

beforeEach(async () => {
  groups = [goa(100_000)];
  sent = [];
  removed = 0;
  context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1100, height: 800 } });
  page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.route('**/api/**', api);
});

afterEach(() => context.close());

test('renaming a group leaves alone the budget a friend has set meanwhile', async () => {
  await open(`g=${groupId}&sheet=settings`);
  const budget = page.getByLabel(/^Budget in/);
  assert.equal(await budget.inputValue(), '');
  // Until the first sync is over and the sheet has opened.
  await page.waitForTimeout(700);
  groups = [goa(100_000, { budget: 5_000_000, version: 2 })];
  await syncNow();
  await page.getByText('of ₹50,000 spent').waitFor();
  await page.getByLabel('Name', { exact: true }).fill('Goa 2026');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByText('Group updated').waitFor();
  await page.waitForTimeout(500);
  assert.deepEqual(
    sent.map(({ type }) => type),
    ['group.update'],
  );
  assert.equal(await budget.inputValue(), '50000', 'it shows here too');
});

test('without a group, the shortcut offers to make one, but a notification doesn’t', async () => {
  groups = [];
  await open('sheet=expense');
  await page.getByRole('dialog').getByRole('heading', { name: 'New group' }).waitFor();
  await open(`g=${groupId}&sheet=expense.${expenseId}`);
  await page.getByRole('dialog').getByRole('heading', { name: 'Not found' }).waitFor();
});

test('removing the photo of a bill asks first', async () => {
  await open(`g=${groupId}&sheet=expense.${expenseId}`);
  const cross = page.getByRole('button', { name: 'Remove the photo of the bill' });
  await cross.click();
  await page.getByRole('button', { name: 'Keep' }).click();
  assert.equal(removed, 0);
  await cross.click();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await page.getByText('Remove it for everyone?').waitFor({ state: 'detached' });
  assert.equal(removed, 1);
});

test('a very large total still fits in the picture of a summary', async () => {
  groups = [goa(4_250_000_000, { currency: 'IDR' })];
  await open(`g=${groupId}&sheet=summary`);
  const picture = page.getByRole('dialog').locator('img');
  await picture.waitFor();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download' }).click(),
  ]);
  // The strip at the right edge, beside the total, has to be empty. The white digits would differ from the rest by far
  // more than the rounding of its colour does.
  const edge = { left: 1030, top: 310, width: 50, height: 130 };
  // Cut out first: stats() looks at the whole picture otherwise.
  const strip = await sharp(await download.path())
    .extract(edge)
    .toBuffer();
  const { channels } = await sharp(strip).stats();
  assert.ok(channels.slice(0, 3).every(({ min, max }) => max - min < 10));
});
