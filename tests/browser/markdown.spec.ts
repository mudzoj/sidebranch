import { buildSync } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { expect, test } from './harness.ts';
import type { Page } from '@playwright/test';

// The renderer by itself, like the collector, so that it can be given anything.
const script = buildSync({
  entryPoints: [fileURLToPath(new URL('../../src/markdown.ts', import.meta.url))],
  bundle: true,
  format: 'iife',
  globalName: 'Markdown',
  write: false,
}).outputFiles[0]!.text;

/** Renders each text in turn into the same place, as a streamed answer would be. */
async function render(page: Page, ...texts: string[]) {
  await page.evaluate(`(() => { ${script}
    const into = document.body.appendChild(document.createElement('div'));
    into.id = 'out';
    const view = Markdown.createMarkdownView(into);
    for (const text of ${JSON.stringify(texts)}) {
      view.render(text);
      window.firstBlock ??= into.firstElementChild;
    }
  })()`);
  return page.locator('#out');
}

test('paragraphs, headings, lists, emphasis, inline code and quotes become elements', async ({ page }) => {
  const out = await render(page, '# Title\n\nSome **bold**, *soft*, ~~gone~~ and `x < y && z`.\n\n3. three\n4. four\n\n- dot\n  - nested\n\n> quoted\n\n---\n\nlast');
  await expect(out.locator('h3')).toHaveText('Title');
  await expect(out.locator('strong')).toHaveText('bold');
  await expect(out.locator('em')).toHaveText('soft');
  await expect(out.locator('del')).toHaveText('gone');
  await expect(out.locator('p code')).toHaveText('x < y && z');
  await expect(out.locator('ol')).toHaveAttribute('start', '3');
  await expect(out.locator('ol li')).toHaveText(['three', 'four']);
  await expect(out.locator('ul ul li')).toHaveText('nested');
  await expect(out.locator('blockquote p')).toHaveText('quoted');
  await expect(out.locator('hr')).toHaveCount(1);
});

test('tables become tables', async ({ page }) => {
  const out = await render(page, '| Plant | Water |\n|---|---:|\n| Tomato | **often** |');
  await expect(out.locator('th')).toHaveText(['Plant', 'Water']);
  await expect(out.locator('td')).toHaveText(['Tomato', 'often']);
  await expect(out.locator('td strong')).toHaveText('often');
});

test('code blocks keep their text exactly and can be copied', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const out = await render(page, '```python\nif a < b:\n    print("&amp;")\n```');
  await expect(out.locator('pre code')).toHaveText('if a < b:\n    print("&amp;")', { useInnerText: true });
  await out.getByRole('button', { name: 'Copy' }).click();
  await expect(out.getByRole('button', { name: 'Copied' })).toBeVisible();
  expect((await page.evaluate(() => navigator.clipboard.readText())).replace(/\r/g, '')).toBe('if a < b:\n    print("&amp;")');
});

test('raw HTML shows as text and nothing in it runs or loads', async ({ page }) => {
  const nasty = '<img src=x onerror="window.ran=1">\n\nInline <b onclick="x">bold</b> <script>window.ran=1</script>\n\n<iframe src="https://example.com"></iframe>';
  const out = await render(page, nasty);
  await expect(out).toContainText('<img src=x onerror="window.ran=1">');
  await expect(out).toContainText('<script>window.ran=1</script>');
  await expect(out).toContainText('<iframe src="https://example.com"></iframe>');
  await expect(out.locator('img, script, iframe, b')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).ran)).toBeUndefined();
});

test('only web links are links, and they open apart from the page', async ({ page }) => {
  const out = await render(
    page,
    '[ok](https://example.com/a "t") http://example.com/b [js](javascript:alert(1)) [JS](JaVaScRiPt:alert(1)) [data](data:text/html,x) [rel](/settings) [mail](mailto:a@example.com) [ref][r]\n\n[r]: vbscript:x',
  );
  const links = out.locator('a');
  await expect(links).toHaveText(['ok', 'http://example.com/b']);
  for (const link of await links.all()) {
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(link).toHaveAttribute('target', '_blank');
    expect(await link.getAttribute('href')).toMatch(/^https?:/);
  }
  await expect(out).toContainText('js JS data rel mail ref');
});

test('images are not loaded, only named and linked', async ({ page }) => {
  const loads: string[] = [];
  page.on('request', (request) => loads.push(request.url()));
  const out = await render(page, '![a chart](https://example.com/c.png?q=secret) ![inline](data:image/png;base64,AAAA)');
  await expect(out.locator('img')).toHaveCount(0);
  await expect(out.getByRole('link', { name: 'Image: a chart' })).toHaveAttribute('href', 'https://example.com/c.png?q=secret');
  await expect(out).toContainText('Image: inline');
  expect(loads).toEqual([]);
});

test('as an answer grows, what is finished is left in place', async ({ page }) => {
  const out = await render(page, 'First.\n\nSec', 'First.\n\nSecond.', 'First.\n\nSecond.\n\n- third');
  await expect(out.locator('p')).toHaveText(['First.', 'Second.']);
  await expect(out.locator('li')).toHaveText('third');
  expect(await page.evaluate(() => (window as any).firstBlock === document.querySelector('#out p'))).toBe(true);
});

test('nesting too deep to build is shown as plain text', async ({ page }) => {
  const out = await render(page, `${'>'.repeat(20000)} deep`);
  await expect(out).toContainText('deep');
});
