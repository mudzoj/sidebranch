// What is typed before anything has been asked is kept while the page is open.
import { addKey, answer, card, expect, openCard, questionBox, select, test, holdKey } from './harness.ts';
import type { Page } from '@playwright/test';

// With a key that is known, opening a card asks at once. These are about a card
// with nothing asked yet, so the key is held back until something is sent.
let release: () => Promise<void>;
test.beforeEach(async ({ page }) => {
  await addKey(page);
  release = await holdKey(page);
  await page.reload();
});

const close = (page: Page) => card(page).getByRole('button', { name: 'Close' }).click();
const listButton = (page: Page) => page.getByRole('button', { name: /^Side threads/ });
const highlights = (page: Page) => page.evaluate(() => (CSS as any).highlights.size);

async function openOn(page: Page, selector: string) {
  await select(page, selector);
  // Not the open card's own Ask, which is there before this one is.
  await page.locator('button.ask').click();
  await expect(card(page)).toBeVisible();
}

for (const [how, leave] of [
  ['closed with Close', close],
  ['closed with Esc', (page: Page) => page.keyboard.press('Escape')],
  // The second card covers the first passage, so is closed to get back to it.
  ['replaced by another', async (page: Page) => (await openOn(page, '#intro'), close(page))],
] as const) {
  test(`what was typed is there again after the card is ${how}`, async ({ page }) => {
    await openCard(page);
    await questionBox(page).fill('half a question');
    await leave(page);
    // Kept, but no thread is made of it.
    await page.waitForTimeout(600);
    await expect(listButton(page)).toHaveCount(0);
    expect(await highlights(page)).toBe(0);
    await openCard(page);
    await expect(questionBox(page)).toHaveValue('half a question');
  });
}

test('each passage keeps its own, and only for this page load', async ({ page }) => {
  await openCard(page);
  await questionBox(page).fill('about water');
  await openOn(page, '#intro');
  await expect(questionBox(page)).toHaveValue('');
  await questionBox(page).fill('about shelter');
  await close(page);
  await openCard(page);
  await expect(questionBox(page)).toHaveValue('about water');
  await close(page);
  await openOn(page, '#intro');
  await expect(questionBox(page)).toHaveValue('about shelter');
  await page.reload();
  await openCard(page);
  await expect(questionBox(page)).toHaveValue('');
});

test('what has been sent, or wiped, does not come back', async ({ page }) => {
  await openCard(page);
  await questionBox(page).fill('wiped');
  await close(page);
  await openCard(page);
  await questionBox(page).fill('');
  await close(page);
  await openCard(page);
  await expect(questionBox(page)).toHaveValue('');
  await questionBox(page).fill('Why?');
  await close(page);
  await openCard(page);
  await release();
  await questionBox(page).press('Enter');
  await expect(answer(page)).toContainText('before the heat');
  await close(page);
  await openCard(page);
  await expect(questionBox(page)).toHaveValue('');
});

test('another chat does not get it, and the chat it was typed in still has it', async ({ page }) => {
  await openCard(page);
  await questionBox(page).fill('about tomatoes');
  await page.evaluate(() => history.pushState({}, '', '/chat/roses'));
  await expect(card(page)).toHaveCount(0);
  await openCard(page);
  await expect(questionBox(page)).toHaveValue('');
  await page.evaluate(() => history.pushState({}, '', '/chat/tomatoes'));
  await expect(card(page)).toHaveCount(0);
  await openCard(page);
  await expect(questionBox(page)).toHaveValue('about tomatoes');
});

test('on a page with no address of its own, it goes when the page is left', async ({ page }) => {
  const move = (path: string) => page.evaluate((path) => history.pushState({}, '', path), path);
  await move('/new');
  await openCard(page);
  await questionBox(page).fill('about a new chat');
  await move('/recents');
  await expect(card(page)).toHaveCount(0);
  await move('/new');
  await openCard(page);
  await expect(questionBox(page)).toHaveValue('');
});
