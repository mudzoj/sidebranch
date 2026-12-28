import { askButton, boxOf, card, drag, expect, expectNoAsk, select, selectAcross, test } from './harness.ts';

test('selecting text in a reply with the mouse shows Ask', async ({ page }) => {
  await select(page, '#water', 'slowly in the morning');
  await expect(askButton(page)).toBeVisible();
});

test('no Ask for a selection running from one reply into another', async ({ page }) => {
  await selectAcross(page, '#outro', '#second-reply');
  await expectNoAsk(page);
});

test('Ask goes away when the selection is cleared', async ({ page }) => {
  await select(page, '#water');
  await expect(askButton(page)).toBeVisible();
  await page.mouse.click(700, 1000);
  await expect(askButton(page)).toHaveCount(0);
});

test('no Ask while the mouse is still dragging', async ({ page }) => {
  const box = (await page.locator('#water').boundingBox())!;
  await page.mouse.move(box.x + 2, box.y + 12);
  await page.mouse.down();
  await page.mouse.move(box.x + 200, box.y + 12, { steps: 5 });
  await expectNoAsk(page);
  await page.mouse.up();
  await expect(askButton(page)).toBeVisible();
});

test('no Ask for user messages, the composer, editable text or whitespace', async ({ page }) => {
  await select(page, '[data-testid="user-message"] p');
  await expectNoAsk(page);

  await page.locator('#composer').selectText();
  await page.keyboard.press('Shift+ArrowLeft');
  await page.waitForTimeout(400);
  await expect(askButton(page)).toHaveCount(0);

  await select(page, '#editable');
  await expectNoAsk(page);

  // Just the gap between two words.
  await select(page, '#water', ' ');
  await expectNoAsk(page);
});

test('a selection made eligible with the keyboard shows Ask', async ({ page }) => {
  // Start with a selection that spills into the next reply, then shrink it with Shift+Arrow.
  await selectAcross(page, '#outro', '#second-reply');
  await expectNoAsk(page);
  await page.keyboard.press('Shift+ArrowUp');
  await expect(askButton(page)).toBeVisible();
});

test('selections across lists and code blocks show Ask', async ({ page }) => {
  await selectAcross(page, '#first-item', '#second-item');
  await expect(askButton(page)).toBeVisible();
  await page.mouse.click(700, 1000);
  await expect(askButton(page)).toHaveCount(0);
  await selectAcross(page, '#water', '#code');
  await expect(askButton(page)).toBeVisible();
});

test('backwards selections show Ask', async ({ page }) => {
  const box = (await page.locator('#water').boundingBox())!;
  await drag(page, { x: box.x + 200, y: box.y + 12 }, { x: box.x + 2, y: box.y + 12 });
  await expect(askButton(page)).toBeVisible();
});

test('a triple-click on the last paragraph of a reply shows Ask', async ({ page }) => {
  await page.locator('#outro').click({ clickCount: 3 });
  await expect(askButton(page)).toBeVisible();
});

test('releasing a drag over the open card ends the drag', async ({ page }) => {
  // Wide enough for the card to sit in the margin, level with the line.
  await page.setViewportSize({ width: 1900, height: 900 });
  await select(page, '#water', 'slowly');
  await askButton(page).click();
  const open = await boxOf(card(page));
  const line = (await page.locator('#water').boundingBox())!;
  const y = line.y + line.height / 2;
  expect(open.y < y && y < open.bottom && open.x > line.x + line.width, 'card is not level with the line').toBe(true);

  await drag(page, { x: line.x + 2, y }, { x: open.x + 4, y });
  // The release must have ended the drag, or later selections (here one the
  // mouse had no part in) would be ignored.
  await page.evaluate(() => getSelection()!.selectAllChildren(document.querySelector('#outro')!));
  await expect(askButton(page)).toBeVisible();
});

test('a drag whose release never arrives does not leave later selections ignored', async ({ page }) => {
  const line = (await page.locator('#water').boundingBox())!;
  await page.mouse.move(line.x + 2, line.y + 12);
  await page.mouse.down();
  // As after Alt+Tab mid-drag: the window loses focus and no release is ever seen.
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.evaluate(() => getSelection()!.selectAllChildren(document.querySelector('#outro')!));
  await expect(askButton(page)).toBeVisible();
});
