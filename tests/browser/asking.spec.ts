import { readFileSync } from 'node:fs';
import { boxOf, card, CHAT_URL, composer, expect, NEW_URL, openButton, openCard, questionBox, serveNewChat, test } from './harness.ts';
import type { Page, Route } from '@playwright/test';

/** Asks `question` about some of the chat and returns the tab that opens. */
async function ask(page: Page, question: string) {
  await openCard(page);
  await questionBox(page).fill(question);
  const opened = page.context().waitForEvent('page');
  await questionBox(page).press('Enter');
  const tab = await opened;
  await tab.waitForURL(NEW_URL);
  return tab;
}

const composerText = (tab: Page) => composer(tab).innerText();

test('the question, passage and chat arrive in a new chat, unsent', async ({ page }) => {
  await page.locator('#scroller').evaluate((scroller) => (scroller.scrollTop = 30));
  const tab = await ask(page, 'Why the morning?');

  await expect(composer(tab)).toContainText('Pick fruit while it is still firm.');
  const text = await composerText(tab);
  expect(text.startsWith('Why the morning?')).toBe(true);
  expect(text).toContain('> slowly in the morning');
  // Each part once.
  expect(text.match(/Why the morning/g)).toHaveLength(1);
  expect(text.match(/Here is that chat/g)).toHaveLength(1);
  expect(text).toContain('(3 messages, text only):');
  expect(text).toContain('How should I look after tomato plants?');
  expect(text).toContain('    feed_weekly(feed)');
  // It is the user's to send.
  await tab.waitForTimeout(500);
  expect(await tab.evaluate(() => [(window as any).submitted, (window as any).pastes])).toEqual([0, 2]);

  await expect(card(page)).toHaveCount(0);
  expect(page.url()).toBe(CHAT_URL);
  expect(await page.locator('#scroller').evaluate((scroller) => scroller.scrollTop)).toBe(30);
});

/** How many tabs have been opened beside the chat by the time things settle. */
async function tabsOpened(page: Page) {
  await page.waitForTimeout(500);
  return page.context().pages().length - 1;
}

test('the question box is ready to type in, without moving the chat', async ({ page }) => {
  await page.locator('#scroller').evaluate((scroller) => (scroller.scrollTop = 30));
  await openCard(page);
  await expect(questionBox(page)).toBeFocused();
  await expect(questionBox(page)).toHaveAttribute('placeholder', 'Ask about this...');
  expect(await page.locator('#scroller').evaluate((scroller) => scroller.scrollTop)).toBe(30);
});

test('Shift+Enter adds a line, and nothing blank or half composed is sent', async ({ page }) => {
  await openCard(page);
  await questionBox(page).press('Enter');
  await openButton(page).click();
  await questionBox(page).fill('   ');
  await questionBox(page).press('Enter');
  await openButton(page).click();

  await questionBox(page).fill('one');
  await questionBox(page).press('Shift+Enter');
  await page.keyboard.type('two');
  await expect(questionBox(page)).toHaveValue('one\ntwo');
  // Enter that confirms an input method's suggestion.
  await questionBox(page).dispatchEvent('keydown', { key: 'Enter', isComposing: true });
  await questionBox(page).dispatchEvent('keydown', { key: 'Enter', keyCode: 229 });
  expect(await tabsOpened(page)).toBe(0);
  await expect(card(page)).toBeVisible();
});

test('the button sends too, once however often it is pressed', async ({ page }) => {
  await openCard(page);
  await questionBox(page).fill('Why?');
  await openButton(page).dblclick();
  expect(await tabsOpened(page)).toBe(1);
  await expect(composer(page.context().pages()[1]!)).toContainText('Why?');
});

test("typing and pasting in the card are not the page's business", async ({ page }) => {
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
  test(`in a ${width}x${height} window the question and button stay in reach`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.locator('#water').evaluate((p) => (p.textContent = 'Water them slowly in the morning. '.repeat(4)));
    await openCard(page);
    await questionBox(page).fill('a\nb\nc\nd\ne\nf');
    await expect(async () => {
      for (const part of [questionBox(page), openButton(page)]) {
        const box = await boxOf(part);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.right).toBeLessThanOrEqual(width);
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.bottom).toBeLessThanOrEqual(height);
      }
    }).toPass({ timeout: 2000 });
    await openButton(page).click({ trial: true });
  });
}

const notice = (tab: Page) => tab.getByRole('dialog', { name: 'Sidebranch' });
const COULD_NOT = "Couldn't fill in your question. Copy it, then paste it into the message box.";

