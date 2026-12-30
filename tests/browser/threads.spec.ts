import { addKey, answer, answers, askButton, askCard, askInCard, asked, card, CHAT_URL, expect, openCard, openSettings, questionBox, quote, select, test, highlighted, unreadHighlighted, explained, holdKey, EXPLAINED } from './harness.ts';
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';

test.beforeEach(async ({ page }) => addKey(page));

const close = (page: Page) => page.keyboard.press('Escape');

const bothHighlights = async (page: Page) => [...(await highlighted(page)), ...(await unreadHighlighted(page))];

/** The middle of some text on the page. */
async function middle(page: Page, selector: string, needle: string) {
  return page.locator(selector).evaluate((element, needle) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode() as Text;
    while (!node.data.includes(needle)) node = walker.nextNode() as Text;
    const range = document.createRange();
    range.setStart(node, node.data.indexOf(needle));
    range.setEnd(node, node.data.indexOf(needle) + needle.length);
    const { x, y, width, height } = range.getBoundingClientRect();
    return { x: x + width / 2, y: y + height / 2 };
  }, needle);
}
const clickPassage = async (page: Page) => {
  const { x, y } = await middle(page, '#water', 'slowly in the morning');
  await page.mouse.click(x, y);
};

async function threadThenClose(page: Page) {
  await askInCard(page, 'Why the morning?');
  await expect(answer(page)).toContainText('before the heat');
  await close(page);
  await expect(card(page)).toHaveCount(0);
}

test('a closed thread leaves its passage highlighted, without altering the page', async ({ page }) => {
  const reply = () => page.locator('[data-testid="transcript-list"]').innerHTML();
  const before = await reply();
  await threadThenClose(page);
  expect(await highlighted(page)).toEqual(['slowly in the morning']);
  expect(await reply()).toBe(before);
});

test('before the key is known, merely opening a card or typing in it makes no thread', async ({ page }) => {
  await holdKey(page);
  await page.reload();
  await openCard(page);
  await close(page);
  await openCard(page);
  await questionBox(page).fill('Why?');
  await close(page);
  await page.waitForTimeout(500);
  expect(await bothHighlights(page)).toEqual([]);
});

