import { test as base, chromium, expect, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { buildSync } from 'esbuild';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Transcript } from '../../src/transcript.ts';
import { EXPLAINED, KEY, startFakeApi, type FakeApi } from './fake-api.ts';

export { EXPLAINED, KEY };

const extension = fileURLToPath(new URL('../../dist', import.meta.url));
const chat = readFileSync(new URL('../fixtures/chat.html', import.meta.url), 'utf8');

export const CHAT_URL = 'https://claude.ai/chat/tomatoes';

/** A browser with the extension in it, keeping its storage in `profile`. */
export async function launch(api: FakeApi, profile = '') {
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    viewport: { width: 1104, height: 1222 },
    args: [
      `--disable-extensions-except=${extension}`,
      `--load-extension=${extension}`,
      // The API is the fake one. Nothing else resolves, so nothing can reach a real host.
      `--host-resolver-rules=MAP api.anthropic.com:443 127.0.0.1:${api.port}, MAP * ~NOTFOUND`,
      // The fake's certificate is its own.
      '--ignore-certificate-errors',
      '--no-proxy-server',
    ],
  });
  // Playwright sees the service worker's requests too. Those to the API go on to
  // the fake one, as do the extension's own files.
  const passes = (url: URL) => url.protocol === 'chrome-extension:' || url.hostname === 'api.anthropic.com';
  await context.route((url) => !passes(url), (route) => {
    const url = new URL(route.request().url());
    const isPage = url.origin === 'https://claude.ai' && route.request().resourceType() === 'document';
    if (!isPage) return route.abort();
    return route.fulfill({ contentType: 'text/html', body: chat });
  });
  return context;
}

export const test = base.extend<{ api: FakeApi }>({
  api: async ({}, use) => {
    const api = await startFakeApi();
    await use(api);
    await api.close();
  },
  context: async ({ api }, use) => {
    const context = await launch(api);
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

export const questionBox = (page: Page) => card(page).getByRole('textbox', { name: 'Your question' });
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

/** The line in the card saying what will be sent with a question. */
export const contextLine = (page: Page) => card(page).getByRole('status');

/** Selects some of the first reply and opens the card on it. */
export async function openCard(page: Page) {
  await select(page, '#water', 'slowly in the morning');
  await askButton(page).click();
  await expect(card(page)).toBeVisible();
}

export async function extensionUrl(context: BrowserContext, path: string) {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  return `chrome-extension://${new URL(worker.url()).host}/${path}`;
}

/** Sidebranch's settings page, in a tab of its own. */
export async function openSettings(context: BrowserContext) {
  const settings = await context.newPage();
  await settings.goto(await extensionUrl(context, 'options.html'));
  return settings;
}

export const keyBox = (settings: Page) => settings.getByLabel('API key');

/** Saves the fake key through the settings page, then goes back to the chat. */
export async function addKey(page: Page) {
  const settings = await openSettings(page.context());
  await keyBox(settings).fill(KEY);
  await settings.getByRole('button', { name: 'Save' }).click();
  await expect(settings.getByRole('status')).toContainText('works');
  await settings.close();
  await page.bringToFront();
}

export const addApiKey = (page: Page) => card(page).getByRole('button', { name: 'Add API key' });
export const askCard = (page: Page) => card(page).getByRole('button', { name: 'Ask', exact: true });
/** Every answer in the card's conversation, and the latest of them. */
export const answers = (page: Page) => card(page).getByRole('group', { name: 'Answer' });
export const answer = (page: Page) => answers(page).last();
/** The questions asked in the card's conversation. */
export const asked = (page: Page) => card(page).locator('.asked');
export const conversation = (page: Page) => card(page).getByRole('region', { name: 'Conversation' });

/** Waits for the automatic explanation of a newly opened card to have arrived whole. */
export async function explained(page: Page) {
  await expect(answers(page)).toHaveText([EXPLAINED]);
  await expect(card(page).getByRole('button', { name: 'Copy answer' })).toBeVisible();
}

/** Opens the card and, once it has explained the passage, asks it `question`. */
export async function askInCard(page: Page, question = 'Why?') {
  await openCard(page);
  await explained(page);
  await questionBox(page).fill(question);
  await questionBox(page).press('Enter');
}

/**
 * Keeps the service worker from reading the key until the returned function is
 * called, so that pages loaded meanwhile don't know whether there is one.
 */
export async function holdKey(page: Page) {
  const worker = page.context().serviceWorkers()[0] ?? (await page.context().waitForEvent('serviceworker'));
  await worker.evaluate(() => {
    const read = chrome.storage.local.get.bind(chrome.storage.local) as (keys: unknown) => Promise<unknown>;
    const held: (() => void)[] = [];
    let holding = true;
    (self as any).release = () => ((holding = false), held.splice(0).forEach((go) => go()));
    (chrome.storage.local as any).get = async (keys: unknown) => {
      if (holding && keys === 'apiKey') await new Promise<void>((go) => held.push(go));
      return read(keys);
    };
  });
  return () => worker.evaluate(() => (self as any).release());
}

/** What each of Sidebranch's highlights covers, by the highlight's name. */
export const marks = (page: Page) =>
  page.evaluate(() =>
    Object.fromEntries(
      [...(CSS as any).highlights].map(([name, ranges]: [string, Set<Range>]) => [name, [...ranges].map(String)]),
    ) as Record<string, string[]>,
  );
/** The passages highlighted as read, the open card's included, and those as unread. */
export const highlighted = async (page: Page) =>
  Object.entries(await marks(page)).flatMap(([name, texts]) => (/^sidebranch-(thread|open)-/.test(name) ? texts : []));
export const unreadHighlighted = async (page: Page) =>
  Object.entries(await marks(page)).flatMap(([name, texts]) => (name.startsWith('sidebranch-unread-') ? texts : []));

/** Runs `code` in the content script's own world, where extension calls work. */
export async function inContentScript(page: Page) {
  const session = await page.context().newCDPSession(page);
  const worlds: { id: number; name: string; auxData?: { type?: string } }[] = [];
  session.on('Runtime.executionContextCreated', ({ context }) => worlds.push(context as (typeof worlds)[number]));
  await session.send('Runtime.enable');
  await expect.poll(() => worlds.some((world) => world.name === 'Sidebranch')).toBe(true);
  const contextId = worlds.find((world) => world.name === 'Sidebranch' && world.auxData?.type === 'isolated')!.id;
  return async (code: string) => {
    const { result } = await session.send('Runtime.evaluate', { expression: code, contextId, awaitPromise: true, returnByValue: true });
    return result.value;
  };
}

// The collector by itself, so that what it reads can be checked without adding
// hooks to the extension.
let bundled: string | undefined;
const collectorScript = () =>
  (bundled ??= buildSync({
    entryPoints: [fileURLToPath(new URL('../../src/collector.ts', import.meta.url))],
    bundle: true,
    format: 'iife',
    globalName: 'Sidebranch',
    write: false,
  }).outputFiles[0]!.text);

/** What the collector reads from the page now. */
export async function collect(page: Page): Promise<Transcript> {
  await page.evaluate(`window.collector ??= (() => { ${collectorScript()}; return Sidebranch.createCollector(); })()`);
  return page.evaluate(() => (window as any).collector.transcript());
}

/** The text read from a reply holding this invented markup. */
export async function textOf(page: Page, html: string) {
  await page.evaluate((html) => {
    document.querySelector('[data-index="2"] [data-testid="assistant-message"]')!.innerHTML = html;
  }, html);
  return (await collect(page)).messages[2]!.text;
}
