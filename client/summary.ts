import { APP_NAME } from '@/lib/brand';
import { fullDay } from '@/lib/dates';
import { groupHue } from '@/lib/look';
import { formatMoney } from '@/lib/money';
import type { Summary } from '@/lib/summary';
import type { Group } from '@/lib/types';

/** Wide enough to stay sharp on a phone after WhatsApp has made it smaller. */
const WIDTH = 1080;
const EDGE = 72;
const ROW = 76;
const HEAD = 470;
const TITLE = 116;
const FOOT = 130;

/** The same light look for everyone, whatever theme the sender uses. */
const COLOURS = { page: '#ffffff', ink: '#14141b', quiet: '#5f5f6d', line: '#e6e6ee' };
const DISPLAY = "'Bricolage Grotesque Variable', system-ui, sans-serif";
const TEXT = "'DM Sans Variable', system-ui, sans-serif";

/** Shortens text that doesn't fit, such as a long name. */
function fit(context: CanvasRenderingContext2D, text: string, width: number): string {
  if (context.measureText(text).width <= width) return text;
  const letters = [...text];
  while (letters.length > 1 && context.measureText(`${letters.join('')}…`).width > width) letters.pop();
  return `${letters.join('').trimEnd()}…`;
}

/** Draws the group's final numbers as a picture. All of it happens on this device. */
export async function drawSummary(group: Group, summary: Summary): Promise<Blob> {
  const { total, shares, payments, from, to } = summary;
  const money = (amount: number) => formatMoney(amount, group.currency);
  const [big, bold, plain] = [`600 128px ${DISPLAY}`, `600 40px ${TEXT}`, `400 40px ${TEXT}`];
  // Canvas doesn't wait for a font that no text on the page has used yet.
  await Promise.all([big, bold, plain].map((font) => document.fonts.load(font))).catch(console.warn);

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEAD + TITLE + shares.length * ROW + TITLE + Math.max(1, payments.length) * ROW + FOOT;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser can’t draw pictures.');
  const write = (text: string, x: number, y: number, font: string, colour: string, end = false) => {
    context.font = font;
    context.fillStyle = colour;
    context.textAlign = end ? 'right' : 'left';
    context.fillText(text, x, y);
  };
  const inner = WIDTH - EDGE * 2;

  context.fillStyle = COLOURS.page;
  context.fillRect(0, 0, WIDTH, canvas.height);
  context.fillStyle = `oklch(0.47 0.14 ${groupHue(group.icon)})`;
  context.fillRect(0, 0, WIDTH, HEAD);

  context.font = `600 60px ${DISPLAY}`;
  write(fit(context, group.name, inner), EDGE, 132, `600 60px ${DISPLAY}`, '#fff');
  const days = from === to ? fullDay(from) : `${fullDay(from)} to ${fullDay(to)}`;
  write(days, EDGE, 192, `400 36px ${TEXT}`, 'rgb(255 255 255 / 0.9)');
  write('Total spent', EDGE, 296, `500 36px ${TEXT}`, 'rgb(255 255 255 / 0.9)');
  context.font = big;
  // A total too long for the picture is written smaller, because a cut-off one would read as another amount.
  const size = Math.floor(128 * Math.min(1, inner / context.measureText(money(total)).width));
  write(money(total), EDGE, 412, `600 ${size}px ${DISPLAY}`, '#fff');

  let y = HEAD;
  const section = (title: string) => {
    y += TITLE;
    write(title, EDGE, y - 30, `600 44px ${DISPLAY}`, COLOURS.ink);
  };
  const row = (label: string, amount: string) => {
    context.fillStyle = COLOURS.line;
    context.fillRect(EDGE, y, inner, 2);
    y += ROW;
    context.font = bold;
    const room = inner - (amount ? context.measureText(amount).width + 40 : 0);
    context.font = plain;
    write(fit(context, label, room), EDGE, y - 24, plain, amount ? COLOURS.ink : COLOURS.quiet);
    write(amount, WIDTH - EDGE, y - 24, bold, COLOURS.ink, true);
  };

  section('Each person’s share');
  for (const { name, amount } of shares) row(name, money(amount));
  section('Who pays whom');
  for (const item of payments) row(`${item.from} pays ${item.to}`, money(item.amount));
  if (payments.length === 0) row('Everyone is settled up.', '');
  write(`Made with ${APP_NAME}`, EDGE, y + 84, `400 32px ${TEXT}`, COLOURS.quiet);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('The picture could not be made.'));
    }, 'image/png');
  });
}
