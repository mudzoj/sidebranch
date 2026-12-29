import { addKey, askButton, askInCard, askCard, answer, boxOf, select, card, quote, expect, KEY, keyBox, openButton, openCard, openSettings, questionBox, test } from './harness.ts';

test('with a key, Enter answers inside the card, under the quote', async ({ page, api }) => {
  await addKey(page);
  await openCard(page);
  await questionBox(page).fill('Why the morning?');
  await questionBox(page).press('Enter');
  await expect(answer(page)).toHaveText('Morning water soaks in before the heat.');
  await expect(answer(page)).not.toContainText('SECRET THOUGHTS');

  // The question stays, ready to change or ask again.
  await expect(questionBox(page)).toHaveValue('Why the morning?');
  await expect(askCard(page)).toBeVisible();
  await expect(openButton(page)).toBeVisible();
  await expect(card(page).getByRole('button', { name: 'Get answers here instead' })).toBeHidden();
  expect(page.context().pages()).toHaveLength(1);

  const [sent, ...more] = api.asked();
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
  expect(ask.cache_control).toBeUndefined();
  expect(ask.text).toContain('> slowly in the morning');
  expect(ask.text).toContain('Why the morning?');
});

test('a card already open picks up a key being added or removed', async ({ page }) => {
  await openCard(page);
  const link = card(page).getByRole('button', { name: 'Get answers here instead' });
  await expect(link).toBeVisible();
  await expect(askCard(page)).toBeHidden();

  const settings = await openSettings(page.context());
  await keyBox(settings).fill(KEY);
  await settings.getByRole('button', { name: 'Save' }).click();
  await page.bringToFront();
  await expect(askCard(page)).toBeVisible();
  await expect(link).toBeHidden();

  await settings.bringToFront();
  await settings.getByRole('button', { name: 'Remove key' }).click();
  await page.bringToFront();
  await expect(link).toBeVisible();
  await expect(askCard(page)).toBeHidden();
});

test('asking again replaces the answer, and the chat is sent byte for byte the same', async ({ page, api }) => {
  await addKey(page);
  await askInCard(page, 'Why the morning?');
  await expect(answer(page)).toHaveText('Morning water soaks in before the heat.');
  api.reply({ steps: [{ text: 'Twice a week.' }] });
  await questionBox(page).fill('How often?');
  await askCard(page).click();
  await expect(answer(page)).toHaveText('Twice a week.');

  const [first, second] = api.asked().map((request) => request.body);
  expect(second.system).toBe(first.system);
  expect(second.messages[0].content[0]).toEqual(first.messages[0].content[0]);
  expect(second.messages[0].content[1].text).toContain('How often?');
  expect(second.messages).toHaveLength(1);
});

test('the chosen model is the one asked, with no fallback for Haiku', async ({ page, api }) => {
  await addKey(page);
  const settings = await openSettings(page.context());
  await settings.getByRole('radio', { name: 'Haiku 5.5' }).check();
  await expect(settings.getByRole('status')).toHaveText('Now answering with Haiku 5.5.');
  await page.bringToFront();
  await askInCard(page);
  await expect(answer(page)).toContainText('before the heat');
  const [sent] = api.asked();
  expect(sent!.body.model).toBe('claude-haiku-5-5');
  expect(sent!.body.fallbacks).toBeUndefined();
  expect(sent!.headers['anthropic-beta']).toBeUndefined();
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
  await askInCard(other, 'Two?');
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
  const copy = card(page).getByRole('button', { name: 'Copy answer' });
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
  const box = answer(page);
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

test('the passage shrinks to two lines once there is an answer, which gets the room', async ({ page }) => {
  await addKey(page);
  await page.locator('#water').evaluate((p) => (p.textContent = 'Water them slowly in the morning. '.repeat(12)));
  await select(page, '#water');
  await askButton(page).click();
  const before = (await boxOf(quote(page))).height;
  await questionBox(page).fill('Why?');
  await questionBox(page).press('Enter');
  await expect(answer(page)).toContainText('before the heat');
  const after = (await boxOf(quote(page))).height;
  expect(after).toBeLessThan(before);
  expect(after).toBeLessThan(55);
  expect((await boxOf(answer(page))).height).toBeGreaterThan(200);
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
