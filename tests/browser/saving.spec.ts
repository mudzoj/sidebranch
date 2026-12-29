import { addKey, answer, askButton, askInCard, asked, card, expect, questionBox, select, test } from './harness.ts';
import type { Page } from '@playwright/test';

test.beforeEach(async ({ page }) => addKey(page));

const close = (page: Page) => page.keyboard.press('Escape');
const listButton = (page: Page) => page.getByRole('button', { name: /^Side threads \(\d+\)$/ });
const highlighted = (page: Page, name = 'sidebranch-thread') =>
  page.evaluate((name) => [...((CSS as any).highlights.get(name) ?? [])].map((range: Range) => range.toString()), name);

/** Opens the only thread from the list. */
async function openFromList(page: Page) {
  await listButton(page).click();
  await page.getByRole('dialog', { name: 'Side threads' }).getByRole('button', { name: /^(?!Delete)/ }).first().click();
  await expect(card(page)).toBeVisible();
}

test('a thread and its highlight are there again after a reload', async ({ page, api }) => {
  await askInCard(page, 'Why the morning?');
  await expect(answer(page)).toContainText('before the heat');
  await close(page);
  await page.reload();
  await expect(listButton(page)).toHaveText('Side threads (1)');
  await expect.poll(() => highlighted(page)).toEqual(['slowly in the morning']);
  await openFromList(page);
  await expect(asked(page)).toHaveText(['Why the morning?']);
  await expect(answer(page)).toHaveText('Morning water soaks in before the heat.');
  // A follow-up sends the same chat and what went before, as if there had been no reload.
  await questionBox(page).fill('How often?');
  await questionBox(page).press('Enter');
  await expect(card(page).getByRole('group', { name: 'Answer' })).toHaveCount(2);
  const [first, second] = api.asked().map((request) => request.body);
  expect(second.messages[0].content[0]).toEqual(first.messages[0].content[0]);
  expect(second.messages).toHaveLength(3);
  await page.reload();
  await openFromList(page);
  await expect(asked(page)).toHaveText(['Why the morning?', 'How often?']);
});

const stored = (page: Page) =>
  page.context().serviceWorkers()[0]!.evaluate(() => chrome.storage.local.get<Record<string, any>>(null));
const record = async (page: Page) => Object.entries(await stored(page)).find(([key]) => key.startsWith('thread:'))?.[1];

test('an answer interrupted by a reload keeps what had arrived, with Retry, and nothing is re-asked', async ({ page, api }) => {
  api.reply({ steps: [{ text: 'Half ' }, { hold: true }] });
  await askInCard(page, 'Why the morning?');
  await expect(answer(page)).toHaveText('Half ');
  await expect.poll(() => api.holding).toBe(1);
  await page.reload();
  await expect.poll(() => api.aborted).toBe(1);
  await openFromList(page);
  await expect(answer(page)).toHaveText('Half ');
  await expect(card(page).getByRole('alert')).toHaveText('This answer was interrupted. Retry to ask again. The answer above is incomplete.');
  await expect(card(page)).not.toContainText('Thinking');
  await page.waitForTimeout(600);
  expect(api.asked()).toHaveLength(1);

  await card(page).getByRole('button', { name: 'Retry' }).click();
  await expect(answer(page)).toHaveText('Morning water soaks in before the heat.');
  await page.reload();
  await openFromList(page);
  await expect(asked(page)).toHaveText(['Why the morning?']);
});

test('an answer the user stopped stays stopped, not interrupted', async ({ page, api }) => {
  api.reply({ steps: [{ text: 'Half ' }, { hold: true }] });
  await askInCard(page);
  await expect(answer(page)).toHaveText('Half ');
  await card(page).getByRole('button', { name: 'Stop' }).click();
  await expect.poll(async () => (await record(page))?.turns[0].state).toBe('stopped');
  await page.reload();
  await openFromList(page);
  await expect(card(page).getByText('Stopped', { exact: true })).toBeVisible();
  await expect(card(page).getByRole('button', { name: 'Retry' })).toBeHidden();
});

test('typed but unasked text comes back, after a pause or a reload at once', async ({ page }) => {
  await askInCard(page);
  await expect(answer(page)).toContainText('before the heat');
  await questionBox(page).fill('and then');
  await expect.poll(async () => (await record(page))?.unsent).toBe('and then');
  await questionBox(page).fill('and then what');
  await page.reload();
  await openFromList(page);
  await expect(questionBox(page)).toHaveValue('and then what');
});

test('an unread mark comes back, and goes once read', async ({ page, api }) => {
  api.reply({ steps: [{ text: 'Half ' }, { hold: true }, { text: 'and half.' }] });
  await askInCard(page);
  await close(page);
  await expect.poll(() => api.holding).toBe(1);
  api.release();
  await expect.poll(async () => (await record(page))?.unread).toBe(true);
  await page.reload();
  await expect.poll(() => highlighted(page, 'sidebranch-thread-unread')).toEqual(['slowly in the morning']);
  await openFromList(page);
  await close(page);
  await page.reload();
  await expect.poll(() => highlighted(page)).toEqual(['slowly in the morning']);
  expect(await highlighted(page, 'sidebranch-thread-unread')).toEqual([]);
});

test('a deleted thread is gone for good once the list closes', async ({ page }) => {
  await askInCard(page, 'Why?');
  await expect(answer(page)).toContainText('before the heat');
  await close(page);
  await listButton(page).click();
  await page.getByRole('button', { name: 'Delete thread: Why?' }).click();
  await page.keyboard.press('Escape');
  await expect.poll(async () => Object.keys(await stored(page)).filter((key) => key !== 'apiKey')).toEqual([]);
  await page.reload();
  await page.waitForTimeout(500);
  await expect(listButton(page)).toHaveCount(0);
});
