import { test as base, chromium, expect, type Locator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const extension = fileURLToPath(new URL('../../dist', import.meta.url));
const chat = readFileSync(new URL('../fixtures/chat.html', import.meta.url), 'utf8');

export const CHAT_URL = 'https://claude.ai/chat/tomatoes';

export const test = base.extend({
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      viewport: { width: 1104, height: 1222 },
      args: [
        `--disable-extensions-except=${extension}`,
        `--load-extension=${extension}`,
        // Belt and braces: nothing resolves, so nothing can reach a real host.
        '--host-resolver-rules=MAP * ~NOTFOUND',
      ],
    });
    await context.route('**/*', (route) => {
      const url = new URL(route.request().url());
      const isPage = url.origin === 'https://claude.ai' && route.request().resourceType() === 'document';
      return isPage ? route.fulfill({ contentType: 'text/html', body: chat }) : route.abort();
    });
    await use(context);
    await context.close();
  },
  page: async ({ context }, use) => {
    const page = context.pages()[0] ?? (await context.newPage());
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      // The tests abort everything but the page itself, so failed loads are expected.
      if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) {
        errors.push(message.text());
      }
    });
    await page.goto(CHAT_URL);
    await use(page);
    expect(errors, 'uncaught errors in the page').toEqual([]);
  },
});

export { expect };

export const askButton = (page: Page) => page.getByRole('button', { name: 'Ask', exact: true });

/** Where the first and last characters of `needle` inside `selector` are on screen. */
async function ends(page: Page, selector: string, needle?: string) {
  return page.evaluate(
    ([selector, needle]) => {
      const element = document.querySelector(selector!)!;
      const node = document.createTreeWalker(element, NodeFilter.SHOW_TEXT).nextNode() as Text;
      const start = needle ? node.data.indexOf(needle) : 0;
      const end = needle ? start + needle.length : node.data.length;
      const at = (offset: number) => {
        const range = document.createRange();
        range.setStart(node, offset);
        range.setEnd(node, offset);
        return range.getBoundingClientRect();
      };
      const from = at(start);
      const to = at(end);
      return {
        from: { x: from.x, y: from.y + from.height / 2 },
        to: { x: to.x, y: to.y + to.height / 2 },
      };
    },
    [selector, needle] as const,
  );
}

export async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 5 });
  await page.mouse.up();
}

/** Drags across `needle` (or all the first text) inside `selector`. */
export async function select(page: Page, selector: string, needle?: string) {
  const { from, to } = await ends(page, selector, needle);
  await drag(page, from, to);
}

/** Drags from the start of one element's text to the end of another's. */
export async function selectAcross(page: Page, first: string, last: string) {
  await drag(page, (await ends(page, first)).from, (await ends(page, last)).to);
}

/** Asserts that something is selected and, once the page has settled, there is still no Ask button. */
export async function expectNoAsk(page: Page) {
  expect(await page.evaluate(() => getSelection()!.toString().length), 'nothing was selected').toBeGreaterThan(0);
  // Longer than Ask waits for Claude's toolbar.
  await page.waitForTimeout(700);
  await expect(askButton(page)).toHaveCount(0);
}

export async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  expect(box, 'not on screen').not.toBeNull();
  return { ...box!, right: box!.x + box!.width, bottom: box!.y + box!.height };
}

export const selectionBox = (page: Page) =>
  page.evaluate(() => {
    const { x, y, width, height, right, bottom } = getSelection()!.getRangeAt(0).getBoundingClientRect();
    return { x, y, width, height, right, bottom };
  });

type Box = Awaited<ReturnType<typeof boxOf>>;
export const overlaps = (a: Box, b: Box) => a.x < b.right && b.x < a.right && a.y < b.bottom && b.y < a.bottom;

export const card = (page: Page) => page.getByRole('dialog', { name: 'Ask about this passage' });
export const quote = (page: Page) => card(page).getByRole('blockquote');

/** The quoted passage exactly as laid out, line breaks included. */
export const quoteText = (page: Page) => quote(page).innerText();