test('a box that ignores pasting is typed into instead', async ({ page }) => {
  await serveNewChat(page.context(), 'plain');
  const tab = await ask(page, 'Why the morning?');
  await expect(composer(tab)).toContainText('feed_weekly(feed)');
  expect((await composerText(tab)).match(/Why the morning/g)).toHaveLength(1);
  expect((await composerText(tab)).match(/Here is that chat/g)).toHaveLength(1);
  // A blank line between the parts.
  expect(await composerText(tab)).toMatch(/for context\.\n\n+Here is that chat/);
  await expect(notice(tab)).toHaveCount(0);
});

/** Makes the chat long enough to be turned into an attachment. */
const lengthen = (page: Page) =>
  page.locator('#outro').evaluate((p) => (p.textContent = 'Stake the plant early. '.repeat(100)));

test('when the chat becomes an attachment, the question stays in the box', async ({ page }) => {
  await serveNewChat(page.context(), 'chip');
  await lengthen(page);
  const tab = await ask(page, 'Why the morning?');
  await expect(tab.getByText('PASTED')).toBeVisible();
  await tab.waitForTimeout(4000);
  await expect(notice(tab)).toHaveCount(0);
  await expect(composer(tab)).toContainText('Why the morning?');
  await expect(composer(tab)).toContainText('> slowly in the morning');
  await expect(composer(tab)).not.toContainText('Stake the plant early.');
  // The page's own script got the whole chat.
  expect(await tab.evaluate(() => (window as any).attached)).toContain('Stake the plant early.');
  expect(await tab.evaluate(() => (window as any).pastes)).toBe(2);
});

const MISSING_CHAT = "If you don't see the earlier chat under your question, copy it and paste it in.";

async function copyFrom(tab: Page) {
  await tab.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://claude.ai' });
  await notice(tab).getByRole('button', { name: 'Copy' }).click();
  await expect(notice(tab).getByRole('status')).toHaveText('Copied. Paste it into the message box.');
  return (await tab.evaluate(() => navigator.clipboard.readText())).replace(/\r/g, '');
}

test('if the chat cannot be seen to arrive, only the chat is offered to copy', async ({ page }) => {
  await serveNewChat(page.context(), 'oddchip');
  await lengthen(page);
  const tab = await ask(page, 'Why the morning?');
  await expect(notice(tab).getByRole('status')).toHaveText(MISSING_CHAT, { timeout: 15_000 });
  await expect(composer(tab)).toContainText('Why the morning?');
  const copied = await copyFrom(tab);
  expect(copied).toMatch(/^Here is that chat so far[\s\S]*Stake the plant early\./);
  expect(copied).not.toContain('Why the morning?');
  expect(await tab.evaluate(() => (window as any).pastes)).toBe(2);
});

test('what the user types between the two parts is left whole', async ({ page }) => {
  await serveNewChat(page.context(), 'typing');
  const tab = await ask(page, 'Why the morning?');
  await expect(composer(tab)).toContainText('feed_weekly(feed)');
  const text = await composerText(tab);
  expect(text.startsWith('Why the morning?')).toBe(true);
  expect(text).toMatch(/for context\. And in pots\?\n+Here is that chat so far/);
  await expect(notice(tab)).toHaveCount(0);
});

test('the box is waited for while the app mounts it, and mounts it again', async ({ page }) => {
  await serveNewChat(page.context(), 'late');
  const tab = await ask(page, 'Why?');
  await expect(composer(tab)).toContainText('Why?');
  await tab.waitForTimeout(1000);
  await expect(composer(tab)).toContainText('Why?');
  await expect(notice(tab)).toHaveCount(0);
});

for (const [mode, problem] of [
  ['signedout', COULD_NOT],
  ['swallow', COULD_NOT],
  ['filled', COULD_NOT],
  ['trim', 'Only part of your question went in. Clear the message box, then copy it and paste it.'],
] as const) {
  test(`when the draft can't go in (${mode}), the new chat offers to copy it`, async ({ page }) => {
    await serveNewChat(page.context(), mode);
    const tab = await ask(page, 'Why the morning?');
    await expect(notice(tab).getByRole('status')).toHaveText(problem, { timeout: 15_000 });
    if (mode === 'filled') await expect(composer(tab)).toHaveText('a half-typed thought');

    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://claude.ai' });
    await notice(tab).getByRole('button', { name: 'Copy' }).click();
    await expect(notice(tab).getByRole('status')).toHaveText('Copied. Paste it into the message box.');
    const copied = await tab.evaluate(() => navigator.clipboard.readText());
    expect(copied.replace(/\r/g, '')).toMatch(/^Why the morning\?\n\n[\s\S]*Pick fruit while it is still firm\./);
    await notice(tab).getByRole('button', { name: 'Dismiss' }).click();
    await expect(notice(tab)).toHaveCount(0);
  });
}

