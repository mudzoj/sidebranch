import { addKey, answer, asked, boxOf, askInCard, card, CHAT_URL, expect, questionBox, test } from './harness.ts';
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
  // Where the answer will be, after the question.
  expect((await boxOf(state(page, 'Thinking...'))).y).toBeGreaterThanOrEqual((await boxOf(asked(page).last())).bottom);
  await expect.poll(() => api.holding).toBe(1);
  api.release();
  await expect(answer(page)).toHaveText('Done now.');
  await expect(stopButton(page)).toBeHidden();
  // Only for screen readers: anyone else can see that it is.
  await expect(card(page).getByText('Answer ready')).toBeAttached();
  expect((await boxOf(card(page).getByText('Answer ready'))).width).toBeLessThanOrEqual(1);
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
  await expect(asked(page)).toHaveText(['Explain this', 'Why?']);
  // Focus stays in the card, where Stop was.
  await expect(questionBox(page)).toBeFocused();
});

test('Stop works while the request waits to be retried, and nothing more is sent', async ({ page, api }) => {
  api.reply({ status: 529, type: 'overloaded_error', headers: { 'retry-after': '2' } });
  await askInCard(page);
  // The explanation, then the question.
  await expect.poll(() => api.asked().length).toBe(2);
  await stopButton(page).click();
  await expect(state(page, 'Stopped')).toBeVisible();
  await page.waitForTimeout(2600);
  expect(api.asked()).toHaveLength(2);
});

for (const [how, leave] of [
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

test('a worker shut down mid-answer leaves a partial answer, the question and Retry', async ({ page, api }) => {
  api.reply({ steps: [{ text: 'Part ' }, { hold: true }] });
  await askInCard(page);
  await expect(answer(page)).toHaveText('Part ');
  const session = await page.context().newCDPSession(page);
  await session.send('ServiceWorker.enable');
  await session.send('ServiceWorker.stopAllWorkers');
  await expect(card(page).getByRole('alert')).toContainText('Lost contact with Sidebranch while answering. Retry.');
  await expect(answer(page)).toHaveText('Part ');
  await expect(asked(page)).toHaveText(['Explain this', 'Why?']);
  await card(page).getByRole('button', { name: 'Retry' }).click();
  await expect(answer(page)).toHaveText('Morning water soaks in before the heat.');
});

test('after Sidebranch is reloaded, an open card says to reload the page', async ({ page }) => {
  await askInCard(page);
  await expect(answer(page)).toContainText('before the heat');
  const worker = page.context().serviceWorkers()[0]!;
  await worker.evaluate(() => setTimeout(() => chrome.runtime.reload(), 50));
  await page.waitForTimeout(1000);
  await questionBox(page).fill('Again?');
  await questionBox(page).press('Enter');
  await expect(card(page)).toContainText('Reload this page to continue.');
  await expect(asked(page)).toHaveText(['Explain this', 'Why?', 'Again?']);
});
