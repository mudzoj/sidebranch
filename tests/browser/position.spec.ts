import { askButton, boxOf, expect, overlaps, select, selectionBox, test } from './harness.ts';
import type { Page } from '@playwright/test';

/** True when the button's middle is within a few pixels of the selected line's. */
async function expectLevel(page: Page) {
  await expect(async () => {
    const button = await boxOf(askButton(page));
    const selection = await selectionBox(page);
    expect(Math.abs(button.y + button.height / 2 - (selection.y + selection.height / 2))).toBeLessThan(3);
  }).toPass({ timeout: 2000 });
}

test('at 1104px Ask fits in the margin right of the reply, level with the selection', async ({ page }) => {
  await select(page, '#water', 'slowly in the morning');
  const button = await boxOf(askButton(page));
  const reply = await boxOf(page.getByTestId('assistant-message').first());
  expect(reply.right).toBe(1036);
  expect(button.x).toBeGreaterThanOrEqual(1036);
  expect(button.right).toBeLessThanOrEqual(1104);
  await expectLevel(page);
});

/** A toolbar like Claude's that turns up, after Ask, exactly where Ask is. */
async function toolbarLandsOn(page: Page, box: { x: number; y: number }) {
  await page.evaluate(({ x, y }) => {
    const holder = document.createElement('div');
    const bar = holder.appendChild(document.createElement('div'));
    bar.style.cssText = `position: fixed; left: ${x - 60}px; top: ${y - 4}px; width: 201px; height: 36px`;
    const toolbar = bar.appendChild(document.createElement('div'));
    toolbar.setAttribute('role', 'toolbar');
    toolbar.append(Object.assign(document.createElement('button'), { textContent: 'Reply' }));
    document.body.append(holder);
  }, box);
}

test('Ask moves out of the way of a toolbar that appears after it', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 900 });
  await select(page, '#water', 'slowly in the morning');
  await expect(page.getByRole('toolbar')).toBeVisible();
  await toolbarLandsOn(page, await boxOf(askButton(page)));

  await expect(async () => {
    const button = await boxOf(askButton(page));
    for (const toolbar of await page.getByRole('toolbar').all()) {
      expect(overlaps(button, await boxOf(toolbar))).toBe(false);
    }
    expect(button.x).toBeGreaterThanOrEqual(0);
    expect(button.right).toBeLessThanOrEqual(900);
  }).toPass({ timeout: 2000 });
});

test('Ask stays with the passage as the chat scrolls, and hides when it leaves', async ({ page }) => {
  await select(page, '#water', 'slowly in the morning');
  const before = await boxOf(askButton(page));
  await page.mouse.wheel(0, 40);
  await expect.poll(async () => (await boxOf(askButton(page))).y).toBe(before.y - 40);
  await expectLevel(page);

  await page.mouse.wheel(0, 600);
  await expect(askButton(page)).toBeHidden();
  await page.mouse.wheel(0, -640);
  await expect(askButton(page)).toBeVisible();
  await expectLevel(page);
});

test('Ask follows the passage when the window is resized', async ({ page }) => {
  await select(page, '#water', 'slowly in the morning');
  await page.setViewportSize({ width: 1400, height: 900 });
  const reply = page.getByTestId('assistant-message').first();
  await expect.poll(async () => (await boxOf(askButton(page))).x - (await boxOf(reply)).right).toBe(4);
  await expectLevel(page);
});
