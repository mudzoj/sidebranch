// Shows an answer's Markdown by building elements from marked's tokens. The text
// is untrusted: it only ever goes in as text, never as HTML.
import { marked, type Token, type Tokens, type TokensList } from 'marked';

function element<K extends keyof HTMLElementTagNameMap>(tag: K, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag);
  made.append(...children);
  return made;
}

/** A link, if `href` is a whole web address; otherwise just what it would have held. */
function link(href: string, children: (Node | string)[]): (Node | string)[] {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return children;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return children;
  const made = element('a', ...children);
  made.href = url.href;
  made.target = '_blank';
  made.rel = 'noopener noreferrer';
  return [made];
}

export function copyButton(label: string, text: () => string): HTMLButtonElement {
  const button = element('button', label);
  button.type = 'button';
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(text());
      button.textContent = 'Copied';
    } catch {
      button.textContent = "Couldn't copy";
    }
    setTimeout(() => (button.textContent = label), 2000);
  });
  return button;
}

const inline = (tokens: Token[]): (Node | string)[] => tokens.flatMap(nodes);

function codeBlock(text: string): HTMLElement {
  const code = element('code', text);
  const made = element('div', copyButton('Copy', () => code.textContent!), element('pre', code));
  made.className = 'code';
  return made;
}

function table({ header, rows, align }: Tokens.Table): HTMLElement {
  const row = (cells: Tokens.TableCell[], tag: 'th' | 'td') =>
    element('tr', ...cells.map((cell, i) => {
      const made = element(tag, ...inline(cell.tokens));
      if (align[i]) made.style.textAlign = align[i];
      return made;
    }));
  const made = element('div', element('table', element('thead', row(header, 'th')), element('tbody', ...rows.map((cells) => row(cells, 'td')))));
  made.className = 'table';
  return made;
}

/** What one token is shown as. Anything not provided for is shown as written. */
function nodes(token: Token): (Node | string)[] {
  const t = token as Tokens.Generic;
  switch (t.type) {
    case 'space':
    case 'def':
      return [];
    case 'paragraph':
      return [element('p', ...inline(t.tokens!))];
    case 'heading':
      // Below the card's own headings in rank.
      return [element(`h${Math.min(6, t.depth + 2) as 3 | 4 | 5 | 6}`, ...inline(t.tokens!))];
    case 'code':
      return [codeBlock(t.text)];
    case 'blockquote': {
      const quote = element('blockquote', ...inline(t.tokens!));
      quote.className = 'quoted';
      return [quote];
    }
    case 'list': {
      const list = element(t.ordered ? 'ol' : 'ul', ...(t as Tokens.List).items.map((item) => element('li', ...inline(item.tokens))));
      if (t.ordered && t.start !== 1) (list as HTMLOListElement).start = t.start;
      return [list];
    }
    case 'table':
      return [table(t as Tokens.Table)];
    case 'hr':
      return [element('hr')];
    case 'br':
      return [element('br')];
    case 'strong':
      return [element('strong', ...inline(t.tokens!))];
    case 'em':
      return [element('em', ...inline(t.tokens!))];
    case 'del':
      return [element('del', ...inline(t.tokens!))];
    case 'codespan':
      return [element('code', t.text)];
    case 'link':
      return link(t.href, inline(t.tokens!));
    case 'image':
      // Loading it would tell its server that the answer was read.
      return link(t.href, [`Image: ${t.text || t.href}`]);
    case 'text':
      return t.tokens ? inline(t.tokens) : [t.text];
    case 'escape':
      return [t.text];
    case 'checkbox':
      return [t.checked ? '[x] ' : '[ ] '];
    case 'html':
      // Shown, not obeyed.
      return t.block ? [element('p', t.raw.trimEnd())] : [t.raw];
    default:
      return [t.raw];
  }
}

export function createMarkdownView(into: HTMLElement): { render: (markdown: string) => void } {
  /** What each top-level token on show was made from, and became. */
  let shown: { type: string; raw: string; made: ChildNode[] }[] = [];
  let definitions = '';

  function update(tokens: TokensList) {
    // A link's definition can arrive after the text that uses it.
    const now = JSON.stringify(tokens.links);
    if (now !== definitions) {
      definitions = now;
      shown = [];
      into.replaceChildren();
    }
    let same = 0;
    while (same < shown.length && shown[same]!.raw === tokens[same]?.raw && shown[same]!.type === tokens[same]!.type) same++;
    // A code block still arriving only gets longer, so its button stays put.
    const open = shown[same];
    if (open?.type === 'code' && tokens[same]?.type === 'code') {
      (open.made[0] as Element).querySelector('code')!.textContent = (tokens[same] as Tokens.Code).text;
      open.raw = tokens[same]!.raw;
      same++;
    }
    for (const block of shown.splice(same)) for (const node of block.made) node.remove();
    for (const token of tokens.slice(same)) {
      const made = nodes(token).map((node) => (typeof node === 'string' ? document.createTextNode(node) : (node as ChildNode)));
      into.append(...made);
      shown.push({ type: token.type, raw: token.raw, made });
    }
  }

  return {
    render(markdown) {
      try {
        update(marked.lexer(markdown));
      } catch {
        // Nested too deeply to follow. The words still matter.
        shown = [];
        definitions = '';
        into.textContent = markdown;
      }
    },
  };
}
