// Saved threads where more than one thing is going on: two tabs, a chat changing
// while they load, damaged storage, and who may ask for them.
import { addKey, answer, answers, askInCard, asked, card, CHAT_URL, expect, inContentScript, keyBox, openSettings, questionBox, test } from './harness.ts';
import type { Page } from '@playwright/test';

test.beforeEach(async ({ page }) => addKey(page));

const close = (page: Page) => page.keyboard.press('Escape');
const listButton = (page: Page) => page.getByRole('button', { name: /^Side threads \(\d+\)$/ });
const list = (page: Page) => page.getByRole('dialog', { name: 'Side threads' });
const highlighted = (page: Page) =>
  page.evaluate(() => [...((CSS as any).highlights.get('sidebranch-thread') ?? [])].map((range: Range) => range.toString()));
const worker = (page: Page) => page.context().serviceWorkers()[0]!;
const stored = (page: Page) => worker(page).evaluate(() => chrome.storage.local.get<Record<string, any>>(null));
const threadKeys = async (page: Page) => Object.keys(await stored(page)).filter((key) => key.startsWith('thread:'));

async function startThread(page: Page, question = 'Why?') {
  await askInCard(page, question);
  await expect(answer(page)).toContainText('before the heat');
  await close(page);
}

async function openFromList(page: Page, question = 'Why') {
  await listButton(page).click();
  await list(page).getByRole('button', { name: new RegExp(`^(?!Delete).*${question}`) }).click();
  await expect(card(page)).toBeVisible();
}

async function secondTab(page: Page) {
  const other = await page.context().newPage();
  await other.goto(CHAT_URL);
  return other;
}

async function ask(page: Page, question: string) {
  await questionBox(page).fill(question);
  await questionBox(page).press('Enter');
}

test('another tab on the chat shows the thread, and what is added to it', async ({ page }) => {
  const other = await secondTab(page);
  await startThread(page);
  await expect(listButton(other)).toHaveText('Side threads (1)');
  await expect.poll(() => highlighted(other)).toEqual(['slowly in the morning']);
  await openFromList(other);
  await openFromList(page);
  await ask(page, 'And then?');
  await expect(asked(other)).toHaveText(['Why?', 'And then?']);
});

test('both tabs can add to one thread, and neither loses the other turns', async ({ page, api }) => {
  await startThread(page);
  const other = await secondTab(page);
  await openFromList(page);
  await openFromList(other);
  api.reply({ steps: [{ text: 'Slow ' }, { hold: true }, { text: 'one.' }] });
  await ask(page, 'First tab?');
  await expect.poll(() => api.holding).toBe(1);
  // The other tab sees it arriving, can't stop it, and waits to ask.
  await expect(asked(other)).toHaveText(['Why?', 'First tab?']);
  await expect(card(other).getByRole('button', { name: 'Stop' })).toBeHidden();
  api.release();
  await expect(answer(other)).toHaveText('Slow one.');
  await ask(other, 'Second tab?');
  await expect(answers(other)).toHaveCount(3);
  await expect(asked(page)).toHaveText(['Why?', 'First tab?', 'Second tab?']);
  await page.reload();
  await openFromList(page);
  await expect(asked(page)).toHaveText(['Why?', 'First tab?', 'Second tab?']);
});

test('a thread deleted in one tab is not brought back by a late write from another', async ({ page, api }) => {
  await startThread(page);
  const other = await secondTab(page);
  await openFromList(other);
  api.reply({ steps: [{ text: 'Late ' }, { hold: true }, { text: 'words.' }] });
  await ask(other, 'Still here?');
  await expect.poll(() => api.holding).toBe(1);
  await listButton(page).click();
  await list(page).getByRole('button', { name: /^Delete thread/ }).click();
  await close(page);
  // The other tab lets go of it, and of the answer it was waiting for.
  await expect(card(other)).toHaveCount(0);
  await expect(listButton(other)).toHaveCount(0);
  await expect.poll(() => api.aborted).toBe(1);
  api.release();
  await page.waitForTimeout(1500);
  expect(await threadKeys(page)).toEqual([]);
});

