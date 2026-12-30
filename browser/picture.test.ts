import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import { type BrowserContext, type Browser, chromium, type Page, type Route } from 'playwright-core';
import sharp from 'sharp';

/** Runs the built app in Chrome, or in the browser at BROWSER_PATH. Every API answer is made up here, so it needs no database or login. */
const PORT = 4361;
const SITE = `http://localhost:${PORT}`;
const GOOGLE = '/icon-192.png';
const me = { id: 'asha', name: 'Asha' };
const groupId = '0f8fad5b-d9cb-469f-a165-70867728950e';

const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--port', `${PORT}`]);
let browser: Browser;
let context: BrowserContext;
let page: Page;
let imageUrl: string;
let version: number;
/** What reached the server, in order. */
let calls: { method: string; userId: string }[];
/** The last picture that was sent. */
let sent: Buffer;
/** Uploads wait for this before they are answered. */
let answer: Promise<void>;
let release: () => void;

const group = () => ({
  id: groupId,
  name: 'Goa',
  icon: '🏖️',
  currency: 'INR',
  simplify: true,
  ownerId: me.id,
  inviteCode: 'code',
  version,
  members: [
    {
      id: crypto.randomUUID(),
      name: me.name,
      userId: me.id,
      imageUrl,
      upi: null,
      removed: false,
      archived: false,
    },
  ],
  expenses: [],
});

async function api(route: Route) {
  const request = route.request();
  const { pathname } = new URL(request.url());
  if (pathname === '/api/auth/get-session') return route.fulfill({ json: { user: me } });
  if (pathname === '/api/sync') {
    return route.fulfill({
      json: { user: { ...me, imageUrl }, results: [], groupIds: [groupId], changed: [group()] },
    });
  }
  if (pathname === '/api/picture') {
    const method = request.method();
    const { userId, jpeg = '' } = request.postDataJSON();
    calls.push({ method, userId });
    sent = Buffer.from(jpeg, 'base64');
    await answer;
    imageUrl = method === 'PUT' ? `/api/picture/${calls.length}` : GOOGLE;
    version += 1;
    return route.fulfill({ json: {} });
  }
  if (/^\/api\/picture\/\d+$/.test(pathname)) return route.fulfill({ path: 'public/icon-192.png' });
  return route.fulfill({ status: 404, body: '' });
}

before(async () => {
  for (let tries = 0; !(await fetch(`${SITE}/app`).catch(() => null))?.ok; tries += 1) {
    assert.ok(tries < 100, 'The app didn’t start. Run npm run build first.');
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const { BROWSER_PATH: executablePath } = process.env;
  browser = await chromium.launch(executablePath ? { executablePath } : { channel: 'chrome' });
});

after(async () => {
  await browser?.close();
  server.kill();
});

beforeEach(async () => {
  imageUrl = GOOGLE;
  version = 1;
  calls = [];
  ({ promise: answer, resolve: release } = Promise.withResolvers<void>());
  context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1100, height: 800 } });
  page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.route('**/api/**', api);
  await page.goto(`${SITE}/app`);
});

afterEach(async () => {
  release();
  await context.close();
});

const input = () => page.getByLabel('Photo of you');
const pick = async (colour: string) => {
  const url = await page.evaluate((fill) => {
    const canvas = document.createElement('canvas');
    canvas.width = 600;
    canvas.height = 400;
    const drawing = canvas.getContext('2d');
    if (drawing) drawing.fillStyle = fill;
    drawing?.fillRect(0, 0, 600, 400);
    return canvas.toDataURL('image/png');
  }, colour);
  return { name: 'me.png', mimeType: 'image/png', buffer: Buffer.from(url.split(',')[1] ?? '', 'base64') };
};
const open = async () => {
  await page.getByRole('button', { name: 'Account' }).first().click();
  await page.getByRole('button', { name: 'Your picture' }).click();
  await input().waitFor({ state: 'attached' });
};
const save = () => page.getByRole('button', { name: 'Save', exact: true }).click();
const reached = async (count: number) => {
  for (let tries = 0; calls.length < count; tries += 1) {
    assert.ok(tries < 80, `Only ${calls.length} of ${count} requests were made.`);
    await page.waitForTimeout(50);
  }
};
test('a second choice and Remove have to wait, from the moment a photo is picked', async () => {
  imageUrl = '/api/picture/0';
  version += 1;
  await page.reload();
  await open();
  // Holds the first photo while it is being decoded.
  await page.evaluate(() => {
    const decode = window.createImageBitmap.bind(window);
    const held = Promise.withResolvers<void>();
    Object.assign(window, { finishDecoding: held.resolve });
    window.createImageBitmap = (async (...args: Parameters<typeof decode>) => {
      await held.promise;
      return decode(...args);
    }) as typeof decode;
  });
  await input().setInputFiles(await pick('green'));
  await page.getByRole('button', { name: 'Opening…' }).waitFor();
  assert.ok(await page.getByRole('button', { name: 'Opening…' }).isDisabled());
  assert.ok(await page.getByRole('button', { name: 'Remove' }).isDisabled());
  assert.ok(await input().isDisabled());
  assert.equal(calls.length, 0);

  await page.evaluate(() => (window as unknown as { finishDecoding: () => void }).finishDecoding());
  await save();
  await page.getByRole('button', { name: 'Saving…' }).waitFor();
  assert.ok(await page.getByRole('button', { name: 'Change' }).isDisabled());
  release();
  await page.getByText('Picture saved').waitFor();
  assert.deepEqual(calls, [{ method: 'PUT', userId: me.id }]);
});

