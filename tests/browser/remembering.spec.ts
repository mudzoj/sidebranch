import { addKey, askButton, card, CHAT_URL, collect, contextLine, expect, select, test, holdKey } from './harness.ts';
import type { Page } from '@playwright/test';

async function openLong(page: Page, total: number) {
  // Only a card with a key says what will be sent.
  await addKey(page);
  // Not yet known to the page, so that the card shows what would be sent without sending it.
  await holdKey(page);
  await page.goto(`${CHAT_URL}?long=${total}`);
  await select(page, `#long-${total}`);
  await askButton(page).click();
  await expect(card(page)).toBeVisible();
}

const scrollTo = (page: Page, top: number) =>
  page.locator('#scroller').evaluate((scroller, top) => (scroller.scrollTop = top), top);

/** Reads down the whole chat, pausing as a reader would. */
async function scrollThrough(page: Page, total: number) {
  for (let top = 0; top <= total * 200; top += 800) {
    await scrollTo(page, top);
    // Timed in the page, from the frame that drew the rows. A wait timed from
    // here can leave them up for less than it takes the extension to read them.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 400))));
  }
}

test('counts the messages scrolled past, updating the open card', async ({ page }) => {
  await openLong(page, 40);
  await expect(contextLine(page)).toHaveText('Includes 8 of 40 messages. Scroll up to include more.');
  await scrollThrough(page, 40);
  await expect(contextLine(page)).toHaveText('Includes 40 messages, text only');
  await expect(page.locator('[data-testid="transcript-row"]')).not.toHaveCount(40);
});

test('remembers messages scrolled past before the card was opened', async ({ page }) => {
  await addKey(page);
  await holdKey(page);
  await page.goto(`${CHAT_URL}?long=40`);
  await scrollThrough(page, 40);
  await select(page, '#long-40');
  await askButton(page).click();
  await expect(contextLine(page)).toHaveText('Includes 40 messages, text only');
  const { messages } = await collect(page);
  expect(messages.length).toBeLessThan(40);
});

test('keeps up with a reply as it streams', async ({ page }) => {
  await collect(page);
  const reply = page.locator('[data-index="2"] [data-testid="assistant-message"]');
  await reply.evaluate((reply) => {
    reply.setAttribute('data-is-streaming', 'true');
    reply.querySelector('p')!.firstChild!.textContent = 'Basil';
  });
  expect((await collect(page)).messages[2]).toMatchObject({ streaming: true, text: 'Basil\n\nA note you can edit' });
  await reply.evaluate((reply) => {
    reply.setAttribute('data-is-streaming', 'false');
    reply.querySelector('p')!.firstChild!.textContent = 'Basil likes sun.';
  });
  expect((await collect(page)).messages[2]).toMatchObject({ streaming: false, text: 'Basil likes sun.\n\nA note you can edit' });
});

test('in a long chat, only the message that changed is read again', async ({ page }) => {
  await page.evaluate(() => {
    const rows = document.querySelector('[data-testid="transcript-list"] > div')!;
    const row = rows.lastElementChild!;
    for (let index = 3; index < 200; index++) rows.append(row.cloneNode(true));
    rows.querySelectorAll('article').forEach((article, index) => {
      article.dataset.messageCount = '200';
      article.dataset.messagePosition = String(index + 1);
    });
  });
  expect((await collect(page)).messages).toHaveLength(200);
  await page.evaluate(() => {
    const styled = window.getComputedStyle;
    (window as any).looks = 0;
    window.getComputedStyle = (...args) => ((window as any).looks++, styled(...args));
    document.querySelector('article[data-message-position="200"] p')!.append(' And more.');
  });
  const { messages } = await collect(page);
  expect(messages[199]!.text).toContain('And more.');
  expect(await page.evaluate(() => (window as any).looks)).toBeLessThan(20);
});

test('forgets messages past the end when the chat gets shorter', async ({ page }) => {
  await collect(page);
  await page.evaluate(() => {
    document.querySelector('[data-index="2"]')!.remove();
    document.querySelectorAll('article').forEach((article) => (article.dataset.messageCount = '2'));
  });
  const { messages, total } = await collect(page);
  expect([messages.length, total]).toEqual([2, 2]);
});

const move = (page: Page, path: string) => page.evaluate((path) => history.pushState({}, '', path), path);

