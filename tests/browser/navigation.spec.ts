import { askButton, card, expect, quoteText, select, test } from './harness.ts';
import type { Page } from '@playwright/test';

async function openCard(page: Page, needle: string) {
  await select(page, '#water', needle);
  await askButton(page).click();
  await expect(card(page)).toBeVisible();
}

test('there is only ever one card', async ({ page }) => {
  await openCard(page, 'slowly in the morning');
  await select(page, '#outro');
  await askButton(page).click();
  await expect(card(page)).toHaveCount(1);
  expect(await quoteText(page)).toBe('Pick fruit while it is still firm.');
});

// Run by the page itself, as claude.ai's router would.
const moves = {
  pushState: (page: Page) => page.evaluate(() => history.pushState({}, '', '/chat/roses')),
  replaceState: (page: Page) => page.evaluate(() => history.replaceState({}, '', '/chat/roses')),
  'the Back button': (page: Page) => page.goBack(),
};

for (const [how, move] of Object.entries(moves)) {
  test(`moving chat with ${how} closes the card and button, and Ask works there`, async ({ page }) => {
    await page.evaluate(() => {
      history.replaceState({}, '', '/chat/roses-before');
      history.pushState({}, '', '/chat/tomatoes');
      (window as any).sameDocument = true;
    });
    await openCard(page, 'slowly in the morning');
    await select(page, '#outro');
    await expect(askButton(page)).toBeVisible();

    await move(page);
    await expect(card(page)).toHaveCount(0);
    await expect(askButton(page)).toHaveCount(0);
    expect(await page.evaluate(() => (window as any).sameDocument), 'the page reloaded').toBe(true);

    await openCard(page, 'the roots drink');
    expect(await quoteText(page)).toBe('the roots drink');
  });
}
