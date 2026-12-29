import { addKey, answer, askCard, askInCard, card, CHAT_URL, expect, questionBox, test } from './harness.ts';
import type { Page } from '@playwright/test';

test.beforeEach(async ({ page }) => addKey(page));

const stopButton = (page: Page) => card(page).getByRole('button', { name: 'Stop' });
const state = (page: Page, text: string) => card(page).getByText(text, { exact: true });

test('says it is thinking until text arrives, with a way to stop', async ({ page, api }) => {
  api.reply({ steps: [{ hold: true }, { text: 'Done now.' }] });
  await askInCard(page);
  await expect(state(page, 'Thinking...')).toBeVisible();
  await expect(state(page, 'Thinking...')).toHaveAttribute('aria-live', 'polite');
  await expect(stopButton(page)).toBeVisible();
  await expect.poll(() => api.holding).toBe(1);
  api.release();
  await expect(answer(page)).toHaveText('Done now.');
  await expect(stopButton(page)).toBeHidden();
  await expect(card(page).getByText('Answer ready')).toBeAttached();
});

test('Stop ends the request and keeps what has arrived, marked as stopped', async ({ page, api }) => {
  api.reply({ steps: [{ text: 'Half an ' }, { hold: true }, { text: 'answer.' }] });
  await askInCard(page);
  await expect(answer(page)).toHaveText('Half an ');
  await stopButton(page).click();
  await expect(state(page, 'Stopped')).toBeVisible();
  await expect.poll(() => api.aborted).toBe(1);
  api.release();
  await page.waitForTimeout(300);
  await expect(answer(page)).toHaveText('Half an ');
  await expect(stopButton(page)).toBeHidden();
  await expect(questionBox(page)).toHaveValue('Why?');
  // Focus stays in the card, where Stop was.
  await expect(questionBox(page)).toBeFocused();
});

test('Stop works while the request waits to be retried, and nothing more is sent', async ({ page, api }) => {
  api.reply({ status: 529, type: 'overloaded_error', headers: { 'retry-after': '2' } });
  await askInCard(page);
  await expect.poll(() => api.asked().length).toBe(1);
  await stopButton(page).click();
  await expect(state(page, 'Stopped')).toBeVisible();
  await page.waitForTimeout(2600);
  expect(api.asked()).toHaveLength(1);
});

for (const [how, leave] of [
  ['closing the card', (page: Page) => page.keyboard.press('Escape')],
  ['changing chat', (page: Page) => page.evaluate(() => history.pushState({}, '', '/chat/roses'))],
  ['leaving the page', (page: Page) => page.goto(`${CHAT_URL}?again`)],
] as const) {
  test(`${how} ends the request`, async ({ page, api }) => {
    api.reply({ steps: [{ text: 'Going ' }, { hold: true }] });
    await askInCard(page);
    await expect(answer(page)).toHaveText('Going ');
    await leave(page);
    await expect(card(page)).toHaveCount(0);
    await expect.poll(() => api.aborted).toBe(1);
  });
}

test('asking again ends the first request, and only the new answer shows', async ({ page, api }) => {
  api.reply({ steps: [{ text: 'Old ' }, { hold: true }, { text: 'news.' }] });
  api.reply({ steps: [{ wait: 200 }, { text: 'Fresh.' }] });
  await askInCard(page);
  await expect(answer(page)).toHaveText('Old ');
  await questionBox(page).fill('Another?');
  await askCard(page).click();
  await expect.poll(() => api.aborted).toBe(1);
  api.release();
  await expect(answer(page)).toHaveText('Fresh.');
});

test('a worker shut down mid-answer leaves a partial answer, the question and Retry', async ({ page, api }) => {
  api.reply({ steps: [{ text: 'Part ' }, { hold: true }] });
  await askInCard(page);
  await expect(answer(page)).toHaveText('Part ');
  const session = await page.context().newCDPSession(page);
  await session.send('ServiceWorker.enable');
  await session.send('ServiceWorker.stopAllWorkers');
  await expect(card(page).getByRole('alert')).toContainText('Lost contact with Sidebranch while answering. Retry.');
  await expect(answer(page)).toHaveText('Part ');
  await expect(questionBox(page)).toHaveValue('Why?');
  await card(page).getByRole('button', { name: 'Retry' }).click();
  await expect(answer(page)).toHaveText('Morning water soaks in before the heat.');
});

test('after Sidebranch is reloaded, an open card says to reload the page', async ({ page }) => {
  await askInCard(page);
  await expect(answer(page)).toContainText('before the heat');
  const worker = page.context().serviceWorkers()[0]!;
  await worker.evaluate(() => setTimeout(() => chrome.runtime.reload(), 50));
  await page.waitForTimeout(1000);
  await questionBox(page).press('Enter');
  await expect(card(page)).toContainText('Reload this page to continue.');
  await expect(questionBox(page)).toHaveValue('Why?');
});

test('opening a card on another passage ends the request', async ({ page, api }) => {
  api.reply({ steps: [{ text: 'Going ' }, { hold: true }] });
  await askInCard(page);
  await expect(answer(page)).toHaveText('Going ');
  // By script, as the card may be over the rest of the chat.
  await page.evaluate(() => getSelection()!.selectAllChildren(document.querySelector('[data-testid="assistant-message"] p')!));
  // Ask beside the passage, not the card's own.
  await page.locator('sidebranch-root button.ask').click();
  await expect.poll(() => api.aborted).toBe(1);
  await expect(answer(page)).toBeHidden();
});
