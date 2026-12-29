import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addKey, answer, askInCard, card, CHAT_URL, expect, launch, test } from './harness.ts';

test('threads are there after the browser is closed and started again', async ({ api }) => {
  const profile = await mkdtemp(join(tmpdir(), 'sidebranch-'));
  try {
    let context = await launch(api, profile);
    let page = context.pages()[0]!;
    await page.goto(CHAT_URL);
    await addKey(page);
    api.reply({ steps: [{ text: 'Half ' }, { hold: true }] });
    await askInCard(page, 'Why the morning?');
    await expect(answer(page)).toHaveText('Half ');
    await expect.poll(() => api.holding).toBe(1);
    // Closed with the answer still arriving.
    await context.close();

    context = await launch(api, profile);
    page = context.pages()[0]!;
    await page.goto(CHAT_URL);
    await page.getByRole('button', { name: 'Side threads (1)' }).click();
    await page.getByRole('button', { name: /^(?!Delete).*Why the morning/ }).click();
    await expect(answer(page)).toHaveText('Half ');
    await expect(card(page).getByRole('alert')).toContainText('interrupted');
    await context.close();
  } finally {
    // Chrome may hold its lock for a moment after closing.
    await rm(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  }
});
