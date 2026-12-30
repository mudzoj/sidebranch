import { addKey, answer, askInCard, boxOf, card, conversation, expect, overlaps, questionBox, selectionBox, askButton, select, test } from './harness.ts';
import type { Page } from '@playwright/test';

test('a short answer gets a card no taller than it needs', async ({ page }) => {
  await addKey(page);
  await askInCard(page);
  await expect(answer(page)).toHaveText('Morning water soaks in before the heat.');
  const copy = await boxOf(card(page).getByRole('button', { name: 'Copy answer' }));
  expect((await boxOf(questionBox(page))).y - copy.bottom, 'blank under the answer').toBeLessThan(20);
  expect((await boxOf(card(page))).height).toBeLessThan(300);
});

const lines = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => `Line ${from + i}.\n\n`).join('');

/** Asks about the passage, moved `down` the window, and returns where it is. */
async function askLower(page: Page, down: number) {
  await page.addStyleTag({ content: `[data-testid="transcript-list"] { padding-top: ${down}px }` });
  await select(page, '#water', 'slowly in the morning');
  const passage = await selectionBox(page);
  await askButton(page).click();
  await questionBox(page).fill('Why?');
  await questionBox(page).press('Enter');
  return passage;
}

for (const [where, down] of [
  ['near the top', 0],
  ['low down', 800],
] as const) {
  test(`with the passage ${where}, the card grows with the answer on one side of it, then scrolls inside`, async ({ page, api }) => {
    await addKey(page);
    api.reply({
      steps: [{ text: lines(0, 1) }, { hold: true }, { text: lines(1, 6) }, { hold: true }, { text: lines(6, 40) }, { hold: true }],
    });
    const passage = await askLower(page, down);
    const boxes: Awaited<ReturnType<typeof boxOf>>[] = [];
    for (const last of [0, 5, 39]) {
      await expect(answer(page)).toContainText(`Line ${last}.`);
      await page.waitForTimeout(150);
      const box = await boxOf(card(page));
      expect(overlaps(box, passage), 'covers the passage').toBe(false);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.bottom).toBeLessThanOrEqual(1222);
      expect((await boxOf(questionBox(page))).bottom).toBeLessThanOrEqual(box.bottom);
      boxes.push(box);
      api.release();
    }
    const [first, second, third] = boxes;
    expect(first!.height).toBeLessThan(300);
    expect(second!.height).toBeGreaterThan(first!.height + 50);
    expect(third!.height).toBe(520);
    expect(await conversation(page).evaluate((log) => log.scrollHeight > log.clientHeight)).toBe(true);
    // The edge by the passage stays put, and so does the card's place across the page.
    const near = (box: (typeof boxes)[number]) => [box.x, box.y > passage.y ? box.y : box.bottom].map(Math.round);
    expect(boxes.map(near)).toEqual([near(first!), near(first!), near(first!)]);
  });
}

test('the card does not shrink when an answer ends and Stop goes', async ({ page, api }) => {
  await addKey(page);
  api.reply({ steps: [{ text: lines(0, 4) }, { hold: true }] });
  await askInCard(page);
  await expect(answer(page)).toContainText('Line 3.');
  await page.waitForTimeout(150);
  const answering = (await boxOf(card(page))).height;
  await expect(card(page).getByRole('button', { name: 'Stop' })).toBeVisible();
  // What has been said is replaced by less: a list that is still arriving may do that.
  api.release();
  await expect(card(page).getByRole('button', { name: 'Stop' })).toBeHidden();
  await page.waitForTimeout(150);
  expect((await boxOf(card(page))).height).toBeGreaterThanOrEqual(answering);
});

test('the next question starts the card fitting afresh', async ({ page, api }) => {
  await addKey(page);
  api.reply({ status: 400, type: 'invalid_request_error' });
  api.reply({ steps: [{ text: 'Yes.' }] });
  await askInCard(page);
  await expect(card(page).getByRole('button', { name: 'Retry' })).toBeVisible();
  await page.waitForTimeout(150);
  await card(page).getByRole('button', { name: 'Retry' }).click();
  await expect(answer(page)).toHaveText('Yes.');
  await expect(async () => {
    const copy = await boxOf(card(page).getByRole('button', { name: 'Copy answer' }));
    expect((await boxOf(questionBox(page))).y - copy.bottom).toBeLessThan(20);
  }).toPass({ timeout: 2000 });
});

test('the conversation can be scrolled smoothly while the answer is still arriving', async ({ page, api }) => {
  await addKey(page);
  api.reply({ steps: [{ text: lines(0, 40) }, { hold: true }] });
  await askInCard(page);
  await expect(answer(page)).toContainText('Line 39.');
  const log = conversation(page);
  await log.evaluate((log) => log.scrollTo({ top: 120, behavior: 'smooth' }));
  await expect.poll(() => log.evaluate((log) => log.scrollTop), { timeout: 2000 }).toBe(120);
});
