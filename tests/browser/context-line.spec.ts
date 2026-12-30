import { addKey, CHAT_URL, collect, contextLine, expect, openCard, test, holdKey } from './harness.ts';
import type { Page } from '@playwright/test';

// The line is about what will be sent, so it needs a key to send with.
test.beforeEach(async ({ page }) => {
  await addKey(page);
  // Not yet known to the page, so that the card shows what would be sent without sending it.
  await holdKey(page);
  // As a chat just opened, before anything has been read from it.
  await page.reload();
});

test('the card says how much of the chat is included', async ({ page }) => {
  await openCard(page);
  await expect(contextLine(page)).toHaveText('Includes 3 messages, text only');
  await expect(contextLine(page)).toHaveAttribute('aria-live', 'polite');
});

test('says when the chat has images, which are left out', async ({ page }) => {
  await page.goto(`${CHAT_URL}?rich`);
  await openCard(page);
  await expect(contextLine(page)).toHaveText("Includes 5 messages, text only. Images and files aren't included.");
});

test('an image counts even in a message with no words, and a favicon in a link does not', async ({ page }) => {
  await page.locator('[data-index="2"] [data-testid="assistant-message"]').evaluate((message) => {
    message.innerHTML = '<p>See <a href="https://example.com"><img alt="" width="12" height="12">source</a></p>';
  });
  await openCard(page);
  await expect(contextLine(page)).toHaveText('Includes 3 messages, text only');
});

test('a file sent by itself counts as a message, with its file left out', async ({ page }) => {
  // No text bubble at all.
  await page.locator('[data-index="0"] article').evaluate((article) => {
    article.innerHTML = '<div data-testid="file-thumbnail">notes.pdf</div>';
  });
  await openCard(page);
  await expect(contextLine(page)).toHaveText("Includes 3 messages, text only. Images and files aren't included.");
  const [first] = (await collect(page)).messages;
  expect(first).toMatchObject({ position: 1, role: 'user', text: '', omitted: ['file'] });
});

const strip = (page: Page, ...attributes: string[]) =>
  page.evaluate((attributes) => {
    for (const name of attributes) {
      document.querySelectorAll(`[${name}]`).forEach((element) => element.removeAttribute(name));
    }
  }, attributes);

test('without positions on the messages, the rows of the list give them', async ({ page }) => {
  await strip(page, 'data-message-position');
  // Only the middle message is left, so its position comes from its row.
  await page.locator('[data-index="2"]').evaluate((row) => row.remove());
  await openCard(page);
  await expect(contextLine(page)).toHaveText('Includes 2 of 3 messages. Scroll down to include more.');
  expect((await collect(page)).messages.map((m) => m.position)).toEqual([1, 2]);
});

test('without a count, the chat is not claimed to be complete', async ({ page }) => {
  await strip(page, 'data-message-count');
  await openCard(page);
  await expect(contextLine(page)).toHaveText('Includes the 3 messages loaded so far, text only');
});

test('without any markers, what is shown is what is included', async ({ page }) => {
  await strip(page, 'data-message-count', 'data-message-position', 'data-index');
  await openCard(page);
  await expect(contextLine(page)).toHaveText('Includes the 3 messages loaded so far, text only');
  expect((await collect(page)).messages.map((m) => [m.position, m.role])).toEqual([
    [1, 'user'],
    [2, 'assistant'],
    [3, 'assistant'],
  ]);
});