/** Appends to the text of every message on the page, as late changes to a chat being left would. */
const touchAll = (page: Page) =>
  page.evaluate(() => document.querySelectorAll('article p:first-child').forEach((p) => p.append(' More.')));

/** Puts another chat's one message where the first one was, reusing its elements. */
const showOtherChat = (page: Page) =>
  page.evaluate(() => {
    const rows = document.querySelector('[data-testid="transcript-list"] > div')!;
    while (rows.children.length > 1) rows.lastElementChild!.remove();
    rows.querySelector('article')!.dataset.messageCount = '1';
    rows.querySelector('p')!.textContent = 'When should roses be pruned?';
  });

const texts = async (page: Page) => (await collect(page)).messages.map((m) => m.text);

test('never records the chat being left against the one being opened', async ({ page }) => {
  expect(await texts(page)).toHaveLength(3);
  await move(page, '/chat/roses');
  // The old chat is still on screen, and still changing.
  await touchAll(page);
  await page.waitForTimeout(300);
  expect(await texts(page)).toEqual([]);

  await showOtherChat(page);
  expect(await texts(page)).toEqual(['When should roses be pruned?']);
});

test('reads a chat again on going back to it', async ({ page }) => {
  await collect(page);
  await move(page, '/chat/roses');
  await collect(page);
  await move(page, '/chat/tomatoes');
  await touchAll(page);
  expect(await texts(page)).toHaveLength(3);
});

test('reads nothing outside a chat', async ({ page }) => {
  await move(page, '/recents');
  expect(await collect(page)).toBeNull();
});

test('opening the card reads whatever is on screen, however it got there', async ({ page }) => {
  await addKey(page);
  await holdKey(page);
  await page.reload();
  await page.waitForTimeout(300);
  // The new chat's messages are in place before its address is.
  await page.evaluate(() => {
    const rows = document.querySelector('[data-testid="transcript-list"] > div')!;
    const fresh = [...rows.children].slice(0, 2).map((row) => row.cloneNode(true) as Element);
    rows.replaceChildren(...fresh);
    rows.querySelectorAll('article').forEach((article) => (article.dataset.messageCount = '2'));
  });
  await move(page, '/chat/roses');
  await select(page, '#water', 'slowly in the morning');
  await askButton(page).click();
  await expect(contextLine(page)).toHaveText('Includes 2 messages, text only');
});

test('does not take the count of the chat being left', async ({ page }) => {
  await collect(page);
  await move(page, '/chat/roses');
  expect(await collect(page)).toEqual({ messages: [], total: null });
});

const refresh = (page: Page) => page.evaluate(() => (window as any).collector.refresh());

test('messages not yet read when the chat changes still belong to the old one', async ({ page }) => {
  await collect(page);
  // One more message arrives, and the address changes before it has been read.
  await page.evaluate(() => {
    const rows = document.querySelector('[data-testid="transcript-list"] > div')!;
    const late = rows.lastElementChild!.cloneNode(true) as HTMLElement;
    late.querySelector('p')!.textContent = 'A late tomato message.';
    late.querySelector('article')!.dataset.messagePosition = '4';
    rows.append(late);
    rows.querySelectorAll('article').forEach((article) => (article.dataset.messageCount = '4'));
  });
  await move(page, '/chat/roses');
  await refresh(page);
  expect((await collect(page)).messages).toEqual([]);
});

test('a chat that has only just started from a new one is read', async ({ page }) => {
  await move(page, '/new');
  await collect(page);
  // Its messages are on the page before it has its own address.
  await move(page, '/chat/fresh');
  await refresh(page);
  expect((await collect(page)).messages).toHaveLength(3);
});

/** Reads a chat, moves to another, and changes the first message there in its reused elements. */
async function reuseFirst(page: Page, before: string, after: string) {
  const first = page.locator('article[data-message-position="1"] [data-testid="user-message"]');
  await first.evaluate((message, html) => (message.innerHTML = html), before);
  await collect(page);
  await move(page, '/chat/roses');
  await refresh(page);
  await first.evaluate((message, html) => (message.innerHTML = html), after);
  return (await collect(page)).messages;
}

test('a new message that only begins like the old one is read', async ({ page }) => {
  expect((await reuseFirst(page, '<p>Hi</p>', '<p>History of Rome</p>')).map((m) => m.text)).toEqual(['History of Rome']);
});