test('the highlight is drawn, even where the page forbids styles of its own', async ({ context }) => {
  const chat = readFileSync(new URL('../fixtures/chat.html', import.meta.url), 'utf8');
  await context.route(`${CHAT_URL}?strict`, (route) => {
    const headers = { 'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'none'" };
    return route.fulfill({ contentType: 'text/html', headers, body: chat });
  });
  // A tab of its own: the made-up page's own styles are refused, noisily.
  const page = await context.newPage();
  await page.goto(`${CHAT_URL}?strict`);
  await askInCard(page);
  await expect(answer(page)).toContainText('before the heat');
  await close(page);
  const shot = () => page.locator('#water').screenshot();
  const marked = await shot();
  await page.evaluate(() => (CSS as any).highlights.clear());
  expect(marked.equals(await shot())).toBe(false);
});

test('clicking the highlight reopens the thread, with what was typed', async ({ page }) => {
  await askInCard(page, 'Why the morning?');
  await expect(answer(page)).toContainText('before the heat');
  await questionBox(page).fill('half typed');
  await close(page);
  await clickPassage(page);
  await expect(quote(page)).toHaveText('slowly in the morning');
  await expect(asked(page)).toHaveText(['Explain this', 'Why the morning?']);
  await expect(answer(page)).toContainText('before the heat');
  await expect(questionBox(page)).toHaveValue('half typed');
  await expect(questionBox(page)).toBeFocused();
});

test('the pointer shows that a highlight can be clicked', async ({ page }) => {
  await threadThenClose(page);
  const cursor = () => page.locator('#water').evaluate((p) => getComputedStyle(p).cursor);
  const { x, y } = await middle(page, '#water', 'slowly in the morning');
  await page.mouse.move(x, y);
  await expect.poll(cursor).toBe('pointer');
  await page.mouse.move(5, 600);
  await expect.poll(cursor).toBe('auto');
});

test('a drag, a selection or a link inside a highlight does not open the thread', async ({ page }) => {
  await threadThenClose(page);
  await select(page, '#water', 'in the');
  await expect(askButton(page)).toBeVisible();
  await expect(card(page)).toHaveCount(0);

  // The passage becomes a link, as a reply might have one.
  await page.locator('#water').evaluate((p) => (p.innerHTML = 'Water them <a href="#x">slowly in the morning</a> so the roots drink before the heat.'));
  await expect.poll(() => highlighted(page)).toEqual(['slowly in the morning']);
  await page.evaluate(() => getSelection()!.removeAllRanges());
  await clickPassage(page);
  await page.waitForTimeout(300);
  await expect(card(page)).toHaveCount(0);
});

test('asking about the same passage again reopens its thread', async ({ page }) => {
  await threadThenClose(page);
  await select(page, '#water', 'slowly in the morning');
  await askButton(page).click();
  await expect(asked(page)).toHaveText(['Explain this', 'Why the morning?']);
});

test('a chat can have several threads, one open at a time', async ({ page, api }) => {
  await threadThenClose(page);
  await select(page, '#outro');
  await askButton(page).click();
  // A thread of its own.
  await explained(page);
  await expect(asked(page)).toHaveText(['Explain this']);
  api.reply({ steps: [{ text: 'When ripe.' }] });
  await questionBox(page).fill('Why firm?');
  await questionBox(page).press('Enter');
  await expect(answers(page)).toHaveText([EXPLAINED, 'When ripe.']);
  // Each thread sends its own conversation.
  const sent = api.asked()[3]!.body;
  expect(sent.messages).toHaveLength(3);
  expect(JSON.stringify(sent)).not.toContain('Why the morning?');
  await clickPassage(page);
  await expect(card(page)).toHaveCount(1);
  await expect(asked(page)).toHaveText(['Explain this', 'Why the morning?']);
  await close(page);
  expect((await highlighted(page)).sort()).toEqual(['Pick fruit while it is still firm.', 'slowly in the morning']);
});

test('closing lets the answer finish, and marks it as unread until opened', async ({ page, api }) => {
  api.reply({ steps: [{ text: 'Half ' }, { hold: true }, { text: 'and half.' }] });
  await askInCard(page, 'Why the morning?');
  await expect(answer(page)).toHaveText('Half ');
  await close(page);
  await expect.poll(() => api.holding).toBe(1);
  api.release();
  await expect.poll(() => unreadHighlighted(page)).toEqual(['slowly in the morning']);
  expect(api.aborted).toBe(0);
  await clickPassage(page);
  await expect(answer(page)).toHaveText('Half and half.');
  await close(page);
  expect(await unreadHighlighted(page)).toEqual([]);
  expect(await highlighted(page)).toEqual(['slowly in the morning']);
});

test('moving to another chat stops the answer and hides the thread, until coming back', async ({ page, api }) => {
  api.reply({ steps: [{ text: 'Half ' }, { hold: true }] });
  await askInCard(page, 'Why the morning?');
  await expect(answer(page)).toHaveText('Half ');
  await close(page);
  await page.evaluate(() => history.pushState({}, '', '/chat/roses'));
  await expect.poll(() => api.aborted).toBe(1);
  // The words are still on the page, but this is another chat.
  await expect.poll(() => bothHighlights(page)).toEqual([]);
  await clickPassage(page);
  await page.waitForTimeout(300);
  await expect(card(page)).toHaveCount(0);

  await page.evaluate(() => history.pushState({}, '', '/chat/tomatoes'));
  await expect.poll(() => highlighted(page)).toEqual(['slowly in the morning']);
  await clickPassage(page);
  await expect(answer(page)).toHaveText('Half ');
  await expect(card(page).getByText('Stopped', { exact: true })).toBeVisible();
});

test('a highlight follows the passage through redraws, growth and unloading', async ({ page }) => {
  await threadThenClose(page);
  // Redrawn, its text split differently.
  await page.locator('#water').evaluate((p) => (p.innerHTML = 'Water them <em>slowly in</em> the <b>morn</b>ing so the roots drink before the heat. Then wait.'));
  await expect.poll(() => highlighted(page)).toEqual(['slowly in the morning']);
  const row = page.locator('[data-index="1"]');
  const html = await row.evaluate((row) => row.innerHTML);
  await row.evaluate((row) => (row.innerHTML = ''));
  await expect.poll(() => highlighted(page)).toEqual([]);
  await row.evaluate((row, html) => (row.innerHTML = html), html);
  await expect.poll(() => highlighted(page)).toEqual(['slowly in the morning']);
});

test('a passage that has changed gets no highlight rather than a wrong one', async ({ page }) => {
  await threadThenClose(page);
  await page.locator('#water').evaluate((p) => (p.textContent = 'Water them slowly at dusk. Seeds sprout slowly in the morning.'));
  await page.waitForTimeout(600);
  expect(await bothHighlights(page)).toEqual([]);
});

test('without a key, a thread can still be read', async ({ page }) => {
  await threadThenClose(page);
  const settings = await openSettings(page.context());
  await settings.getByRole('button', { name: 'Remove key' }).click();
  await settings.close();
  await page.bringToFront();
  await clickPassage(page);
  await expect(answer(page)).toContainText('before the heat');
  await expect(askCard(page)).toBeHidden();
});

test('a passage the page redraws before the first question is still highlighted', async ({ page }) => {
  const release = await holdKey(page);
  await page.reload();
  await openCard(page);
  await questionBox(page).fill('Why?');
  // The same words in new text nodes, as a streaming reply's redraw leaves them.
  await page.locator('#water').evaluate((p) => (p.textContent = `${p.textContent}`));
  await release();
  await questionBox(page).press('Enter');
  await expect(answer(page)).toContainText('before the heat');
  await close(page);
  await expect.poll(() => highlighted(page)).toEqual(['slowly in the morning']);
});

test('Enter just as the page moves to another chat asks nothing and keeps no thread', async ({ page, api }) => {
  const release = await holdKey(page);
  await page.reload();
  await openCard(page);
  await questionBox(page).fill('Why?');
  // Before anything of ours has had a chance to notice the new address.
  await page.evaluate(() => {
    history.pushState({}, '', '/chat/roses');
    const box = document.querySelector('sidebranch-root')!.shadowRoot!.querySelector('textarea')!;
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true }));
  });
  await release();
  await expect(card(page)).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(api.asked()).toHaveLength(0);
  // Nor is there one to find on going back.
  await page.evaluate(() => history.pushState({}, '', '/chat/tomatoes'));
  await page.waitForTimeout(500);
  await expect(page.getByRole('button', { name: /^Side threads/ })).toHaveCount(0);
});

