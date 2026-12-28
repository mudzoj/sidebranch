import { askButton, boxOf, card, drag, expect, overlaps, quote, quoteText, select, selectAcross, selectionBox, test } from './harness.ts';
import type { Locator, Page } from '@playwright/test';

test('Ask opens a card beside the text quoting the passage', async ({ page }) => {
  await select(page, '#water', 'slowly in the morning');
  const passage = await selectionBox(page);
  await askButton(page).click();

  await expect(card(page)).toBeVisible();
  expect(await quoteText(page)).toBe('slowly in the morning');
  await expect(askButton(page)).toHaveCount(0);

  const box = await boxOf(card(page));
  expect(overlaps(box, passage), 'covers the passage').toBe(false);
  expect(box.x).toBeGreaterThanOrEqual(232);
  expect(box.right).toBeLessThanOrEqual(1104);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.bottom).toBeLessThanOrEqual(1222);
});

test('the quote keeps the breaks between paragraphs, list items and code lines', async ({ page }) => {
  await selectAcross(page, '#water', '#code');
  await askButton(page).click();

  const lines = (await quoteText(page)).split('\n').filter((line) => line.trim());
  expect(lines).toEqual([
    'Water them slowly in the morning so the roots drink before the heat.',
    'Pinch out side shoots weekly',
    'Tie stems loosely to canes',
    'feed = "potash"',
    'if flowers:',
    '    feed_weekly(feed)',
  ]);
});

test('markup in the page is quoted as text, never rendered', async ({ page }) => {
  await page.locator('#intro').evaluate((p) => (p.textContent = '<img src=x onerror="alert(1)"> <b>bold</b>'));
  await select(page, '#intro');
  await askButton(page).click();

  expect(await quoteText(page)).toBe('<img src=x onerror="alert(1)"> <b>bold</b>');
  await expect(quote(page).locator('img, b')).toHaveCount(0);
});

test('a long quote scrolls inside a card that stays within the window', async ({ page }) => {
  await page.setViewportSize({ width: 1104, height: 600 });
  await page.locator('#intro').evaluate((p) => (p.textContent = 'Stake the plant early. '.repeat(150)));
  await page.locator('#intro').click({ clickCount: 3 });
  await askButton(page).click();

  const box = await boxOf(card(page));
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.bottom).toBeLessThanOrEqual(600);
  expect(await quote(page).evaluate((q) => q.scrollHeight > q.clientHeight)).toBe(true);
  await quote(page).hover();
  await page.mouse.wheel(0, 200);
  await expect.poll(() => quote(page).evaluate((q) => q.scrollTop)).toBeGreaterThan(0);
});

test('an open card stays in the window when resized with its passage out of view', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await select(page, '#water', 'slowly in the morning');
  await askButton(page).click();
  await page.mouse.move(700, 800);
  await page.mouse.wheel(0, 900);
  await expect(card(page)).toBeVisible();

  await page.setViewportSize({ width: 900, height: 200 });
  await expect(async () => {
    const box = await boxOf(card(page));
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(900);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.bottom).toBeLessThanOrEqual(200);
  }).toPass({ timeout: 2000 });
});

test('selecting text inside the card changes nothing', async ({ page }) => {
  await select(page, '#water', 'slowly in the morning');
  await askButton(page).click();
  const box = await boxOf(quote(page));
  await drag(page, { x: box.x + 14, y: box.y + 12 }, { x: box.x + 150, y: box.y + 12 });
  await page.waitForTimeout(400);
  await expect(askButton(page)).toHaveCount(0);
  await expect(card(page)).toBeVisible();
  expect(await quoteText(page)).toBe('slowly in the morning');
});

/** Expects clear contrast, and a surface that matches the colour scheme. */
async function expectReadable(surface: Locator, scheme: 'light' | 'dark', textIn?: string) {
  const { text, background } = await surface.evaluate((element, textIn) => {
    const lightness = (colour: string) => {
      const [r, g, b] = colour.match(/\d+/g)!.map(Number);
      return (0.2126 * r! + 0.7152 * g! + 0.0722 * b!) / 255;
    };
    const style = getComputedStyle(textIn ? element.querySelector(textIn)! : element);
    return { text: lightness(style.color), background: lightness(getComputedStyle(element).backgroundColor) };
  }, textIn);
  expect(Math.abs(text - background)).toBeGreaterThan(0.6);
  expect(background > 0.5).toBe(scheme === 'light');
}

for (const scheme of ['light', 'dark'] as const) {
  test(`the button and card are readable in ${scheme} mode, whatever the page's styles`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.addStyleTag({
      content: `button, blockquote, header { display: none !important; }
        div, span, button, blockquote, header { color: red !important; font-size: 2px !important; }`,
    });
    // Selected without the mouse, as the page's styles leave the text too small to drag across.
    await page.evaluate(() => getSelection()!.selectAllChildren(document.querySelector('#water')!));
    await expect(askButton(page)).toBeVisible();
    await expect(askButton(page)).toHaveCSS('font-size', '14px');
    await expectReadable(askButton(page), scheme);

    await askButton(page).click();
    await expect(card(page).getByRole('button', { name: 'Close' })).toBeVisible();
    await expect(quote(page)).toHaveCSS('font-size', '14px');
    await expectReadable(card(page), scheme, 'blockquote');
  });
}

