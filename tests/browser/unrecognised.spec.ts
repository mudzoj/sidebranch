import { CHAT_URL, drag, expect, select, selectAcross, test } from './harness.ts';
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
  await page.waitForTimeout(2400);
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

  // Starting outside the sidebar, so only where the drag ends gives it away.
  await selectAcross(page, '#intro', 'nav a');
  const ends = await page.evaluate(() => {
    const selection = getSelection()!;
    return { text: selection.toString(), inLink: document.querySelector('nav a')!.contains(selection.focusNode) };
  });
  expect(ends.text).not.toBe('');
  expect(ends.inLink, 'the drag did not end in the sidebar').toBe(true);
  await expectNoNotice(page);
});

for (const [where, from, to] of [
  ['a user message', '#intro', '[data-testid="user-message"] p'],
  ['editable text', '#second-reply', '#editable'],
] as const) {
  test(`stays quiet for a drag that ends in ${where}`, async ({ page }) => {
    await unmarkReplies(page);
    const start = (await page.locator(from).boundingBox())!;
    const end = (await page.locator(to).boundingBox())!;
    await drag(page, { x: start.x + 120, y: start.y + 12 }, { x: end.x + 40, y: end.y + 12 });
    const ends = await page.evaluate(([to]) => document.querySelector(to!)!.contains(getSelection()!.focusNode), [to]);
    expect(ends, 'the drag did not end where intended').toBe(true);
    await expectNoNotice(page);
  });
}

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

test('stays quiet while the page says it is busy', async ({ page }) => {
  await unmarkReplies(page);
  await page.locator('main').evaluate((main) => main.setAttribute('aria-busy', 'true'));
  await select(page, '#water');
  await expectNoNotice(page);
});

for (const [what, act] of [
  ['the selection is cleared', (page: Page) => page.mouse.click(700, 1000)],
  ['focus moves to an input', (page: Page) => page.locator('#composer').focus()],
] as const) {
  test(`stays quiet if ${what} during the wait`, async ({ page }) => {
    await unmarkReplies(page);
    await select(page, '#water');
    await page.waitForTimeout(500);
    await act(page);
    await expectNoNotice(page);
  });
}