test('a thread started before the page is a chat of its own is not carried to the next one', async ({ page }) => {
  const listButton = page.getByRole('button', { name: /^Side threads/ });
  const go = (path: string) => page.evaluate((path) => history.pushState({}, '', path), path);
  // Every new chat begins at the same address.
  await go('/new');
  await threadThenClose(page);
  await expect(listButton).toBeVisible();
  await go('/chat/roses');
  await expect(listButton).toHaveCount(0);
  await go('/new');
  await page.waitForTimeout(500);
  await expect(listButton).toHaveCount(0);
  expect(await bothHighlights(page)).toEqual([]);
});

test('the pointer stops showing a highlight that has gone, without the mouse moving', async ({ page }) => {
  await threadThenClose(page);
  const cursor = () => page.locator('#water').evaluate((p) => getComputedStyle(p).cursor);
  const { x, y } = await middle(page, '#water', 'slowly in the morning');
  await page.mouse.move(x, y);
  await expect.poll(cursor).toBe('pointer');
  await page.evaluate(() => history.pushState({}, '', '/chat/roses'));
  await expect.poll(cursor).toBe('auto');
});

test('a reply replaced whole under a shown Ask still gets its highlight, and no second thread', async ({ page }) => {
  const replace = () => page.locator('#water').evaluate((p) => {
    const reply = p.closest('[data-testid="assistant-message"]')!;
    reply.replaceWith(reply.cloneNode(true));
  });
  const offer = async () => {
    await select(page, '#water', 'slowly in the morning');
    await expect(askButton(page)).toBeVisible();
    await replace();
    await askButton(page).click();
  };
  await offer();
  await explained(page);
  await questionBox(page).fill('Why the morning?');
  await questionBox(page).press('Enter');
  await expect(answer(page)).toContainText('before the heat');
  await close(page);
  await expect.poll(() => highlighted(page)).toEqual(['slowly in the morning']);
  await offer();
  await expect(asked(page)).toHaveText(['Explain this', 'Why the morning?']);
});

test('where two passages cannot be told apart, one does not open the thread of the other', async ({ page }) => {
  // Two identical replies, on a page that gives no message a position.
  await page.evaluate(() => {
    for (const element of document.querySelectorAll('[data-message-position], [data-index]')) {
      element.removeAttribute('data-message-position');
      element.removeAttribute('data-index');
    }
    const reply = document.querySelector('[data-testid="assistant-message"]')!;
    const twin = reply.cloneNode(true) as Element;
    twin.querySelector('#water')!.id = 'twin';
    reply.after(twin);
  });
  await askInCard(page, 'Why the morning?');
  await expect(answer(page)).toContainText('before the heat');
  await close(page);
  await select(page, '#twin', 'slowly in the morning');
  await askButton(page).click();
  // A thread of its own, not the other passage's.
  await expect(asked(page)).toHaveText(['Explain this']);
});