/** The card inside the chat area (right of the sidebar) and clear of the toolbar. */
async function expectCardInChat(page: Page, width: number, bottom: number) {
  await expect(async () => {
    const box = await boxOf(card(page));
    expect(box.x).toBeGreaterThanOrEqual(232);
    expect(box.right).toBeLessThanOrEqual(width);
    expect(box.y).toBeGreaterThan(0);
    expect(box.bottom).toBeLessThanOrEqual(bottom);
    for (const toolbar of await page.getByRole('toolbar').all()) {
      expect(overlaps(box, await boxOf(toolbar))).toBe(false);
    }
  }).toPass({ timeout: 2000 });
}

test('in a chat area narrower than the card, the card shrinks to fit it', async ({ page }) => {
  await page.setViewportSize({ width: 550, height: 800 });
  await select(page, '#water', 'slowly');
  await askButton(page).click();
  await expectCardInChat(page, 550, 800);
});

test('in a chat area shorter than the card, the card shrinks to fit it', async ({ page }) => {
  await page.addStyleTag({ content: '#scroller { height: 300px !important; }' });
  await page.locator('#water').evaluate((p) => (p.textContent = 'Water them slowly. '.repeat(80)));
  await page.locator('#water').click({ clickCount: 3 });
  await askButton(page).click();
  await expectCardInChat(page, 1104, 300);
});

test('in a chat area both narrow and short, the card shrinks to stay clear of the toolbar', async ({ page }) => {
  await page.setViewportSize({ width: 550, height: 800 });
  await page.addStyleTag({ content: '#scroller { height: 320px !important; }' });
  // A long enough quote that the card wants all the height there is.
  await page.locator('#water').evaluate((p) => (p.textContent = 'Water them slowly. '.repeat(40)));
  await page.locator('#water').click({ clickCount: 3 });
  // A toolbar that stays put, across the middle of the chat.
  await page.evaluate(() => {
    const toolbar = document.body.appendChild(document.createElement('div'));
    toolbar.setAttribute('role', 'toolbar');
    toolbar.style.cssText = 'position: fixed; left: 290px; top: 150px; width: 201px; height: 36px';
    toolbar.textContent = 'Reply';
  });
  await askButton(page).click();
  await expectCardInChat(page, 550, 320);
});

test('in a window too narrow for the card to sit in the chat, it still goes beside the passage', async ({ page }) => {
  await page.setViewportSize({ width: 430, height: 800 });
  await select(page, '#water', 'slowly');
  const passage = await selectionBox(page);
  await askButton(page).click();

  await expect(card(page)).toBeVisible();
  const box = await boxOf(card(page));
  const gap = Math.max(box.y - passage.bottom, passage.y - box.bottom);
  expect(gap, 'far from the passage').toBeGreaterThanOrEqual(0);
  expect(gap, 'far from the passage').toBeLessThan(10);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.right).toBeLessThanOrEqual(430);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.bottom).toBeLessThanOrEqual(800);
});

/** Scrolls the quote smoothly and with the wheel, expecting both to get where they are going. */
async function expectQuoteScrolls(page: Page) {
  await quote(page).evaluate((q) => q.scrollTo({ top: 150, behavior: 'smooth' }));
  await expect.poll(() => quote(page).evaluate((q) => q.scrollTop), { timeout: 2000 }).toBe(150);
  await quote(page).hover();
  await page.mouse.wheel(0, 100);
  await expect.poll(() => quote(page).evaluate((q) => q.scrollTop), { timeout: 2000 }).toBe(250);
}

test('a long quote can be scrolled smoothly', async ({ page }) => {
  await page.locator('#water').evaluate((p) => (p.textContent = 'Water them slowly. '.repeat(150)));
  await page.locator('#water').click({ clickCount: 3 });
  await askButton(page).click();
  await expectQuoteScrolls(page);
});

test('a long quote can be scrolled in a card squeezed beside a toolbar', async ({ page }) => {
  await page.setViewportSize({ width: 550, height: 800 });
  await page.addStyleTag({ content: '#scroller { height: 320px !important; }' });
  await page.locator('#water').evaluate((p) => (p.textContent = 'Water them slowly. '.repeat(150)));
  await page.locator('#water').click({ clickCount: 3 });
  await page.evaluate(() => {
    const toolbar = document.body.appendChild(document.createElement('div'));
    toolbar.setAttribute('role', 'toolbar');
    toolbar.style.cssText = 'position: fixed; left: 290px; top: 150px; width: 201px; height: 36px';
    toolbar.textContent = 'Reply';
  });
  await askButton(page).click();
  await expectQuoteScrolls(page);
});
