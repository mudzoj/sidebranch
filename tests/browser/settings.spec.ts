import { addKey, answer, askInCard, expect, KEY, keyBox, openSettings, test } from './harness.ts';
import type { Page } from '@playwright/test';

test('Save checks the key with Anthropic, says it works, and shows only its end', async ({ page, api }) => {
  const settings = await openSettings(page.context());
  await keyBox(settings).fill(`  ${KEY}\n`);
  await settings.getByRole('button', { name: 'Save' }).click();
  await expect(settings.getByRole('status')).toHaveText('Saved. The key works. Go back to your chat to ask.');
  await expect(settings.getByText('A key ending in real is saved in this browser.')).toBeVisible();
  await expect(keyBox(settings)).toHaveValue('');
  expect(await settings.content()).not.toContain(KEY);
  expect(api.requests.map((r) => [r.method, r.path.split('?')[0], r.headers.authorization])).toEqual([['GET', '/v1/models', `Bearer ${KEY}`]]);

  await settings.reload();
  await expect(settings.getByText('A key ending in real is saved in this browser.')).toBeVisible();
  await expect(keyBox(settings)).toHaveValue('');
});

async function save(settings: Page, key: string) {
  await keyBox(settings).fill(key);
  await settings.getByRole('button', { name: 'Save' }).click();
}
const status = (settings: Page) => settings.getByRole('status');

test('a key that does not work is not saved, and it says why', async ({ page, api }) => {
  const settings = await openSettings(page.context());
  await save(settings, 'sk-ant-test-wrong');
  await expect(status(settings)).toHaveText("Anthropic didn't accept that key. Check that you copied all of it. Nothing was saved.");
  await expect(settings.getByText('is saved in this browser')).toBeHidden();
  // Left in the box, to be put right.
  await expect(keyBox(settings)).toHaveValue('sk-ant-test-wrong');

  api.reply({ status: 529, type: 'overloaded_error' });
  api.reply({ status: 529, type: 'overloaded_error' });
  await save(settings, KEY);
  await expect(status(settings)).toHaveText('Claude is overloaded just now. Wait a moment, then retry. Nothing was saved.');

  // What couldn't be a key is never sent anywhere.
  const before = api.requests.length;
  await save(settings, 'not a key');
  await expect(status(settings)).toHaveText("That doesn't look like an API key. Nothing was saved.");
  expect(api.requests.length).toBe(before);
});

test('Remove key forgets it', async ({ page }) => {
  const settings = await openSettings(page.context());
  await expect(settings.getByRole('button', { name: 'Remove key' })).toBeHidden();
  await save(settings, KEY);
  await settings.getByRole('button', { name: 'Remove key' }).click();
  await expect(status(settings)).toHaveText('Key removed.');
  await expect(settings.getByRole('button', { name: 'Remove key' })).toBeHidden();
  await settings.reload();
  await expect(settings.getByRole('heading', { name: 'Sidebranch settings' })).toBeVisible();
  await expect(settings.getByText('is saved in this browser')).toBeHidden();
});

test('Sonnet is the default model, and another choice is remembered', async ({ page }) => {
  const settings = await openSettings(page.context());
  const radio = (name: string) => settings.getByRole('radio', { name });
  await expect(radio('Sonnet 5.6')).toBeChecked();
  await expect(radio('Opus 5.6')).toHaveAccessibleDescription(/About twice the price of Sonnet/);
  await expect(radio('Haiku 5.5')).toHaveAccessibleDescription(/costs the least/i);
  await radio('Haiku 5.5').check();
  await expect(status(settings)).toHaveText('Now answering with Haiku 5.5.');
  await settings.reload();
  await expect(radio('Haiku 5.5')).toBeChecked();
});

test('the page says where the key goes, what it costs and where to get one', async ({ page }) => {
  const settings = await openSettings(page.context());
  const main = settings.getByRole('main');
  for (const note of [
    'Unofficial: not made or endorsed by Anthropic.',
    'kept in this browser, unencrypted',
    'separate key with a spending limit',
    'It is only ever sent to Anthropic.',
    "your question and the chat's text (only part of a long chat) are sent to Anthropic's API, billed to this key",
    'Max, Ultra and Team plans include monthly API credits',
  ]) {
    await expect(main).toContainText(note);
  }
  await expect(settings.getByRole('link', { name: 'Create a key' })).toHaveAttribute('href', 'https://platform.claude.com/settings/keys');
  await expect(settings.getByRole('link', { name: 'claim them' })).toHaveAttribute(
    'href',
    'https://platform.claude.com/docs/en/about-claude/api-credits-for-subscribers',
  );
});

test('says what is sent, and to whom, before the key can be saved', async ({ context }) => {
  const settings = await openSettings(context);
  const notice = settings.getByText('By saving a key you agree');
  await expect(notice).toContainText('each time you click Ask on new text, or send a question in the card');
  await expect(notice).toContainText(
    "the highlighted text, the text around it, your question and the chat's text (only part of a long chat) are sent to Anthropic's API",
  );
  await expect(notice).toContainText('Clicking Ask starts an explanation at once.');
  const save = settings.getByRole('button', { name: 'Save', exact: true });
  expect((await notice.boundingBox())!.y).toBeLessThan((await save.boundingBox())!.y);
});

test('the way to get a key is right by the box for it, and no new chat is offered', async ({ context }) => {
  const settings = await openSettings(context);
  await expect(settings.getByRole('main')).toContainText('Answers appear in a card beside what you highlighted, using your own Anthropic API key.');
  await expect(settings.getByRole('main')).not.toContainText('new chat');
  const link = (await settings.getByRole('link', { name: 'Create a key' }).boundingBox())!;
  const box = (await keyBox(settings).boundingBox())!;
  expect(link.y).toBeLessThan(box.y);
  expect(box.y - (link.y + link.height)).toBeLessThan(16);
});

test('if the side threads cannot all be deleted, it says so and still counts them', async ({ page }) => {
  await addKey(page);
  await askInCard(page);
  await expect(answer(page)).toContainText('before the heat');
  const settings = await openSettings(page.context());
  await page.context().serviceWorkers()[0]!.evaluate(() => {
    chrome.storage.local.remove = () => Promise.reject(new Error('no'));
  });
  await settings.getByRole('button', { name: 'Delete all side threads' }).click();
  await settings.getByRole('button', { name: 'Yes, delete them' }).click();
  await expect(settings.getByRole('status')).toHaveText("Couldn't delete the side threads. Try again.");
  await expect(settings.getByText('1 side thread is saved in this browser.')).toBeVisible();
  await expect(settings.getByText('A key ending in real is saved in this browser.')).toBeVisible();
  await expect(settings.getByRole('button', { name: 'Delete all side threads' })).toBeVisible();
});
