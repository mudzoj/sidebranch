import { addKey, answer, answers, askCard, askInCard, asked, card, contextLine, expect, questionBox, test, EXPLAINED } from './harness.ts';

test.beforeEach(async ({ page }) => addKey(page));

/** Each turn of a request as [who, what], the text of each block. */
const turns = (body: any) => body.messages.map((m: any) => [m.role, ...m.content.map((block: any) => block.text)]);

test('a follow-up joins the conversation, and is sent with what went before', async ({ page, api }) => {
  await askInCard(page, 'Why the morning?');
  await expect(answer(page)).toHaveText('Morning water soaks in before the heat.');
  await expect(questionBox(page)).toHaveValue('');
  await expect(questionBox(page)).toHaveAttribute('placeholder', 'Ask a follow-up...');

  api.reply({ steps: [{ text: 'Twice a week.' }] });
  await questionBox(page).fill('How often?');
  await askCard(page).click();
  await expect(answers(page)).toHaveText([EXPLAINED, 'Morning water soaks in before the heat.', 'Twice a week.']);
  await expect(asked(page)).toHaveText(['Explain this', 'Why the morning?', 'How often?']);

  const [explanation, first, second] = api.asked().map((request) => request.body);
  expect(second.system).toBe(first.system);
  expect(turns(second)).toEqual([
    turns(explanation)[0],
    ['assistant', EXPLAINED],
    ['user', 'Why the morning?'],
    ['assistant', 'Morning water soaks in before the heat.'],
    ['user', 'How often?'],
  ]);
  expect(second.messages[0].content[0]).toEqual(first.messages[0].content[0]);
  // Two breakpoints: after the chat, and at the latest question.
  const marked = (body: any) => body.messages.flatMap((m: any) => m.content).filter((b: any) => b.cache_control);
  expect(marked(second).map((b: any) => b.text)).toEqual([first.messages[0].content[0].text, 'How often?']);
  expect(JSON.stringify(second)).not.toContain('SECRET THOUGHTS');
});

test('the chat stays as it was at the first question, and the card says so', async ({ page, api }) => {
  await askInCard(page);
  await expect(answer(page)).toContainText('before the heat');
  await expect(contextLine(page)).toHaveText('Includes 3 messages from when you started this thread.');
  await page.locator('#second-reply').evaluate((p) => (p.textContent = 'Something the main chat said later.'));
  await page.waitForTimeout(400);
  await questionBox(page).fill('And?');
  await questionBox(page).press('Enter');
  await expect(answers(page)).toHaveCount(3);
  const [, first, second] = api.asked().map((request) => request.body);
  expect(second.messages[0].content[0].text).toBe(first.messages[0].content[0].text);
  expect(JSON.stringify(second)).not.toContain('said later');
});

test('while an answer arrives, typing is allowed but sending waits', async ({ page, api }) => {
  api.reply({ steps: [{ text: 'Going ' }, { hold: true }, { text: 'done.' }] });
  await askInCard(page);
  await expect(answer(page)).toHaveText('Going ');
  await questionBox(page).fill('Next?');
  await questionBox(page).press('Enter');
  await expect(askCard(page)).toHaveAttribute('aria-disabled', 'true');
  await page.waitForTimeout(400);
  expect(api.asked()).toHaveLength(2);
  await expect(questionBox(page)).toHaveValue('Next?');
  await expect.poll(() => api.holding).toBe(1);
  api.release();
  await expect(answer(page)).toHaveText('Going done.');
  await expect(askCard(page)).not.toHaveAttribute('aria-disabled', 'true');
  await questionBox(page).press('Enter');
  await expect(answers(page)).toHaveCount(3);
});

test('Retry asks the failed question again in its place, keeping what has been typed', async ({ page, api }) => {
  api.reply({ status: 529, type: 'overloaded_error', headers: { 'x-should-retry': 'false' } });
  await askInCard(page, 'Why?');
  await expect(card(page).getByRole('alert')).toContainText('overloaded');
  await questionBox(page).fill('half typed');
  await card(page).getByRole('button', { name: 'Retry' }).click();
  await expect(answers(page)).toHaveText([EXPLAINED, 'Morning water soaks in before the heat.']);
  await expect(asked(page)).toHaveText(['Explain this', 'Why?']);
  await expect(questionBox(page)).toHaveValue('half typed');
  const [, first, second] = api.asked().map((request) => request.body);
  expect(second.messages).toEqual(first.messages);
});

test('a question that got no answer is not sent again with the next one', async ({ page, api }) => {
  api.reply({ status: 529, type: 'overloaded_error', headers: { 'x-should-retry': 'false' } });
  await askInCard(page, 'Lost?');
  await expect(card(page).getByRole('alert')).toContainText('overloaded');
  await questionBox(page).fill('Found?');
  await questionBox(page).press('Enter');
  await expect(answer(page)).toContainText('before the heat');
  await expect(asked(page)).toHaveText(['Explain this', 'Lost?', 'Found?']);
  const second = api.asked()[2]!.body;
  // The explanation, its answer and the new question.
  expect(second.messages).toHaveLength(3);
  expect(JSON.stringify(second)).not.toContain('Lost?');
  // What went wrong with the first one still shows beside it.
  await expect(card(page)).toContainText('overloaded');
});
