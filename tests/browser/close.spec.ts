import { addApiKey, addKey, askButton, CHAT_URL, card, expect, questionBox, select, test } from './harness.ts';
import type { Page } from '@playwright/test';

const scrollTop = (page: Page) => page.locator('#scroller').evaluate((scroller) => scroller.scrollTop);
const close = (page: Page) => card(page).getByRole('button', { name: 'Close' });

async function openCard(page: Page) {
  await select(page, '#water', 'slowly in the morning');
  await askButton(page).click();
  await expect(card(page)).toBeVisible();
}

test.describe('without a key', () => {
  test('Esc closes the card from its button, and focus goes back', async ({ page }) => {
    await select(page, '#water', 'slowly in the morning');
    await page.locator('nav a').focus();
    await askButton(page).click();
    await expect(addApiKey(page)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(card(page)).toHaveCount(0);
    await expect(page.locator('nav a')).toBeFocused();
  });
});

test.beforeEach(({ page }, info) => (info.titlePath.includes('without a key') ? undefined : addKey(page)));

for (const [how, act] of [
  ['the Close button', (page: Page) => close(page).click()],
  ['Esc', (page: Page) => page.keyboard.press('Escape')],
] as const) {
  test(`${how} closes the card, leaving the chat where it was`, async ({ page }) => {
    await page.locator('#scroller').evaluate((scroller) => (scroller.scrollTop = 30));
    await openCard(page);
    await expect(questionBox(page)).toBeFocused();
    expect(await scrollTop(page)).toBe(30);

    await act(page);
    await expect(card(page)).toHaveCount(0);
    await expect(askButton(page)).toHaveCount(0);
    expect(await scrollTop(page)).toBe(30);
  });
}

test('closing returns focus to where it was', async ({ page }) => {
  await select(page, '#water', 'slowly in the morning');
  await page.locator('nav a').focus();
  await askButton(page).click();
  await expect(questionBox(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('nav a')).toBeFocused();
});

/** Records every key event the page's own listeners get to see. */
const listen = (page: Page) =>
  page.evaluate(() => {
    const heard: string[] = ((window as any).heard = []);
    for (const type of ['keydown', 'keypress', 'keyup']) {
      addEventListener(type, (event) => heard.push(`${type} ${(event as KeyboardEvent).key}`), true);
      document.addEventListener(type, (event) => heard.push(`${type} ${(event as KeyboardEvent).key}`));
    }
  });
const heard = (page: Page) => page.evaluate(() => (window as any).heard as string[]);

test("keys pressed in the card don't reach the page's shortcuts", async ({ page }) => {
  await listen(page);
  await openCard(page);
  await page.keyboard.press('k');
  await page.keyboard.press('Control+Shift+O');
  await page.keyboard.press('Escape');
  await expect(card(page)).toHaveCount(0);
  expect(await heard(page)).toEqual([]);
});

for (const key of ['Enter', 'Space']) {
  test(`${key} on Close closes the card without the page hearing the key`, async ({ page }) => {
    await select(page, '#water', 'slowly in the morning');
    // Focus goes back to a link, which a leaked Enter could also follow.
    await page.locator('nav a').focus();
    await askButton(page).click();
    await close(page).focus();
    await listen(page);

    await page.keyboard.press(key);
    await expect(card(page)).toHaveCount(0);
    await expect(page.locator('nav a')).toBeFocused();
    expect(await heard(page)).toEqual([]);
    expect(page.url()).toBe(CHAT_URL);
  });
}

test('Esc that belongs to an IME composition leaves the card open', async ({ page }) => {
  await openCard(page);
  await page.evaluate(() =>
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true })),
  );
  await page.waitForTimeout(200);
  await expect(card(page)).toBeVisible();
});

test('Esc outside the card still closes it', async ({ page }) => {
  await openCard(page);
  await page.locator('#composer').focus();
  await page.keyboard.press('Escape');
  await expect(card(page)).toHaveCount(0);
});
