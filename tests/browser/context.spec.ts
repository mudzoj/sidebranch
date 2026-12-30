// What the model is told about where the passage sits, and how much of a long chat goes.
import { addKey, answers, askButton, card, contextLine, expect, explained, holdKey, openCard, questionBox, select, test } from './harness.ts';
import type { FakeApi } from './fake-api.ts';
import type { Page } from '@playwright/test';

test.beforeEach(async ({ page }) => addKey(page));

const INTRO = "The highlighted passage is in this part of Claude's reply:";
/** The text of the chat sent with the first request, and the section around the passage at its end. */
const chatSent = (api: FakeApi, request = 0): string => api.asked()[request]!.body.messages[0].content[0].text;
const sectionSent = (api: FakeApi, request = 0) => chatSent(api, request).slice(chatSent(api, request).indexOf(INTRO) + INTRO.length + 2);

async function askAbout(page: Page, selector: string, needle?: string) {
  await select(page, selector, needle);
  await askButton(page).click();
  await explained(page);
}

/** Puts invented markup in the first reply. */
const fill = (page: Page, html: string) =>
  page.evaluate((html) => (document.querySelector('[data-testid="assistant-message"]')!.innerHTML = html), html);

test('the section around the passage goes with the chat: heading, its block and those beside it', async ({ page, api }) => {
  await page.locator('#intro').evaluate((p) => p.insertAdjacentHTML('beforebegin', '<h3>Watering</h3>'));
  await openCard(page);
  await explained(page);
  expect(chatSent(api)).toContain('(3 messages, text only):');
  expect(sectionSent(api)).toBe(
    [
      '### Watering',
      'Tomatoes like a warm, sheltered spot with deep soil.',
      'Water them slowly in the morning so the roots drink before the heat.',
      '- Pinch out side shoots weekly',
    ].join('\n\n'),
  );
});

test('a list item, a code block and a table row are given whole', async ({ page, api }) => {
  await askAbout(page, '#second-item', 'loosely');
  expect(sectionSent(api)).toBe(
    ['- Pinch out side shoots weekly', '- Tie stems loosely to canes', '```\nfeed = "potash"\nif flowers:\n    feed_weekly(feed)\n```'].join('\n\n'),
  );

  await page.keyboard.press('Escape');
  await askAbout(page, '#code', 'potash');
  expect(sectionSent(api, 1)).toBe(
    ['- Tie stems loosely to canes', '```\nfeed = "potash"\nif flowers:\n    feed_weekly(feed)\n```', 'Pick fruit while it is still firm.'].join('\n\n'),
  );
});

test('a row of a table comes with the headings of its columns', async ({ page, api }) => {
  await fill(
    page,
    `<p>Signs to watch.</p><table><thead><tr><th>Sign</th><th>Cause</th></tr></thead><tbody>
      <tr><td>Yellow edge</td><td>Potash</td></tr><tr><td id="curl">Curled leaf</td><td>Drought</td></tr><tr><td>Split fruit</td><td>Flooding</td></tr>
    </tbody></table>`,
  );
  await askAbout(page, '#curl');
  expect(sectionSent(api)).toBe(
    ['| Yellow edge | Potash |', '| Sign | Cause |\n| --- | --- |\n| Curled leaf | Drought |', '| Split fruit | Flooding |'].join('\n\n'),
  );
});

test('a word that repeats is described where it was highlighted', async ({ page, api }) => {
  await fill(page, '<p>Feed in spring.</p><p>Never prune late.</p><p>Stop before frost.</p><p id="last">Then feed again.</p>');
  await askAbout(page, '#last', 'feed');
  expect(sectionSent(api)).toBe('Stop before frost.\n\nThen feed again.');

  await page.keyboard.press('Escape');
  await fill(page, '<p id="twice">Water early, then water late.</p>');
  await page.evaluate(() => {
    const text = document.querySelector('#twice')!.firstChild!;
    const start = text.textContent!.lastIndexOf('water');
    getSelection()!.setBaseAndExtent(text, start, text, start + 5);
  });
  await askButton(page).click();
  await explained(page);
  expect(chatSent(api, 1)).toContain('Water early, then water late.\n\nThe highlighted one comes right after: "Water early, then "');
});

test('follow-ups send the section as it was, whatever the page has become', async ({ page, api }) => {
  await openCard(page);
  await explained(page);
  await page.locator('#intro').evaluate((p) => (p.textContent = 'Rewritten since.'));
  await page.waitForTimeout(400);
  await questionBox(page).fill('And?');
  await questionBox(page).press('Enter');
  await expect(answers(page)).toHaveCount(2);
  await expect(answers(page).last()).toContainText('before the heat');
  expect(sectionSent(api)).toContain('Tomatoes like a warm');
  expect(chatSent(api, 1)).toBe(chatSent(api));
});

/** A chat of 30 long messages, the passage in the one at `here`. */
const lengthen = (page: Page, here: number) =>
  page.evaluate((here) => {
    const rows = document.querySelector('[data-testid="transcript-list"] > div')!;
    rows.replaceChildren();
    for (let position = 1; position <= 30; position++) {
      const who = position % 2 ? 'user' : 'assistant';
      const text = position === here ? '<p id="here">Water them slowly in the morning.</p>' : '';
      rows.insertAdjacentHTML(
        'beforeend',
        `<div data-testid="transcript-row" data-index="${position - 1}"><article data-message-count="30" data-message-position="${position}">
          <div data-testid="${who}-message">${text}<p>Message number ${position}. ${'x '.repeat(5000)}</p></div></article></div>`,
      );
    }
    document.querySelector('#scroller')!.scrollTop = 0;
  }, here);

const numbers = (text: string) => [...text.matchAll(/Message number (\d+)\. x/g)].map((match) => Number(match[1]));

test('of a long chat only so much goes, around the passage, and the card says so', async ({ page, api }) => {
  await lengthen(page, 20);
  await page.locator('#here').evaluate((p) => p.scrollIntoView({ block: 'center' }));
  await askAbout(page, '#here', 'slowly');
  const sent = chatSent(api);
  const chat = sent.slice(0, sent.indexOf(INTRO));
  expect(numbers(chat)).toEqual([1, 18, 19, 20, 21]);
  expect(chat).toContain('(5 of 30 messages, text only; others are left out to keep this short)');
  expect(chat.match(/\[Messages left out here to keep this short\]/g)).toHaveLength(2);
  expect(sent.length).toBeLessThan(65_000);
  await expect(contextLine(page)).toHaveText(
    'Includes the first message and the 4 nearest your highlight, of 30, from when you started this thread.',
  );
});

test('before anything is asked, the card says what would go of a long chat', async ({ page }) => {
  // Without a key there is no line, and with one the asking starts at once: so the key is held back.
  const release = await holdKey(page);
  await page.reload();
  await lengthen(page, 2);
  await page.locator('#here').evaluate((p) => p.scrollIntoView({ block: 'center' }));
  await select(page, '#here', 'slowly');
  await askButton(page).click();
  await expect(card(page)).toBeVisible();
  await expect(contextLine(page)).toHaveText('Includes the 5 messages nearest your highlight, of 30.');
  await release();
});