test('nothing lands in another chat when the page moves on while threads are fetched', async ({ page }) => {
  await startThread(page);
  await worker(page).evaluate(() => {
    const get = chrome.storage.local.get.bind(chrome.storage.local);
    const held = new Promise<void>((release) => Object.assign(globalThis, { release }));
    (chrome.storage.local as any).get = async (keys: any) => (keys === null ? held.then(() => get(keys)) : get(keys));
  });
  await page.reload();
  await page.waitForTimeout(300);
  await page.evaluate(() => history.pushState({}, '', '/chat/roses'));
  await worker(page).evaluate(() => (globalThis as any).release());
  await page.waitForTimeout(700);
  await expect(listButton(page)).toHaveCount(0);
  expect(await highlighted(page)).toEqual([]);
  await page.evaluate(() => history.pushState({}, '', '/chat/tomatoes'));
  await expect(listButton(page)).toHaveText('Side threads (1)');
});

test('threads are fetched on arriving at a chat without a reload', async ({ page }) => {
  await startThread(page);
  const other = await page.context().newPage();
  await other.goto('https://claude.ai/chat/roses');
  await expect(other.locator('#water')).toBeVisible();
  await other.waitForTimeout(500);
  await expect(listButton(other)).toHaveCount(0);
  await other.evaluate(() => history.pushState({}, '', '/chat/tomatoes'));
  await expect(listButton(other)).toHaveText('Side threads (1)');
});

test('a tab is given only the threads of its own chat, and the settings page none', async ({ page }) => {
  await startThread(page);
  await page.goto('https://claude.ai/chat/roses');
  const run = await inContentScript(page);
  const load = `chrome.runtime.sendMessage({ type: 'sidebranch:threads', action: 'load', chat: '/chat/tomatoes' })`;
  expect(await run(`${load}.then(JSON.stringify)`)).toBe('{"chat":"/chat/roses","threads":[]}');
  // Nor can it read storage for itself.
  expect(await run(`chrome.storage.local.get(null).then(() => 'read', () => 'refused')`)).toBe('refused');
  const settings = await openSettings(page.context());
  const reply = await settings.evaluate(() => chrome.runtime.sendMessage({ type: 'sidebranch:threads', action: 'load' }).then(JSON.stringify, () => 'nothing'));
  expect(reply ?? 'nothing').toBe('nothing');
});

test('what cannot be read is passed over, and left as it was', async ({ page }) => {
  await startThread(page);
  await worker(page).evaluate(async () => {
    const all = await chrome.storage.local.get<Record<string, any>>(null);
    const key = Object.keys(all).find((key) => key.startsWith('thread:'))!;
    await chrome.storage.local.set({
      'thread:broken': { v: 1, chat: '/chat/tomatoes', turns: 'none' },
      'thread:later': { ...all[key], v: 2 },
      'transcript:later': { v: 2, text: 'x' },
    });
  });
  const before = await stored(page);
  await page.reload();
  await expect(listButton(page)).toHaveText('Side threads (1)');
  await openFromList(page);
  await expect(asked(page)).toHaveText(['Why?']);
  const after = await stored(page);
  for (const key of ['thread:broken', 'thread:later', 'transcript:later']) expect(after[key]).toEqual(before[key]);
});

test('a failure to save is said in the card, and the thread still works', async ({ page }) => {
  await worker(page).evaluate(() => {
    (chrome.storage.local as any).set = () => Promise.reject(new Error('QUOTA_BYTES quota exceeded'));
  });
  await askInCard(page);
  await expect(answer(page)).toContainText('before the heat');
  const warning = card(page).getByText("Couldn't save this side thread, so it may be gone after a reload.");
  await expect(warning).toHaveCount(1);
  await ask(page, 'And?');
  await expect(answers(page)).toHaveCount(2);
  await expect(warning).toHaveCount(1);
  await close(page);
  await expect(listButton(page)).toHaveText('Side threads (1)');
});

