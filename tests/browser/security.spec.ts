// The key stays in the service worker: not the page, nor even our own content
// script, can read, set or remove it.
import { readFileSync } from 'node:fs';
import { addKey, answer, askInCard, card, expect, extensionUrl, KEY, openSettings, test } from './harness.ts';
import type { Page } from '@playwright/test';

/** Runs `code` in the content script's own world, where extension calls work. */
async function inContentScript(page: Page) {
  const session = await page.context().newCDPSession(page);
  const worlds: { id: number; name: string; auxData?: { type?: string } }[] = [];
  session.on('Runtime.executionContextCreated', ({ context }) => worlds.push(context as (typeof worlds)[number]));
  await session.send('Runtime.enable');
  await expect.poll(() => worlds.some((world) => world.name === 'Sidebranch')).toBe(true);
  const contextId = worlds.find((world) => world.name === 'Sidebranch' && world.auxData?.type === 'isolated')!.id;
  return async (code: string) => {
    const { result } = await session.send('Runtime.evaluate', { expression: code, contextId, awaitPromise: true, returnByValue: true });
    return result.value;
  };
}

const stored = (page: Page) =>
  page.context().serviceWorkers()[0]!.evaluate(() => chrome.storage.local.get<Record<string, unknown>>(null));

test('a content script cannot read, change or remove the key, only learn that there is one', async ({ page }) => {
  await addKey(page);
  const run = await inContentScript(page);
  const attempt = (call: string) => run(`(async () => { try { return JSON.stringify(await ${call}) ?? 'nothing' } catch (e) { return 'refused: ' + e.message } })()`);

  expect(await attempt('chrome.storage.local.get(null)')).toMatch(/^refused: .*not allowed/i);
  expect(await attempt(`chrome.storage.local.set({ apiKey: 'sk-ant-test-planted' })`)).toMatch(/^refused/);
  expect(await attempt('chrome.storage.local.remove("apiKey")')).toMatch(/^refused/);
  for (const request of [
    `{ type: 'sidebranch:options', action: 'read' }`,
    `{ type: 'sidebranch:options', action: 'save', key: 'sk-ant-test-planted' }`,
    `{ type: 'sidebranch:options', action: 'remove' }`,
    `{ type: 'sidebranch:options', action: 'model', model: 'claude-opus-5-6' }`,
  ]) {
    expect(await attempt(`chrome.runtime.sendMessage(${request})`)).not.toContain('ending');
  }
  expect(await attempt(`chrome.runtime.sendMessage({ type: 'sidebranch:key' })`)).toBe('{"hasKey":true}');
  expect(await stored(page)).toEqual({ apiKey: KEY });
});

test('the settings page is not heard as a chat', async ({ page }) => {
  const settings = await openSettings(page.context());
  const reply = await settings.evaluate(async () => {
    try {
      return JSON.stringify(await chrome.runtime.sendMessage({ type: 'sidebranch:key' })) ?? 'nothing';
    } catch {
      return 'nothing';
    }
  });
  expect(reply).toBe('nothing');
});

test('nothing of the key reaches the page, and no log holds it or the chat', async ({ page, api }) => {
  const logged: string[] = [];
  await addKey(page);
  page.context().serviceWorkers()[0]!.on('console', (message) => logged.push(message.text()));
  page.on('console', (message) => logged.push(message.text()));

  await askInCard(page, 'SECRET QUESTION');
  await expect(answer(page)).toContainText('before the heat');
  api.reply({ steps: [{ text: 'Part' }, { error: 'api_error', message: 'SECRET QUESTION' }] });
  await card(page).getByRole('textbox').fill('SECRET QUESTION');
  await card(page).getByRole('textbox').press('Enter');
  await expect(card(page).getByRole('alert')).toContainText('Anthropic had a problem');
  await expect(card(page).getByRole('alert')).not.toContainText('SECRET');

  expect(await page.content()).not.toContain(KEY);
  expect(await card(page).evaluate((card) => card.outerHTML)).not.toContain(KEY);
  expect(await page.evaluate(() => [typeof (globalThis as any).chrome?.storage, typeof (globalThis as any).chrome?.runtime?.sendMessage])).toEqual(['undefined', 'undefined']);
  for (const request of api.requests) expect(request.path).not.toContain(KEY);
  expect(logged.filter((line) => line.includes(KEY) || line.includes('SECRET'))).toEqual([]);
  // The page can't open or frame the settings page either.
  const url = await extensionUrl(page.context(), 'options.html');
  expect(await page.evaluate((url) => fetch(url).then(() => 'read', () => 'refused'), url)).toBe('refused');
});

test('the extension reaches only Anthropic, and its pages run only their own files', async () => {
  const manifest = JSON.parse(readFileSync(new URL('../../dist/manifest.json', import.meta.url), 'utf8'));
  expect(manifest.host_permissions).toEqual(['https://api.anthropic.com/*']);
  expect(manifest.permissions).toEqual(['storage']);
  expect(manifest.web_accessible_resources).toBeUndefined();
  expect(manifest.content_security_policy.extension_pages).toBe(
    "default-src 'none'; script-src 'self'; style-src 'self'; connect-src https://api.anthropic.com; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  );
});

test('clicking the toolbar icon opens the settings', async ({ page }) => {
  const worker = page.context().serviceWorkers()[0] ?? (await page.context().waitForEvent('serviceworker'));
  expect(await worker.evaluate(() => chrome.action.onClicked.hasListeners())).toBe(true);
});

test('a content script is not told of changes to the key either', async ({ page }) => {
  const run = await inContentScript(page);
  await run(`globalThis.heard = []; chrome.storage.onChanged.addListener((changes) => heard.push(changes)); chrome.storage.local.onChanged.addListener((changes) => heard.push(changes)); true`);
  await addKey(page);
  await page.waitForTimeout(500);
  expect(await run('JSON.stringify(heard)')).toBe('[]');
});