test('if copying fails, the text is there to copy by hand', async ({ page }) => {
  await serveNewChat(page.context(), 'signedout');
  const tab = await ask(page, 'Why?');
  await expect(notice(tab)).toBeVisible({ timeout: 15_000 });
  await tab.context().grantPermissions([], { origin: 'https://claude.ai' });
  await notice(tab).getByRole('button', { name: 'Copy' }).click();
  await expect(notice(tab).getByRole('status')).toHaveText(
    "Couldn't copy it. Select the text below and copy it yourself.",
  );
  await expect(notice(tab).getByRole('textbox')).toHaveValue(/^Why\?\n\n/);
});

const worker = async (page: Page) =>
  page.context().serviceWorkers()[0] ?? page.context().waitForEvent('serviceworker');

for (const [what, breakIt] of [
  ['the tab', "chrome.tabs.create = () => Promise.reject(new Error('no'))"],
  ['the draft', "chrome.storage.session.set = () => Promise.reject(new Error('QUOTA_BYTES quota exceeded'))"],
] as const) {
  test(`if ${what} can't be made, the card keeps the question and says so`, async ({ page }) => {
    await (await worker(page)).evaluate(breakIt);
    await openCard(page);
    await questionBox(page).fill('Why?');
    await questionBox(page).press('Enter');
    await expect(card(page).getByRole('alert')).toHaveText(
      "Couldn't open a new chat. Your question is still here, so you can try again.",
    );
    await expect(questionBox(page)).toHaveValue('Why?');
    expect(await tabsOpened(page)).toBe(0);
  });
}

test('after the extension is updated, the card says to reload the page', async ({ page }) => {
  const old = await worker(page);
  await openCard(page);
  await questionBox(page).fill('Why?');
  await old.evaluate(() => chrome.runtime.reload()).catch(() => {});
  await page.waitForTimeout(1000);
  await questionBox(page).press('Enter');
  await expect(card(page).getByRole('alert')).toHaveText('Sidebranch was updated. Reload this page to continue.');
  await expect(questionBox(page)).toHaveValue('Why?');
});

/** Everything the extension is holding on to. */
const stored = async (page: Page) =>
  (await worker(page)).evaluate(async () => ({
    session: await chrome.storage.session.get(null),
    local: await chrome.storage.local.get(null),
  }));

/** Asks, with the new chat's page held back until it is let through. */
async function askAndHold(page: Page) {
  let arrived: (route: Route) => void;
  const held = new Promise<Route>((done) => (arrived = done));
  await page.context().route(NEW_URL, (route) => arrived(route));
  await openCard(page);
  await questionBox(page).fill('Why the morning?');
  const opened = page.context().waitForEvent('page');
  await questionBox(page).press('Enter');
  return { tab: await opened, route: await held };
}

const newChat = readFileSync(new URL('../fixtures/new.html', import.meta.url), 'utf8').replace('MODE', 'paste');
const letThrough = (route: Route) => route.fulfill({ contentType: 'text/html', body: newChat });

test('the draft waits out of the page and permanent storage, and is handed out once', async ({ page }) => {
  const { tab, route } = await askAndHold(page);
  const { session, local } = await stored(page);
  expect(Object.keys(session)).toHaveLength(1);
  expect(local).toEqual({});
  expect(route.request().url()).toBe(NEW_URL);
  // Another Claude tab loading meanwhile gets nothing.
  const other = await page.context().newPage();
  await other.goto(CHAT_URL);
  expect((await stored(page)).session).toEqual(session);

  await letThrough(route);
  await expect(composer(tab)).toContainText('Why the morning?');
  expect((await stored(page)).session).toEqual({});

  await page.context().unroute(NEW_URL);
  await tab.reload();
  await tab.waitForTimeout(1500);
  await expect(composer(tab)).toHaveText('');
  await expect(notice(tab)).toHaveCount(0);
});

test('a draft for a tab that is closed is dropped', async ({ page }) => {
  const { tab } = await askAndHold(page);
  await tab.close();
  await expect.poll(async () => (await stored(page)).session).toEqual({});
});

test('a draft collected too late is not used', async ({ page }) => {
  const { tab, route } = await askAndHold(page);
  await (await worker(page)).evaluate(async () => {
    const all = await chrome.storage.session.get<Record<string, { expires: number }>>(null);
    for (const held of Object.values(all)) held.expires = Date.now() - 1;
    await chrome.storage.session.set(all);
  });
  await letThrough(route);
  await tab.waitForTimeout(1500);
  await expect(composer(tab)).toHaveText('');
  expect((await stored(page)).session).toEqual({});
});