test('a photo that can’t be read says so, and another can be chosen', async () => {
  await open();
  await input().setInputFiles({ name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('junk') });
  await page.getByText('That photo couldn’t be read').waitFor();
  release();
  await input().setInputFiles(await pick('green'));
  await save();
  await page.getByText('Picture saved').waitFor();
  assert.equal(new URL(page.url()).searchParams.get('sheet'), null, 'the form closes when it is done');
});

test('an upload that finishes late leaves the expense being entered alone', async () => {
  await open();
  await input().setInputFiles(await pick('green'));
  await save();
  await reached(1);
  await page.getByRole('button', { name: 'Close' }).click();
  await input().waitFor({ state: 'detached' });
  await page.evaluate(() => window.history.pushState(null, '', '/app?sheet=expense'));
  const amount = page.getByRole('dialog').getByRole('textbox').first();
  await amount.fill('250');

  release();
  await page.getByText('Picture saved').waitFor();
  await page.waitForTimeout(400);
  assert.equal(new URL(page.url()).searchParams.get('sheet'), 'expense');
  assert.equal(await amount.inputValue(), '250');
});

test('closing the form and choosing again keeps the newest choice', async () => {
  await open();
  await input().setInputFiles(await pick('green'));
  await save();
  await reached(1);
  await page.getByRole('button', { name: 'Close' }).click();
  await input().waitFor({ state: 'detached' });
  await open();
  await input().setInputFiles(await pick('blue'));
  await save();
  await page.waitForTimeout(400);
  assert.equal(calls.length, 1, 'the second waits for the first');

  release();
  await reached(2);
  await page.locator('button[aria-label=Account] img[src="/api/picture/2"]').first().waitFor();
});

test('a picture that can’t be loaded gives way to the initial', async () => {
  imageUrl = '/api/picture/gone';
  version += 1;
  await page.reload();
  const account = page.getByRole('button', { name: 'Account' }).first();
  await account.getByText('A', { exact: true }).waitFor();
  assert.equal(await account.locator('img').count(), 0);
});

/** Red on the left, green in the middle and blue on the right. The middle square only shows green. */
const stripes = async () => {
  const [r, g, b] = ['#f00', '#0f0', '#00f'];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="300">
    <path fill="${r}" d="M0 0h300v300H0z"/><path fill="${g}" d="M300 0h300v300H300z"/><path fill="${b}" d="M600 0h300v300H600z"/>
  </svg>`;
  return { name: 'x.png', mimeType: 'image/png', buffer: await sharp(Buffer.from(svg)).png().toBuffer() };
};
const colourSent = async () => {
  const { dominant } = await sharp(sent).stats();
  const { r, g, b } = dominant;
  return r > g && r > b ? 'red' : g > b ? 'green' : 'blue';
};

test('the photo can be dragged and zoomed before it is saved, and also with the keyboard', async () => {
  release();
  await open();
  await input().setInputFiles(await stripes());
  const photo = page.getByRole('application');
  const box = await photo.boundingBox();
  assert.ok(box);
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - box.width * 1.5, y, { steps: 5 });
  await page.mouse.up();
  await save();
  await reached(1);
  assert.equal(await colourSent(), 'blue', 'dragged to the left');
  await input().waitFor({ state: 'detached' });

  await open();
  await input().setInputFiles(await stripes());
  await photo.focus();
  for (let presses = 0; presses < 25; presses += 1) await page.keyboard.press('ArrowRight');
  await page.getByLabel('Zoom').focus();
  await page.keyboard.press('End');
  assert.equal(await page.getByLabel('Zoom').inputValue(), '4');
  await save();
  await reached(2);
  assert.equal(await colourSent(), 'red', 'moved to the right with the arrow keys');
});
