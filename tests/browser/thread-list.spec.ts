import { addKey, answer, askButton, askInCard, asked, boxOf, card, expect, overlaps, questionBox, quote, select, test, explained, holdKey, highlighted } from './harness.ts';
import type { Page } from '@playwright/test';

test.beforeEach(async ({ page }) => addKey(page));

const listButton = (page: Page) => page.getByRole('button', { name: /^Side threads \(\d+\)$/ });
const list = (page: Page) => page.getByRole('dialog', { name: 'Side threads' });
const entries = (page: Page) => list(page).getByRole('listitem');
const open = (page: Page, question: string) => list(page).getByRole('button', { name: new RegExp(`^(?!Delete).*${question}`) });
const remove = (page: Page, question: string) => list(page).getByRole('button', { name: `Delete thread: ${question}` });

/** Starts a thread on all of the first text in `selector`, then closes the card. */
async function thread(page: Page, selector: string, question: string) {
  await select(page, selector);
  await askButton(page).click();
  await explained(page);
  await questionBox(page).fill(question);
  await questionBox(page).press('Enter');
  await expect(answer(page)).toContainText('before the heat');
  await page.keyboard.press('Escape');
  await expect(card(page)).toHaveCount(0);
}

test('a button counts the threads, once there are any, and lists them in page order', async ({ page }) => {
  await askInCard(page, 'Morning?');
  await page.keyboard.press('Escape');
  await expect(listButton(page)).toHaveText('Side threads (1)');
  await thread(page, '#outro', 'Firm?');
  await thread(page, '#intro', 'Sheltered?');
  await expect(listButton(page)).toHaveText('Side threads (3)');
  await expect(list(page)).toBeHidden();
  await listButton(page).click();
  await expect(entries(page)).toHaveCount(3);
  await expect(entries(page).nth(0)).toContainText('Tomatoes like a warm');
  await expect(entries(page).nth(0)).toContainText('Sheltered?');
  await expect(entries(page).nth(1)).toContainText('Morning?');
  await expect(entries(page).nth(2)).toContainText('Firm?');
});

test('there is no button before anything is asked', async ({ page }) => {
  // Held back, so that the card opens with nothing asked.
  await holdKey(page);
  await page.reload();
  await select(page, '#water');
  await askButton(page).click();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  await expect(listButton(page)).toHaveCount(0);
});

test('choosing a thread opens it and brings its passage into view', async ({ page }) => {
  await thread(page, '#water', 'Morning?');
  await page.locator('#scroller').evaluate((scroller) => (scroller.scrollTop = scroller.scrollHeight));
  await expect(page.locator('#water')).not.toBeInViewport();
  await listButton(page).click();
  await open(page, 'Morning').click();
  await expect(list(page)).toBeHidden();
  await expect(asked(page)).toHaveText(['Explain this', 'Morning?']);
  await expect(page.locator('#water')).toBeInViewport();
  await expect(card(page).getByText("can't be found")).toBeHidden();
});

test('a thread whose passage is gone still opens, and says so', async ({ page }) => {
  await thread(page, '#water', 'Morning?');
  await page.locator('#water').evaluate((p) => p.remove());
  await expect.poll(() => highlighted(page)).toEqual([]);
  await listButton(page).click();
  await open(page, 'Morning').click();
  await expect(quote(page)).toContainText('Water them slowly');
  await expect(card(page).getByText("This passage isn't on screen or can't be found.")).toBeVisible();
  await expect(asked(page)).toHaveText(['Explain this', 'Morning?']);
  await expect(card(page)).toBeInViewport();
});

