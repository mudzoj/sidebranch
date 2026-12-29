import { CHAT_URL, collect, expect, test, textOf } from './harness.ts';

test('reads both sides in order, with paragraphs apart', async ({ page }) => {
  const { messages } = await collect(page);
  expect(messages.map((m) => [m.position, m.role])).toEqual([[1, 'user'], [2, 'assistant'], [3, 'assistant']]);
  expect(messages[0]!.text).toBe('How should I look after tomato plants?');
  expect(await textOf(page, '<div><p>One   line\n of text.</p>\n  <p>Another <strong>bold</strong> <em>one</em>.</p></div>')).toBe(
    'One line of text.\n\nAnother bold one.',
  );
});

test('keeps headings, and nested lists with their markers and numbering', async ({ page }) => {
  const html = `<h2>Feeding</h2>
    <ol start="3">
      <li><p>Water first</p></li>
      <li>Then feed
        <ul><li>potash</li><li>seaweed<ol><li>diluted</li></ol></li></ul>
      </li>
    </ol>
    <h3>Later</h3>`;
  expect(await textOf(page, html)).toBe(
    '## Feeding\n\n3. Water first\n4. Then feed\n   - potash\n   - seaweed\n     1. diluted\n\n### Later',
  );
});

test('writes tables as Markdown tables', async ({ page }) => {
  const html = `<div><table>
    <thead><tr><th>Feed</th><th>When</th></tr></thead>
    <tbody><tr><td>potash | ash</td><td><p>June</p><p>July</p></td></tr><tr><td>none</td><td></td></tr></tbody>
  </table></div>`;
  expect(await textOf(page, html)).toBe(
    '| Feed | When |\n| --- | --- |\n| potash \\| ash | June July |\n| none |  |',
  );
});

// How claude.ai builds a code block is assumed: a label, a Copy button, then pre.
const codeBlock = (label: string, code: string, attributes = '') =>
  `<div><div>${label}</div><div><button>Copy</button></div><div><pre><code ${attributes}>${code}</code></pre></div></div>`;

test('fences code with its language, keeping its whitespace', async ({ page }) => {
  const code = 'def feed():\n\n    <span>return</span>  "potash"\n';
  const expected = '```python\ndef feed():\n\n    return  "potash"\n```';
  expect(await textOf(page, codeBlock('python', code, 'class="language-python"'))).toBe(expected);
  // The label is enough to go on.
  expect(await textOf(page, codeBlock('python', code))).toBe(expected);
  expect(await textOf(page, '<pre><code>  a\n\tb</code></pre>')).toBe('```\n  a\n\tb\n```');
});

test('fences code that contains a fence with a longer one', async ({ page }) => {
  expect(await textOf(page, '<pre><code class="language-md">```\nx\n```</code></pre>')).toBe('````md\n```\nx\n```\n````');
});

test('keeps code in a list item together with the item', async ({ page }) => {
  expect(await textOf(page, '<ul><li>Run<pre><code>a\n  b</code></pre></li></ul>')).toBe(
    '- Run\n  ```\n  a\n    b\n  ```',
  );
});

test('keeps inline code, web links, quotes and line breaks', async ({ page }) => {
  const html = `<p>Use <code>feed()</code> and <code>a \`b\`</code>.<br>See
      <a href="https://example.com/a">the guide</a>, <a href="https://example.com/">https://example.com/</a>
      and <a href="javascript:alert(1)">this</a>.</p>
    <blockquote><p>Little and often.</p><p>Never dry.</p></blockquote><hr>
    <p style="white-space: pre-wrap">one  two
three</p>`;
  expect(await textOf(page, html)).toBe(
    'Use `feed()` and `` a `b` ``.\nSee the guide (https://example.com/a), https://example.com/ and this.\n\n' +
      '> Little and often.\n>\n> Never dry.\n\n---\n\none  two\nthree',
  );
});

test('leaves out what is not shown, and controls', async ({ page }) => {
  const html = `<p>Shown</p>
    <div role="toolbar">Tools</div><span aria-hidden="true">decoration</span><script>var a</script><style>p {}</style>
    <span style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)">screen readers only</span>
    <span style="position:absolute;clip-path:inset(50%)">also for readers</span>
    <div style="display:none">collapsed</div><p hidden>hidden</p><span style="visibility:hidden">invisible</span>
    <sidebranch-root>ours</sidebranch-root>
    <div style="opacity:0">fading in</div>`;
  expect(await textOf(page, html)).toBe('Shown\n\nfading in');
});

test('writes typeset maths as its source', async ({ page }) => {
  // KaTeX shows a drawn copy hidden from readers, and keeps the source beside it.
  const katex = (tex: string) =>
    `<span class="katex"><span class="katex-mathml" style="position:absolute;width:1px;height:1px;overflow:hidden"><math><semantics><mi>x</mi><annotation encoding="application/x-tex">${tex}</annotation></semantics></math></span><span aria-hidden="true">x2</span></span>`;
  expect(await textOf(page, `<p>Area ${katex('x^2')} exactly.</p><span class="katex-display">${katex('a+b')}</span>`)).toBe(
    'Area $x^2$ exactly.\n\n$$a+b$$',
  );
});

test('reads a rich chat as a whole', async ({ page }) => {
  await page.goto(`${CHAT_URL}?rich`);
  const { messages, total } = await collect(page);
  expect(total).toBe(5);
  expect(messages.slice(3).map((m) => [m.role, m.omitted, m.text])).toEqual([
    ['user', ['image'], 'What is wrong with these leaves?\nThey are yellow at the edges.'],
    [
      'assistant',
      [],
      '### Likely causes\n\n1. Too little potash\n   - Feed weekly\n2. Uneven watering\n\n' +
        '| Sign | Cause |\n| --- | --- |\n| Yellow edge | Potash |\n\n```bash\nwater --slowly\n  --early\n```\n\n' +
        'Read the guide (https://example.com/tomatoes).',
    ],
  ]);
});

test('leaves hidden list items out without upsetting the numbering', async ({ page }) => {
  const html = `<ol><li>One</li><li hidden>gone</li><li style="display:none">gone too</li><button>Copy</button><li>Two</li></ol>`;
  expect(await textOf(page, html)).toBe('1. One\n2. Two');
});

test('keeps the markers of a list placed straight inside another', async ({ page }) => {
  expect(await textOf(page, '<ol><li>One</li><ul><li>inner</li></ul><li>Two</li></ol>')).toBe('1. One\n   - inner\n2. Two');
});

test('leaves hidden rows, cells and captions out of tables', async ({ page }) => {
  const html = `<table><caption hidden>secret caption</caption>
    <thead style="display:none"><tr><th>old head</th></tr></thead>
    <tbody><tr><th>Feed</th><td style="display:none">secret</td><th>When</th></tr>
    <tr hidden><td>hidden row</td></tr><tr><td>potash</td><td aria-hidden="true">x</td><td>June</td></tr></tbody></table>`;
  expect(await textOf(page, html)).toBe('| Feed | When |\n| --- | --- |\n| potash | June |');
});
