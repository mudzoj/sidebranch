// With a key, clicking Ask explains the passage without anything being typed.
import { addApiKey, addKey, answers, askCard, asked, card, expect, EXPLAINED, explained, holdKey, openCard, questionBox, test } from './harness.ts';
import type { Page } from '@playwright/test';

test('clicking Ask explains the passage at once, and the box is ready for a follow-up', async ({ page, api }) => {
  await addKey(page);
  await openCard(page);
  await explained(page);
  await expect(asked(page)).toHaveText(['Explain this']);
  await expect(questionBox(page)).toBeFocused();
  await expect(questionBox(page)).toHaveValue('');
  expect(api.asked()).toHaveLength(1);
  expect(api.asked()[0]!.body.messages[0].content[1].text).toBe(
    "The passage I'm asking about, from that chat:\n\n> slowly in the morning\n\nMy question:\n\nExplain this",
  );

  await questionBox(page).fill('Why the morning?');
  await questionBox(page).press('Enter');
  await expect(answers(page)).toHaveText([EXPLAINED, 'Morning water soaks in before the heat.']);
  expect(api.asked()[1]!.body.messages[1].content[0].text).toBe(EXPLAINED);
});

test('a question sent while the explanation arrives stops it and is asked straight away', async ({ page, api }) => {
  await addKey(page);
  api.explain({ steps: [{ text: 'It is about ' }, { hold: true }, { text: 'too much.' }] });
  await openCard(page);
  await expect(answers(page)).toHaveText(['It is about ']);
  await expect(askCard(page)).not.toHaveAttribute('aria-disabled', 'true');
  await questionBox(page).fill('Why the morning?');
  await questionBox(page).press('Enter');
  await expect(answers(page)).toHaveText(['It is about ', 'Morning water soaks in before the heat.']);
  await expect(asked(page)).toHaveText(['Explain this', 'Why the morning?']);
  await expect(card(page)).toContainText('Stopped');
  await expect(questionBox(page)).toHaveValue('');
  await expect.poll(() => api.aborted).toBe(1);
  api.release();
  // What had arrived goes along, marked as cut off.
  expect(api.asked()[1]!.body.messages[1].content[0].text).toBe('It is about \n\n[This answer was cut off here.]');
});

const close = (page: Page) => page.keyboard.press('Escape');

test('reopening a thread, or reloading, does not ask again', async ({ page, api }) => {
  await addKey(page);
  await openCard(page);
  await explained(page);
  await close(page);
  await openCard(page);
  await explained(page);
  await close(page);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Side threads (1)' })).toBeVisible();
  await openCard(page);
  await explained(page);
  await page.waitForTimeout(400);
  expect(api.asked()).toHaveLength(1);
});

test('a failed explanation is left for Retry, not asked again', async ({ page, api }) => {
  await addKey(page);
  api.explain({ status: 400, type: 'invalid_request_error' });
  await openCard(page);
  await expect(card(page).getByRole('alert')).toContainText("Anthropic couldn't take this request.");
  await close(page);
  await openCard(page);
  await page.waitForTimeout(400);
  expect(api.asked()).toHaveLength(1);
  await card(page).getByRole('button', { name: 'Retry' }).click();
  await explained(page);
});

test('while it is not known whether there is a key, it waits, then starts', async ({ page, api }) => {
  await addKey(page);
  const release = await holdKey(page);
  await page.reload();
  await openCard(page);
  await page.waitForTimeout(400);
  expect(api.asked()).toHaveLength(0);
  await release();
  await explained(page);
  expect(api.asked()).toHaveLength(1);
});

test('text already typed about the passage is restored, and nothing is asked over it', async ({ page, api }) => {
  await addKey(page);
  const release = await holdKey(page);
  await page.reload();
  await openCard(page);
  await questionBox(page).fill('half a question');
  await release();
  await page.waitForTimeout(400);
  await close(page);
  await openCard(page);
  await page.waitForTimeout(400);
  await expect(questionBox(page)).toHaveValue('half a question');
  await expect(asked(page)).toHaveCount(0);
  expect(api.asked()).toHaveLength(0);
});

test('a key added while the card is open starts it then', async ({ page, api }) => {
  await openCard(page);
  await expect(addApiKey(page)).toBeFocused();
  expect(api.asked()).toHaveLength(0);
  await addKey(page);
  await explained(page);
  await expect(questionBox(page)).toBeFocused();
  expect(api.asked()).toHaveLength(1);
});
