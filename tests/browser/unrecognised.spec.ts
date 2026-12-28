import { CHAT_URL, drag, expect, select, test } from './harness.ts';
import type { Page } from '@playwright/test';

const notice = (page: Page) => page.getByRole('status').filter({ hasText: 'Sidebranch' });

/** The layout changes: replies are still there, but no longer marked the way we know. */
const unmarkReplies = (page: Page) =>
  page.evaluate(() => {
    for (const reply of document.querySelectorAll('[data-testid="assistant-message"]')) {
      reply.setAttribute('data-testid', 'response');
    }
  });

/** Long enough that a notice, if one were coming, would be up. */
async function expectNoNotice(page: Page) {
  await page.waitForTimeout(2800);
  await expect(notice(page)).toHaveCount(0);
}

test('says so when replies on a chat page cannot be recognised, and can be dismissed', async ({ page }) => {
  await unmarkReplies(page);
  await select(page, '#water', 'slowly in the morning');

  await expect(notice(page)).toContainText("can't recognise replies here");
  await expect(notice(page)).toContainText('layout may have changed');
  await notice(page).getByRole('button', { name: 'Dismiss' }).click();
  await expect(notice(page)).toHaveCount(0);
});

test('says so only once per chat per page load', async ({ page }) => {
  await unmarkReplies(page);
  await select(page, '#water', 'slowly in the morning');
  await notice(page).getByRole('button', { name: 'Dismiss' }).click();
  await select(page, '#outro');
  await expectNoNotice(page);

  await page.evaluate(() => history.pushState({}, '', '/chat/roses'));
  await select(page, '#intro');
  await expect(notice(page)).toBeVisible();

  // Back to the first chat: the notice leaves with its chat and doesn't return.
  await page.evaluate((url) => history.pushState({}, '', url), CHAT_URL);
  await expect(notice(page)).toHaveCount(0);
  await select(page, '#outro');
  await expectNoNotice(page);
});

test('stays quiet on an empty new chat', async ({ page }) => {
  await unmarkReplies(page);
  await page.evaluate(() => history.pushState({}, '', '/new'));
  await select(page, '#water');
  await expectNoNotice(page);
});

test('stays quiet for selections in inputs, user messages and the sidebar', async ({ page }) => {
  await unmarkReplies(page);
  await page.locator('#composer').selectText();
  await page.keyboard.press('Shift+ArrowLeft');
  await expectNoNotice(page);

  await select(page, '[data-testid="user-message"] p');
  await expectNoNotice(page);

  const link = (await page.locator('nav a').boundingBox())!;
  await drag(page, { x: link.x + link.width + 60, y: link.y + 10 }, { x: link.x + 2, y: link.y + 10 });
  expect(await page.evaluate(() => getSelection()!.toString())).not.toBe('');
  await expectNoNotice(page);
});

test('stays quiet when replies are recognised elsewhere on the page', async ({ page }) => {
  await select(page, '#editable');
  await expectNoNotice(page);
});

test('stays quiet while the chat is still loading', async ({ page }) => {
  await unmarkReplies(page);
  await select(page, '#water');
  await page.waitForTimeout(800);
  await page.evaluate(() => document.querySelector('[data-testid="response"]')!.setAttribute('data-testid', 'assistant-message'));
  await expectNoNotice(page);
});
