import { askButton, boxOf, card, expect, quoteText, select, test } from './harness.ts';
import type { Page } from '@playwright/test';

const reply = (page: Page) => page.getByTestId('assistant-message').first();

const startStreaming = (page: Page) =>
  reply(page).evaluate((element) => element.setAttribute('data-is-streaming', 'true'));

const appendParagraph = (page: Page) =>
  reply(page).evaluate((element) => {
    const p = document.createElement('p');
    p.textContent = 'More advice keeps arriving.';
    element.querySelector('#outro')!.after(p);
  });

/** The page throws the selected nodes away and builds new ones with the same words. */
const redraws = {
  'its paragraphs': (page: Page) =>
    reply(page).evaluate((element) => {
      for (const p of element.querySelectorAll('p')) p.replaceWith(p.cloneNode(true));
    }),
  'its text': (page: Page) =>
    reply(page).evaluate((element) => {
      const p = element.querySelector('#water')!;
      p.textContent = p.textContent;
    }),
  'the whole reply': (page: Page) => reply(page).evaluate((element) => element.replaceWith(element.cloneNode(true))),
};

test('Ask works while a reply is streaming', async ({ page }) => {
  await startStreaming(page);
  await select(page, '#water', 'slowly in the morning');
  await appendParagraph(page);
  await askButton(page).click();
  expect(await quoteText(page)).toBe('slowly in the morning');
});

for (const [what, redraw] of Object.entries(redraws)) {
  test(`a shown Ask keeps the passage when the page redraws ${what}`, async ({ page }) => {
    await startStreaming(page);
    await select(page, '#water', 'slowly in the morning');
    await expect(askButton(page)).toBeVisible();
    const before = await boxOf(askButton(page));

    await redraw(page);
    await page.waitForTimeout(400);
    await expect(askButton(page)).toBeVisible();
    expect(await boxOf(askButton(page))).toEqual(before);

    await askButton(page).click();
    expect(await quoteText(page)).toBe('slowly in the morning');
  });
}

test('an open card is unaffected by redraws', async ({ page }) => {
  await select(page, '#water', 'slowly in the morning');
  await askButton(page).click();
  const before = await boxOf(card(page));
  await redraws['the whole reply'](page);
  await page.waitForTimeout(400);
  expect(await quoteText(page)).toBe('slowly in the morning');
  expect(await boxOf(card(page))).toEqual(before);
});

test('after a redraw, Ask still scrolls with the chat and a click elsewhere dismisses it', async ({ page }) => {
  await select(page, '#water', 'slowly in the morning');
  await expect(askButton(page)).toBeVisible();
  await redraws['its paragraphs'](page);
  // With the selection gone, scrolling sends the toolbar away and Ask settles by the text.
  await page.mouse.wheel(0, 10);
  await expect(page.getByRole('toolbar')).toHaveCount(0);
  await page.waitForTimeout(200);
  const before = await boxOf(askButton(page));
  await page.mouse.wheel(0, 40);
  await expect.poll(async () => (await boxOf(askButton(page))).y).toBe(before.y - 40);

  await page.mouse.click(700, 1000);
  await expect(askButton(page)).toHaveCount(0);
});

test('Ask goes when the passage has nowhere left to be', async ({ page }) => {
  await select(page, '#water', 'slowly in the morning');
  await expect(askButton(page)).toBeVisible();
  await page.getByTestId('transcript-list').evaluate((list) => list.remove());
  await expect(askButton(page)).toBeHidden();
});
