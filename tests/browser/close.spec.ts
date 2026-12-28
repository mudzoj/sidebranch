import { askButton, card, expect, select, test } from './harness.ts';
import type { Page } from '@playwright/test';

const scrollTop = (page: Page) => page.locator('#scroller').evaluate((scroller) => scroller.scrollTop);
const close = (page: Page) => card(page).getByRole('button', { name: 'Close' });

async function openCard(page: Page) {
  await select(page, '#water', 'slowly in the morning');
  await askButton(page).click();
  await expect(card(page)).toBeVisible();
}

for (const [how, act] of [
  ['the Close button', (page: Page) => close(page).click()],
  ['Esc', (page: Page) => page.keyboard.press('Escape')],
] as const) {
  test(`${how} closes the card, leaving the chat where it was`, async ({ page }) => {
    await page.locator('#scroller').evaluate((scroller) => (scroller.scrollTop = 30));
    await openCard(page);
    await expect(close(page)).toBeFocused();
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
  await expect(close(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('nav a')).toBeFocused();
});

test("keys pressed in the card don't reach the page's shortcuts", async ({ page }) => {
  await page.evaluate(() => {
    const heard: string[] = ((window as any).heard = []);
    for (const type of ['keydown', 'keypress', 'keyup']) {
      addEventListener(type, (event) => heard.push((event as KeyboardEvent).key), true);
      document.addEventListener(type, (event) => heard.push((event as KeyboardEvent).key));
    }
  });
  await openCard(page);
  await page.keyboard.press('k');
  await page.keyboard.press('Control+Shift+O');
  await page.keyboard.press('Escape');
  await expect(card(page)).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).heard)).toEqual([]);
});
