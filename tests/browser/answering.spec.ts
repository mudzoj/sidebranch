import { addKey, contextLine, asked, conversation, askButton, askInCard, askCard, answer, addApiKey, boxOf, select, card, quote, expect, KEY, keyBox, openCard, openSettings, questionBox, test, explained, holdKey } from './harness.ts';
import type { Page } from '@playwright/test';

test('with a key, Enter answers inside the card, under the quote', async ({ page, api }) => {
  await addKey(page);
  await openCard(page);
  await explained(page);
  await questionBox(page).fill('Why the morning?');
  await questionBox(page).press('Enter');
  await expect(answer(page)).toHaveText('Morning water soaks in before the heat.');
  await expect(answer(page)).not.toContainText('SECRET THOUGHTS');

  // The question shows above its answer, and the box is ready for the next.
  await expect(asked(page)).toHaveText(['Explain this', 'Why the morning?']);
  await expect(questionBox(page)).toHaveValue('');
  await expect(askCard(page)).toBeVisible();
  await expect(addApiKey(page)).toBeHidden();
  expect(page.context().pages()).toHaveLength(1);

  // The explanation, then the question.
  const [sent, next, ...more] = api.asked();
  expect(more).toEqual([]);
  expect(sent!.headers.authorization).toBe(`Bearer ${KEY}`);
  expect(sent!.headers['anthropic-beta']).toBe('server-side-fallback-2026-07-01');
  expect(sent!.headers['anthropic-version']).toBeTruthy();
  expect(sent!.body.model).toBe('claude-sonnet-5-6');
  expect(sent!.body.fallbacks).toBe('default');
  expect(sent!.body.output_config).toEqual({ effort: 'low' });
  expect(sent!.body.stream).toBe(true);
  const [chat, ask] = sent!.body.messages[0].content;
  expect(chat.cache_control).toEqual({ type: 'ephemeral' });
  expect(chat.text).toContain('(3 messages, text only):');
  expect(chat.text).toContain('How should I look after tomato plants?');
  expect(ask.cache_control).toEqual({ type: 'ephemeral' });
  expect(ask.text).toContain('> slowly in the morning');
  expect(ask.text).toContain('Explain this');
  expect(next!.body.messages[0].content[0].text).toBe(chat.text);
  expect(next!.body.messages.at(-1).content[0]).toEqual({ type: 'text', text: 'Why the morning?', cache_control: { type: 'ephemeral' } });
});

test('a card already open turns into the question box when a key is saved', async ({ page, api }) => {
  await openCard(page);
  await expect(addApiKey(page)).toBeFocused();
  const settings = await openSettings(page.context());
  await keyBox(settings).fill(KEY);
  await settings.getByRole('button', { name: 'Save' }).click();
  await page.bringToFront();
  await expect(questionBox(page)).toBeFocused();
  await expect(askCard(page)).toBeVisible();
  await expect(addApiKey(page)).toBeHidden();
  await expect(quote(page)).toHaveText('slowly in the morning');
  await explained(page);
  await expect(contextLine(page)).toHaveText('Includes 3 messages from when you started this thread.');
  await page.keyboard.type('Why?');
  await page.keyboard.press('Enter');
  await expect(answer(page)).toContainText('before the heat');
  expect(api.asked()).toHaveLength(2);
});

async function removeKey(page: Page) {
  const settings = await openSettings(page.context());
  await settings.getByRole('button', { name: 'Remove key' }).click();
  await expect(settings.getByRole('status')).toHaveText('Key removed.');
  await settings.close();
  await page.bringToFront();
}

test('if the key is removed, what was typed is kept for when there is one again', async ({ page }) => {
  await addKey(page);
  await openCard(page);
  await questionBox(page).fill('half typed');
  await removeKey(page);
  await expect(addApiKey(page)).toBeFocused();
  await expect(questionBox(page)).toBeHidden();
  await expect(askCard(page)).toBeHidden();
  await expect(contextLine(page)).toBeHidden();

  await addKey(page);
  await expect(questionBox(page)).toHaveValue('half typed');
  await expect(questionBox(page)).toBeFocused();
});

test('a key saved while the keyboard is in the chat leaves it there', async ({ page }) => {
  await openCard(page);
  await page.locator('#composer').focus();
  await addKey(page);
  await expect(askCard(page)).toBeVisible();
  await expect(page.locator('#composer')).toBeFocused();
});

test('without a key, a thread can still be read, with how to add one below it', async ({ page }) => {
  await addKey(page);
  await askInCard(page, 'Why the morning?');
  await expect(answer(page)).toContainText('before the heat');
  await card(page).getByRole('button', { name: 'Close' }).click();
  await removeKey(page);
  await select(page, '#water', 'slowly in the morning');
  await askButton(page).click();
  await expect(asked(page)).toHaveText(['Explain this', 'Why the morning?']);
  await expect(answer(page)).toContainText('before the heat');
  await expect(addApiKey(page)).toBeFocused();
  await expect(questionBox(page)).toBeHidden();
  expect((await boxOf(addApiKey(page))).y).toBeGreaterThan((await boxOf(conversation(page))).bottom - 1);
});

