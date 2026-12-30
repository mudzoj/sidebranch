import { addApiKey, addKey, answer, askCard, asked, boxOf, card, contextLine, expect, extensionUrl, openCard, questionBox, quoteText, test, explained, holdKey } from './harness.ts';
import type { Locator, Page } from '@playwright/test';

test('without a key, the card offers to add one in place of the question box', async ({ page }) => {
  await openCard(page);
  expect(await quoteText(page)).toBe('slowly in the morning');
  await expect(card(page)).toContainText('To get answers here, add your Anthropic API key. You only need to do this once.');
  await expect(addApiKey(page)).toBeFocused();
  await expect(card(page).getByRole('textbox')).toHaveCount(0);
  await expect(askCard(page)).toBeHidden();
  await expect(contextLine(page)).toBeHidden();
  await expect(card(page).getByRole('button')).toHaveText(['Close', 'Add API key']);

  const opened = page.context().waitForEvent('page');
  await addApiKey(page).click();
  const settings = await opened;
  await settings.waitForURL(await extensionUrl(page.context(), 'options.html'));
  await expect(settings.getByRole('heading', { name: 'Sidebranch settings' })).toBeVisible();
});

const worker = async (page: Page) =>
  page.context().serviceWorkers()[0] ?? page.context().waitForEvent('serviceworker');

test('while it is not yet known whether there is a key, the setup does not flash up', async ({ page }) => {
  // The worker is slow to say.
  await (await worker(page)).evaluate(() => {
    const read = chrome.storage.local.get.bind(chrome.storage.local) as (keys: unknown) => Promise<unknown>;
    const held: (() => void)[] = [];
    (self as any).release = () => held.splice(0).forEach((go) => go());
    (chrome.storage.local as any).get = async (keys: unknown) => {
      await new Promise<void>((go) => held.push(go));
      return read(keys);
    };
  });
  await page.reload();
  await openCard(page);
  await expect(questionBox(page)).toBeFocused();
  await expect(addApiKey(page)).toBeHidden();
  await (await worker(page)).evaluate(() => (self as any).release());
  await expect(addApiKey(page)).toBeFocused();
});

test('a card opened after the extension is reloaded says to reload the page', async ({ page }) => {
  await (await worker(page)).evaluate(() => chrome.runtime.reload()).catch(() => {});
  await page.waitForTimeout(1000);
  await openCard(page);
  await expect(card(page).getByRole('alert')).toHaveText('Sidebranch was updated. Reload this page to continue.');
});

test('after the extension is updated, an open card keeps the question and says to reload', async ({ page }) => {
  await addKey(page);
  // Still finding out about the key, so that nothing has been asked yet.
  await holdKey(page);
  await page.reload();
  const old = await worker(page);
  await openCard(page);
  await questionBox(page).fill('Why?');
  await old.evaluate(() => chrome.runtime.reload()).catch(() => {});
  await page.waitForTimeout(1000);
  await questionBox(page).press('Enter');
  await expect(card(page).getByRole('alert')).toHaveText('Sidebranch was updated. Reload this page to continue.');
  await expect(questionBox(page)).toHaveValue('Why?');
});

test('the question box is ready to type in, without moving the chat', async ({ page }) => {
  await addKey(page);
  await page.locator('#scroller').evaluate((scroller) => (scroller.scrollTop = 30));
  await openCard(page);
  await expect(questionBox(page)).toBeFocused();
  await explained(page);
  await expect(questionBox(page)).toHaveAttribute('placeholder', 'Ask a follow-up...');
  expect(await page.locator('#scroller').evaluate((scroller) => scroller.scrollTop)).toBe(30);
});

test('Shift+Enter adds a line, and nothing blank or half composed is sent', async ({ page, api }) => {
  await addKey(page);
  await openCard(page);
  await explained(page);
  await questionBox(page).press('Enter');
  await questionBox(page).fill('   ');
  await questionBox(page).press('Enter');
  await askCard(page).click();

  await questionBox(page).fill('one');
  await questionBox(page).press('Shift+Enter');
  await page.keyboard.type('two');
  await expect(questionBox(page)).toHaveValue('one\ntwo');
  // Enter that confirms an input method's suggestion.
  await questionBox(page).dispatchEvent('keydown', { key: 'Enter', isComposing: true });
  await questionBox(page).dispatchEvent('keydown', { key: 'Enter', keyCode: 229 });
  await page.waitForTimeout(500);
  // Only the explanation.
  expect(api.asked()).toHaveLength(1);
  await expect(questionBox(page)).toHaveValue('one\ntwo');
});

test('the button sends too, once however often it is pressed', async ({ page, api }) => {
  await addKey(page);
  await openCard(page);
  await explained(page);
  await questionBox(page).fill('Why?');
  await askCard(page).dblclick();
  await expect(answer(page)).toContainText('before the heat');
  await page.waitForTimeout(300);
  expect(api.asked()).toHaveLength(2);
  await expect(asked(page)).toHaveText(['Explain this', 'Why?']);
});

test("typing and pasting in the card are not the page's business", async ({ page }) => {
  await addKey(page);
  await page.evaluate(() => {
    const heard: string[] = ((window as any).heard = []);
    for (const type of ['keydown', 'beforeinput', 'input', 'paste']) {
      document.addEventListener(type, () => heard.push(type));
    }
  });
  await openCard(page);
  await questionBox(page).pressSequentially('why');
  await questionBox(page).evaluate((box) =>
    box.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, composed: true, cancelable: true })),
  );
  expect(await page.evaluate(() => (window as any).heard)).toEqual([]);
});

test('the question box grows to a few lines, then scrolls', async ({ page }) => {
  await addKey(page);
  await openCard(page);
  const height = async () => (await boxOf(questionBox(page))).height;
  const empty = await height();
  await questionBox(page).fill('a\nb\nc');
  const three = await height();
  expect(three).toBeGreaterThan(empty);
  await questionBox(page).fill('a\n'.repeat(30));
  expect(await height()).toBeLessThan(120);
  expect(await questionBox(page).evaluate((box) => box.scrollHeight > box.clientHeight)).toBe(true);
});

for (const [width, height] of [
  [1104, 220],
  [430, 300],
] as const) {
  const inReach = async (page: Page, parts: Locator[]) => {
    await page.setViewportSize({ width, height });
    await page.locator('#water').evaluate((p) => (p.textContent = 'Water them slowly in the morning. '.repeat(4)));
    await openCard(page);
    await expect(async () => {
      for (const part of parts) {
        const box = await boxOf(part);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.right).toBeLessThanOrEqual(width);
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.bottom).toBeLessThanOrEqual(height);
      }
    }).toPass({ timeout: 2000 });
  };

  test(`in a ${width}x${height} window the question and button stay in reach`, async ({ page }) => {
    await addKey(page);
    await inReach(page, [questionBox(page), askCard(page)]);
    await questionBox(page).fill('a\nb\nc\nd\ne\nf');
    await askCard(page).click({ trial: true });
  });

  test(`in a ${width}x${height} window the way to add a key is in reach`, async ({ page }) => {
    await inReach(page, [addApiKey(page)]);
    await addApiKey(page).click({ trial: true });
  });
}