test('an old picture by itself does not hide what replaces it', async ({ page }) => {
  const picture = (name: string) => `<img alt="" width="9" height="9" src="/${name}.png">`;
  expect(await reuseFirst(page, picture('tomato'), picture('rose'))).toMatchObject([{ omitted: ['image'] }]);
});

test('a message identical to an old one is read once its element is new', async ({ page }) => {
  await collect(page);
  await move(page, '/chat/roses');
  await refresh(page);
  await page.evaluate(() => {
    const row = document.querySelector('[data-index="0"]')!;
    row.replaceWith(row.cloneNode(true));
  });
  expect((await collect(page)).messages.map((m) => m.text)).toEqual(['How should I look after tomato plants?']);
});

test('a short reply that was still streaming when the chat changed stays with it', async ({ page }) => {
  const reply = page.locator('[data-index="2"] [data-testid="assistant-message"]');
  await reply.evaluate((reply) => {
    reply.setAttribute('data-is-streaming', 'true');
    reply.innerHTML = '<p>Sure</p>';
  });
  await collect(page);
  await move(page, '/chat/roses');
  await refresh(page);
  await reply.evaluate((reply) => (reply.querySelector('p')!.textContent = 'Sure, here is how'));
  expect((await collect(page)).messages).toEqual([]);
});

const positions = async (page: Page) => (await collect(page)).messages.map((m) => m.position);

test('a row without a message or an index costs nothing', async ({ page }) => {
  await collect(page);
  await page.evaluate(() => {
    const rows = document.querySelector('[data-testid="transcript-list"] > div')!;
    rows.querySelector('[data-index="0"]')!.remove();
    rows.insertAdjacentHTML('beforeend', '<div data-testid="transcript-row">Loading</div>');
  });
  expect(await collect(page)).toMatchObject({ total: 3, messages: [{ position: 1 }, { position: 2 }, { position: 3 }] });
});

test('a row that gains its message a moment later is read once, in place', async ({ page }) => {
  await collect(page);
  await page.evaluate(() => {
    const rows = document.querySelector('[data-testid="transcript-list"] > div')!;
    const row = document.createElement('div');
    row.dataset.testid = 'transcript-row';
    rows.append(row);
    setTimeout(() => {
      row.innerHTML =
        '<article data-message-count="4" data-message-position="4"><div data-testid="user-message">And basil?</div></article>';
    }, 30);
  });
  await page.waitForTimeout(400);
  expect(await collect(page)).toMatchObject({ total: 4, messages: [{ position: 1 }, { position: 2 }, { position: 3 }, { position: 4 }] });
});

test('one message without a position is left out, and the chat not claimed complete', async ({ page }) => {
  await collect(page);
  await page.evaluate(() => {
    document.querySelector('[data-index="0"]')!.remove();
    const rows = document.querySelector('[data-testid="transcript-list"] > div')!;
    rows.insertAdjacentHTML('beforeend', '<div data-testid="transcript-row"><div data-testid="user-message">Unplaced</div></div>');
  });
  const { messages, total } = await collect(page);
  expect([messages.map((m) => m.position), total]).toEqual([[1, 2, 3], null]);
  // Still the one remembered from before, not renumbered around the newcomer.
  expect(messages[0]!.text).toBe('How should I look after tomato plants?');
});

const unmark = (page: Page) =>
  page.evaluate(() => {
    for (const name of ['data-message-count', 'data-message-position', 'data-index']) {
      document.querySelectorAll(`[${name}]`).forEach((element) => element.removeAttribute(name));
    }
  });

test('without markers, a message that is removed is forgotten', async ({ page }) => {
  await unmark(page);
  expect(await positions(page)).toEqual([1, 2, 3]);
  await page.locator('[data-testid="transcript-row"]').last().evaluate((row) => row.remove());
  expect(await positions(page)).toEqual([1, 2]);
});

for (const bad of ['', 'abc', '-1', '1.5']) {
  test(`a marker reading "${bad}" counts as absent`, async ({ page }) => {
    await page.evaluate((bad) => {
      for (const name of ['data-message-count', 'data-message-position', 'data-index']) {
        document.querySelectorAll(`[${name}]`).forEach((element) => element.setAttribute(name, bad));
      }
    }, bad);
    const { messages, total } = await collect(page);
    expect([messages.map((m) => m.position), total]).toEqual([[1, 2, 3], null]);
  });
}
