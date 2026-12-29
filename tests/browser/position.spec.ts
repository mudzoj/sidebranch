import { askButton, boxOf, expect, overlaps, select, selectionBox, test } from './harness.ts';
import type { Page } from '@playwright/test';

/** Ask is immediately right of Claude's toolbar, on the same line, and off the selected text. */
async function expectBesideToolbar(page: Page) {
  await expect(async () => {
    await expect(askButton(page)).toBeVisible({ timeout: 100 });
    const button = await boxOf(askButton(page));
    const toolbar = await boxOf(page.getByRole('toolbar'));
    expect(button.x - toolbar.right).toBe(4);
    expect(Math.abs(button.y + button.height / 2 - (toolbar.y + toolbar.height / 2))).toBeLessThan(2);
    expect(overlaps(button, await selectionBox(page))).toBe(false);
  }).toPass({ timeout: 3000 });
}

test("Ask appears right beside Claude's toolbar, without jumping there", async ({ page }) => {
  await select(page, '#water', 'slowly in the morning');
  await expect(askButton(page)).toBeVisible();
  const first = await boxOf(askButton(page));
  await expectBesideToolbar(page);
  await page.waitForTimeout(500);
  expect(await boxOf(askButton(page))).toEqual(first);
});

test('Ask still appears by the selection when no toolbar turns up', async ({ page }) => {
  // The fake toolbar only answers to the mouse and keyboard.
  await page.evaluate(() => getSelection()!.selectAllChildren(document.querySelector('#water')!));
  await expect(askButton(page)).toBeVisible();
  await expect(page.getByRole('toolbar')).toHaveCount(0);
  const button = await boxOf(askButton(page));
  const selection = await selectionBox(page);
  expect(button.y - selection.bottom).toBeGreaterThanOrEqual(0);
  expect(button.y - selection.bottom).toBeLessThan(12);
  expect(button.right).toBeLessThanOrEqual(selection.right + 1);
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
  await expect(askButton(page)).toBeVisible();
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
  await expectBesideToolbar(page);
  const before = await boxOf(askButton(page));
  await page.mouse.wheel(0, 40);
  await expect.poll(async () => (await boxOf(askButton(page))).y).toBe(before.y - 40);
  await expectBesideToolbar(page);

  await page.mouse.wheel(0, 600);
  await expect(askButton(page)).toBeHidden();
  await page.mouse.wheel(0, -640);
  await expect(askButton(page)).toBeVisible();
  await expectBesideToolbar(page);
});

test('Ask follows the passage when the window is resized', async ({ page }) => {
  await select(page, '#water', 'slowly in the morning');
  await page.setViewportSize({ width: 1400, height: 900 });
  await expectBesideToolbar(page);
});