test('the list works from the keyboard', async ({ page }) => {
  await thread(page, '#water', 'Morning?');
  await listButton(page).focus();
  await page.keyboard.press('Enter');
  await expect(list(page)).toBeVisible();
  await expect(listButton(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(open(page, 'Morning')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(list(page)).toBeHidden();
  await expect(listButton(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(questionBox(page)).toBeFocused();
  // Closing goes back to where the thread was opened from.
  await page.keyboard.press('Escape');
  await expect(listButton(page)).toBeFocused();
});

test('a deleted thread can be brought back until the list is closed', async ({ page }) => {
  await thread(page, '#water', 'Morning?');
  await thread(page, '#outro', 'Firm?');
  await listButton(page).click();
  await remove(page, 'Morning?').click();
  await expect(list(page)).toContainText('Thread deleted.');
  await expect(listButton(page)).toHaveText('Side threads (1)');
  await expect.poll(() => highlighted(page)).toEqual(['Pick fruit while it is still firm.']);
  const undo = list(page).getByRole('button', { name: 'Undo' });
  await expect(undo).toBeFocused();
  await undo.click();
  await expect(listButton(page)).toHaveText('Side threads (2)');
  await expect.poll(async () => (await highlighted(page)).length).toBe(2);

  await remove(page, 'Morning?').click();
  await remove(page, 'Firm?').click();
  await page.keyboard.press('Escape');
  await expect(listButton(page)).toHaveCount(0);
  expect(await highlighted(page)).toEqual([]);
});

test('deleting a thread ends its answer once there is no going back, and closes its card', async ({ page, api }) => {
  api.reply({ steps: [{ text: 'Going ' }, { hold: true }] });
  await askInCard(page, 'Morning?');
  await expect(answer(page)).toHaveText('Going ');
  await listButton(page).click();
  await remove(page, 'Morning?').click();
  await expect(card(page)).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(api.aborted).toBe(0);
  // A press elsewhere puts the list away.
  await page.mouse.click(1000, 1100);
  await expect(list(page)).toBeHidden();
  await expect.poll(() => api.aborted).toBe(1);
  await expect(listButton(page)).toHaveCount(0);
});

test('another chat shows none of these threads', async ({ page }) => {
  await thread(page, '#water', 'Morning?');
  await listButton(page).click();
  await page.evaluate(() => history.pushState({}, '', '/chat/roses'));
  await expect(listButton(page)).toHaveCount(0);
  await expect(list(page)).toBeHidden();
  await page.evaluate(() => history.pushState({}, '', '/chat/tomatoes'));
  await expect(listButton(page)).toHaveText('Side threads (1)');
});

for (const [width, height] of [
  [1104, 800],
  [430, 500],
] as const) {
  test(`in a ${width}x${height} window the button covers none of the page's controls`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await thread(page, '#water', 'Morning?');
    await expect(listButton(page)).toBeInViewport({ ratio: 1 });
    // The toolbar over a selection, the message box and a control at the edge.
    await page.evaluate(() => {
      const control = document.body.appendChild(document.createElement('button'));
      control.id = 'edge';
      control.textContent = 'Share';
      control.style.cssText = `position: fixed; right: 0; top: ${innerHeight / 2 - 30}px; width: 140px; height: 60px`;
    });
    await select(page, '#outro');
    await expect(page.getByRole('toolbar')).toBeVisible();
    await expect(async () => {
      const button = await boxOf(listButton(page));
      for (const control of [page.getByRole('toolbar'), page.locator('#composer'), page.locator('#edge')]) {
        expect(overlaps(button, await boxOf(control))).toBe(false);
      }
    }).toPass();
  });
}

const worker = (page: Page) => page.context().serviceWorkers()[0]!;
const failStorage = (page: Page) =>
  worker(page).evaluate(() => {
    chrome.storage.local.remove = () => Promise.reject(new Error('no'));
  });

test('a thread that cannot be deleted comes back, and it says so', async ({ page }) => {
  await thread(page, '#water', 'Morning?');
  await thread(page, '#outro', 'Firm?');
  await failStorage(page);
  await listButton(page).click();
  await remove(page, 'Morning?').click();
  await remove(page, 'Firm?').click();
  await page.keyboard.press('Escape');
  const notice = page.getByRole('status').filter({ hasText: "Couldn't delete that side thread. Try again." });
  await expect(notice).toHaveCount(1);
  await expect(listButton(page)).toHaveText('Side threads (2)');
  await expect.poll(async () => (await highlighted(page)).length).toBe(2);
  await notice.getByRole('button', { name: 'Dismiss' }).click();
  await expect(notice).toHaveCount(0);
  await page.reload();
  await expect(listButton(page)).toHaveText('Side threads (2)');
});

test('a delete tried after Sidebranch is reloaded says to reload the page', async ({ page }) => {
  await thread(page, '#water', 'Morning?');
  await listButton(page).click();
  await remove(page, 'Morning?').click();
  await worker(page).evaluate(() => chrome.runtime.reload()).catch(() => {});
  await page.waitForTimeout(1000);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('status').filter({ hasText: 'Sidebranch was updated. Reload this page to continue.' })).toBeVisible();
  await expect(listButton(page)).toHaveText('Side threads (1)');
  await expect.poll(() => highlighted(page)).toEqual(['Water them slowly in the morning so the roots drink before the heat.']);
});