test('the settings page counts the threads and deletes them all once confirmed, keeping the key', async ({ page }) => {
  await startThread(page);
  const settings = await openSettings(page.context());
  await expect(settings.getByText('1 side thread is saved in this browser.')).toBeVisible();
  await settings.getByRole('button', { name: 'Delete all side threads' }).click();
  await settings.getByRole('button', { name: 'Cancel' }).click();
  expect(await threadKeys(page)).toHaveLength(1);
  await settings.getByRole('button', { name: 'Delete all side threads' }).click();
  await settings.getByRole('button', { name: 'Yes, delete them' }).click();
  await expect(settings.getByText('No side threads are saved in this browser.')).toBeVisible();
  await expect(settings.getByRole('button', { name: 'Delete all side threads' })).toBeHidden();
  expect(Object.keys(await stored(page))).toEqual(['apiKey']);
  await expect(listButton(page)).toHaveCount(0);
  expect(await highlighted(page)).toEqual([]);
});

test('removing the key keeps the threads', async ({ page }) => {
  await startThread(page);
  const settings = await openSettings(page.context());
  await settings.getByRole('button', { name: 'Remove key' }).click();
  await expect(keyBox(settings)).toBeVisible();
  await expect(settings.getByText('1 side thread is saved in this browser.')).toBeVisible();
  expect(await threadKeys(page)).toHaveLength(1);
});

test('the key is never part of what is saved for a thread', async ({ page }) => {
  await startThread(page);
  const { apiKey, ...rest } = await stored(page);
  expect(JSON.stringify(rest)).not.toContain(apiKey);
});

test('deleted while its first answer is still arriving elsewhere, a thread stays deleted', async ({ page, api }) => {
  const other = await secondTab(page);
  api.reply({ steps: [{ text: 'Late ' }, { hold: true }, { text: 'words.' }] });
  await askInCard(other);
  await expect.poll(() => api.holding).toBe(1);
  await expect(listButton(page)).toHaveText('Side threads (1)');
  await listButton(page).click();
  await list(page).getByRole('button', { name: /^Delete thread/ }).click();
  await close(page);
  await expect(card(other)).toHaveCount(0);
  await page.waitForTimeout(1500);
  expect(await threadKeys(page)).toEqual([]);
});

test('an answer another tab was receiving shows as interrupted when that tab closes', async ({ page, api }) => {
  const other = await secondTab(page);
  api.reply({ steps: [{ text: 'Half ' }, { hold: true }] });
  await askInCard(other);
  await expect.poll(() => api.holding).toBe(1);
  await openFromList(page);
  // The words themselves come with the end of the answer, not as they arrive.
  await expect(asked(page)).toHaveText(['Why?']);
  await other.close();
  await expect(card(page).getByRole('alert')).toContainText('interrupted');
  await expect(answer(page)).toHaveText('Half ');
});

test('a list left open does not keep a thread that another tab has deleted', async ({ page }) => {
  await startThread(page);
  const other = await secondTab(page);
  await listButton(other).click();
  await listButton(page).click();
  await list(page).getByRole('button', { name: /^Delete thread/ }).click();
  await close(page);
  await expect(list(other)).toBeHidden();
});

test('typed text that cannot be saved is said to be at risk', async ({ page }) => {
  await askInCard(page);
  await expect(answer(page)).toContainText('before the heat');
  await worker(page).evaluate(() => {
    (chrome.storage.local as any).set = () => Promise.reject(new Error('QUOTA_BYTES quota exceeded'));
  });
  await questionBox(page).fill('and then');
  await expect(card(page).getByText("Couldn't save this side thread")).toBeVisible();
});

test('a growing answer is written down now and then, not at every word', async ({ page, api }) => {
  await worker(page).evaluate(() => {
    const set = chrome.storage.local.set.bind(chrome.storage.local);
    (globalThis as any).writes = 0;
    (chrome.storage.local as any).set = (items: object) => ((globalThis as any).writes++, set(items));
  });
  api.reply({ steps: Array.from({ length: 40 }, () => [{ wait: 10 }, { text: 'word ' }]).flat() });
  await askInCard(page);
  await expect(card(page).getByRole('button', { name: 'Copy answer' })).toBeVisible();
  expect(await worker(page).evaluate(() => (globalThis as any).writes)).toBeLessThan(6);
});
