// Each thread has a colour, shown on its highlight, its card and its entry in the list.
import { addKey, askButton, card, expect, explained, marks, openCard, questionBox, select, test } from './harness.ts';
import type { Locator, Page } from '@playwright/test';

test.beforeEach(async ({ page }) => addKey(page));

const WATER = 'slowly in the morning';
const INTRO = 'Tomatoes like a warm, sheltered spot with deep soil.';
const OUTRO = 'Pick fruit while it is still firm.';

const close = (page: Page) => page.keyboard.press('Escape');
const listButton = (page: Page) => page.getByRole('button', { name: /^Side threads \(\d+\)$/ });
const list = (page: Page) => page.getByRole('dialog', { name: 'Side threads' });

async function openOn(page: Page, selector: string) {
  await select(page, selector);
  await page.locator('button.ask').click();
  await explained(page);
}

/** How a highlight paints its text, as [red, green, blue, opacity]. */
const painted = (page: Page, name: string) =>
  page.evaluate((name) => {
    const style = getComputedStyle(document.querySelector('#water')!, `::highlight(${name})`);
    const [red, green, blue, opacity = 1] = style.backgroundColor.match(/[\d.]+/g)!.map(Number);
    return [red!, green!, blue!, opacity];
  }, name);
const solid = (locator: Locator, property = 'backgroundColor') =>
  locator.evaluate((element, property) => (getComputedStyle(element) as any)[property].match(/[\d.]+/g)!.map(Number).slice(0, 3), property);

test('each thread has its own colour, on its highlight, its card and in the list', async ({ page }) => {
  await openCard(page);
  await explained(page);
  const first = await solid(card(page).locator('.swatch'));
  expect((await painted(page, 'sidebranch-open-0')).slice(0, 3)).toEqual(first);
  expect(await solid(card(page).getByRole('blockquote'), 'borderLeftColor')).toEqual(first);
  await close(page);

  await openOn(page, '#outro');
  const second = await solid(card(page).locator('.swatch'));
  expect(second).not.toEqual(first);
  expect(await marks(page)).toEqual({ 'sidebranch-thread-0': [WATER], 'sidebranch-open-1': [OUTRO] });
  expect((await painted(page, 'sidebranch-thread-0')).slice(0, 3)).toEqual(first);
  await close(page);
  expect(await marks(page)).toEqual({ 'sidebranch-thread-0': [WATER], 'sidebranch-thread-1': [OUTRO] });

  await listButton(page).click();
  const swatches = list(page).locator('.swatch');
  expect(await solid(swatches.nth(0))).toEqual(first);
  expect(await solid(swatches.nth(1))).toEqual(second);
});

test('six colours are all different, clearly drawn, and the open one stronger', async ({ page }) => {
  const colours = new Set<string>();
  for (let colour = 0; colour < 6; colour++) {
    const [read, unread, open] = await Promise.all(
      ['thread', 'unread', 'open'].map((kind) => painted(page, `sidebranch-${kind}-${colour}`)),
    );
    colours.add(read!.slice(0, 3).join());
    expect(read![3]).toBeGreaterThanOrEqual(0.3);
    expect(unread![3]).toBeGreaterThanOrEqual(0.3);
    expect(open![3]).toBeGreaterThan(read![3]! + 0.15);
  }
  expect(colours.size).toBe(6);
});

test('a thread keeps its colour as others come and go, and after a reload', async ({ page }) => {
  for (const selector of ['#water', '#outro']) {
    await openOn(page, selector);
    await close(page);
  }
  await listButton(page).click();
  await list(page).getByRole('button', { name: `Delete thread: Water them ${WATER} so the roots drink before the heat.` }).click();
  await close(page);
  await expect.poll(() => marks(page)).toEqual({ 'sidebranch-thread-1': [OUTRO] });
  await page.reload();
  await expect.poll(() => marks(page)).toEqual({ 'sidebranch-thread-1': [OUTRO] });
  // The colour that was freed is the next one given.
  await openOn(page, '#intro');
  await close(page);
  expect(await marks(page)).toEqual({ 'sidebranch-thread-0': [INTRO], 'sidebranch-thread-1': [OUTRO] });
});

test('an unread thread is drawn differently, in its own colour', async ({ page, api }) => {
  api.explain({ steps: [{ text: 'Half ' }, { hold: true }, { text: 'and half.' }] });
  await openCard(page);
  await expect(questionBox(page)).toBeFocused();
  await expect.poll(() => api.holding).toBe(1);
  await close(page);
  api.release();
  await expect.poll(() => marks(page)).toEqual({ 'sidebranch-unread-0': [WATER] });
  const underline = (name: string) =>
    page.evaluate((name) => getComputedStyle(document.querySelector('#water')!, `::highlight(${name})`).textDecorationStyle, name);
  expect(await underline('sidebranch-unread-0')).not.toBe(await underline('sidebranch-thread-0'));
});

const worker = (page: Page) => page.context().serviceWorkers()[0]!;

test('threads saved before there were colours are given them, and keep them', async ({ page }) => {
  for (const selector of ['#water', '#outro']) {
    await openOn(page, selector);
    await close(page);
  }
  await expect
    .poll(() => worker(page).evaluate(async () => Object.values(await chrome.storage.local.get<Record<string, any>>(null)).filter((record) => record?.turns?.[0]?.state === 'done').length))
    .toBe(2);
  await worker(page).evaluate(async () => {
    const all = await chrome.storage.local.get<Record<string, any>>(null);
    for (const [key, record] of Object.entries(all)) {
      if (!key.startsWith('thread:')) continue;
      delete record.colour;
      await chrome.storage.local.set({ [key]: record });
    }
  });
  await page.reload();
  await expect.poll(async () => Object.keys(await marks(page)).sort()).toEqual(['sidebranch-thread-0', 'sidebranch-thread-1']);
  const before = await marks(page);
  await page.reload();
  await expect.poll(() => marks(page)).toEqual(before);
  expect(
    await worker(page).evaluate(async () =>
      Object.values(await chrome.storage.local.get<Record<string, any>>(null)).flatMap((record) => record?.colour ?? []).sort(),
    ),
  ).toEqual([0, 1]);
});

test('markup in a passage stays text in the list', async ({ page }) => {
  await page.locator('#intro').evaluate((p) => (p.textContent = '<img src=x> bold'));
  await select(page, '#intro');
  await askButton(page).click();
  await explained(page);
  await close(page);
  await listButton(page).click();
  await expect(list(page)).toContainText('<img src=x> bold');
  await expect(list(page).locator('img')).toHaveCount(0);
});