test('Retry is offered only while there is a key to retry with', async ({ page, api }) => {
  await addKey(page);
  api.reply({ status: 400, type: 'invalid_request_error' });
  await askInCard(page);
  const retry = card(page).getByRole('button', { name: 'Retry' });
  await retry.focus();
  await removeKey(page);
  await expect(addApiKey(page)).toBeFocused();
  await expect(retry).toBeHidden();
  // Nor on the card opened afresh.
  await card(page).getByRole('button', { name: 'Close' }).click();
  await select(page, '#water', 'slowly in the morning');
  await askButton(page).click();
  await expect(card(page).getByRole('alert')).toContainText("Anthropic couldn't take this request.");
  await expect(retry).toBeHidden();

  await addKey(page);
  await retry.click();
  await expect(answer(page)).toContainText('before the heat');
});

test('the chosen model is the one asked, with no fallback for Haiku', async ({ page, api }) => {
  await addKey(page);
  const settings = await openSettings(page.context());
  await settings.getByRole('radio', { name: 'Haiku 5.5' }).check();
  await expect(settings.getByRole('status')).toHaveText('Now answering with Haiku 5.5.');
  await page.bringToFront();
  await askInCard(page);
  await expect(answer(page)).toContainText('before the heat');
  // The explanation and the question alike.
  expect(api.asked()).toHaveLength(2);
  for (const sent of api.asked()) {
    expect(sent.body.model).toBe('claude-haiku-5-5');
    expect(sent.body.fallbacks).toBeUndefined();
    expect(sent.headers['anthropic-beta']).toBeUndefined();
  }
});

test('several tabs can ask at once, each getting its own answer', async ({ page, api }) => {
  await addKey(page);
  const other = await page.context().newPage();
  await other.goto(page.url());
  api.reply({ steps: [{ text: 'First ' }, { hold: true }, { text: 'tab.' }] });
  await page.bringToFront();
  await askInCard(page, 'One?');
  await expect(answer(page)).toHaveText('First ');
  await other.bringToFront();
  // Another passage: the same one would open the first tab's thread.
  await select(other, '#outro');
  await askButton(other).click();
  await questionBox(other).fill('Two?');
  await questionBox(other).press('Enter');
  await expect(answer(other)).toHaveText('Morning water soaks in before the heat.');
  api.release();
  await expect(answer(page)).toHaveText('First tab.');
});

test('the answer shows its Markdown, and the whole of it can be copied', async ({ page, api, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await addKey(page);
  api.reply({ steps: [{ text: '- **Early**\n- ' }, { hold: true }, { text: 'Late' }] });
  await askInCard(page);
  await expect(answer(page).locator('strong')).toHaveText('Early');
  const copy = card(page).locator('.turn').last().getByRole('button', { name: 'Copy answer' });
  await expect(copy).toBeHidden();
  api.release();
  await expect(answer(page).getByRole('listitem')).toHaveText(['Early', 'Late']);
  await copy.click();
  expect((await page.evaluate(() => navigator.clipboard.readText())).replace(/\r/g, '')).toBe('- **Early**\n- Late');
  // Only changes of state are announced, not the answer as it arrives.
  expect(await answer(page).evaluate((box) => box.closest('[aria-live]'))).toBeNull();
});

const lines = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => `Line ${from + i}.\n\n`).join('');

test('the answer is followed only while the reader is at its end', async ({ page, api }) => {
  await addKey(page);
  api.reply({ steps: [{ text: lines(0, 60) }, { hold: true }, { text: lines(60, 90) }, { hold: true }, { text: lines(90, 120) }] });
  await askInCard(page);
  const box = conversation(page);
  const fromEnd = () => box.evaluate((box) => box.scrollHeight - box.scrollTop - box.clientHeight);
  await expect(box).toContainText('Line 59.');
  await expect.poll(fromEnd).toBeLessThan(2);

  await box.evaluate((box) => (box.scrollTop = 40));
  api.release();
  await expect(box).toContainText('Line 89.');
  expect(await box.evaluate((box) => box.scrollTop)).toBe(40);

  await box.evaluate((box) => (box.scrollTop = box.scrollHeight));
  api.release();
  await expect(box).toContainText('Line 119.');
  await expect.poll(fromEnd).toBeLessThan(2);
});

test('the passage shrinks to two lines once there is an answer, which gets the room', async ({ page, api }) => {
  await addKey(page);
  api.explain({ steps: [{ text: lines(0, 30) }] });
  // Held back, so that the card can be measured before there is an answer.
  const release = await holdKey(page);
  await page.reload();
  await page.locator('#water').evaluate((p) => (p.textContent = 'Water them slowly in the morning. '.repeat(12)));
  await select(page, '#water');
  await askButton(page).click();
  const before = (await boxOf(quote(page))).height;
  await release();
  await expect(answer(page)).toContainText('Line 29.');
  const after = (await boxOf(quote(page))).height;
  expect(after).toBeLessThan(before);
  expect(after).toBeLessThan(55);
  expect((await boxOf(conversation(page))).height).toBeGreaterThan(200);
});

for (const [width, height] of [
  [1104, 220],
  [430, 300],
] as const) {
  test(`in a ${width}x${height} window an answer, Stop and the question stay in reach`, async ({ page, api }) => {
    await addKey(page);
    await page.setViewportSize({ width, height });
    api.reply({ steps: [{ text: lines(0, 30) }, { hold: true }] });
    await openCard(page);
    await explained(page);
    await questionBox(page).fill('Why?');
    await questionBox(page).press('Enter');
    await expect(answer(page)).toContainText('Line 29.');
    for (const part of [card(page).getByRole('button', { name: 'Stop' }), questionBox(page)]) {
      await part.scrollIntoViewIfNeeded();
      const box = await boxOf(part);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.bottom).toBeLessThanOrEqual(height);
      expect(box.right).toBeLessThanOrEqual(width);
    }
  });
}
