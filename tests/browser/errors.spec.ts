import { addKey, answer, asked, askInCard, card, expect, extensionUrl, questionBox, test } from './harness.ts';
import type { Reply } from './fake-api.ts';
import type { Page } from '@playwright/test';

test.beforeEach(async ({ page }) => addKey(page));

const problem = (page: Page) => card(page).getByRole('alert');
const retry = (page: Page) => card(page).getByRole('button', { name: 'Retry' });
const openSettingsButton = (page: Page) => card(page).getByRole('button', { name: 'Open settings' });

test('a key that stops working points to settings', async ({ page, api }) => {
  api.reply({ status: 401, type: 'authentication_error', message: 'invalid x-api-key' });
  await askInCard(page);
  await expect(problem(page)).toHaveText("Anthropic didn't accept your API key. Check it in settings.");
  await expect(retry(page)).toBeHidden();
  await expect(asked(page)).toHaveText(['Explain this', 'Why?']);
  const opened = page.context().waitForEvent('page');
  await openSettingsButton(page).click();
  await (await opened).waitForURL(await extensionUrl(page.context(), 'options.html'));
});

const refusedOutright: [string, Reply, string][] = [
  ['no credits', { status: 402, type: 'billing_error' }, 'out of credits'],
  ['a rate limit', { status: 429, type: 'rate_limit_error', headers: { 'x-should-retry': 'false' } }, 'Too many requests'],
  ['an overloaded API', { status: 529, type: 'overloaded_error', headers: { 'x-should-retry': 'false' } }, 'overloaded'],
];
for (const [name, reply, words] of refusedOutright) {
  test(`${name} says so, and Retry asks again`, async ({ page, api }) => {
    api.reply(reply);
    await askInCard(page);
    await expect(problem(page)).toContainText(words);
    await retry(page).click();
    await expect(answer(page)).toHaveText('Morning water soaks in before the heat.');
    await expect(problem(page)).toBeHidden();
  });
}

test('a chat too long for the model is said to be, with nothing trimmed or retried', async ({ page, api }) => {
  api.reply({ status: 400, type: 'invalid_request_error', message: 'prompt is too long: 1200000 tokens > 1000000 maximum' });
  await askInCard(page);
  await expect(problem(page)).toContainText('This chat is too long for this model');
  await expect(retry(page)).toBeHidden();
  // The explanation, then the question.
  expect(api.asked()).toHaveLength(2);
});

const cutShort: [string, Reply, string, boolean][] = [
  ['an error in mid-answer', { steps: [{ text: 'Part' }, { error: 'overloaded_error' }] }, 'overloaded', true],
  ['a lost connection', { steps: [{ text: 'Part' }, { drop: true }] }, "Couldn't reach Anthropic", true],
  ['a refusal', { steps: [{ text: 'Part' }, { stop: 'refusal' }] }, 'declined to answer', false],
  ['the length limit', { steps: [{ text: 'Part' }, { stop: 'max_tokens' }] }, 'hit the length limit', false],
];
for (const [name, reply, words, canRetry] of cutShort) {
  test(`after ${name} the partial answer stays, marked incomplete`, async ({ page, api }) => {
    api.reply(reply);
    await askInCard(page);
    await expect(problem(page)).toContainText(words);
    await expect(problem(page)).toContainText('The answer above is incomplete.');
    await expect(answer(page)).toHaveText('Part');
    await expect(retry(page)).toBeVisible({ visible: canRetry });
    await expect(asked(page)).toHaveText(['Explain this', 'Why?']);
  });
}

test('when a fallback model takes over mid-answer, the answer simply carries on', async ({ page, api }) => {
  api.reply({ steps: [{ text: 'Water early, ' }, { fallback: true }, { text: 'not at noon.' }] });
  await askInCard(page);
  await expect(answer(page)).toHaveText('Water early, not at noon.');
  await expect(problem(page)).toBeHidden();
});

test('a long wait asked for by a rate limit is not sat through', async ({ page, api }) => {
  api.reply({ status: 429, type: 'rate_limit_error', headers: { 'retry-after': '60' } });
  await askInCard(page);
  await expect(problem(page)).toContainText('Too many requests');
  expect(api.asked()).toHaveLength(2);
});
