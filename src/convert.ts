// Turns a message as it is shown into text a model can read. The page is
// untrusted: its text is only ever read, and only as text.
import { DISPLAY_MATHS, LANGUAGE_CLASS, MATHS, MATHS_SOURCE, NOT_CONTENT } from './page-markers.ts';
import type { Section } from './section.ts';

const BLOCKS = new Set(
  'ADDRESS ARTICLE ASIDE DD DETAILS DIV DL DT FIGCAPTION FIGURE FOOTER H1 H2 H3 H4 H5 H6 HEADER HR LI MAIN NAV OL P PRE SECTION SUMMARY TABLE UL BLOCKQUOTE'.split(
    ' ',
  ),
);

function list(element: Element): string {
  let number = element instanceof HTMLOListElement ? element.start : 0;
  let marker = '';
  const items: string[] = [];
  for (const child of element.children) {
    if (skipped(child)) continue;
    if (child.tagName !== 'LI') {
      // A list placed directly in another, without an item around it, sits under
      // the item before.
      items.push(...block(child).map((text) => indent(text, ' '.repeat(marker.length || 2))));
      continue;
    }
    marker = element.tagName === 'OL' ? `${number++}. ` : '- ';
    const text = blocks(child).join('\n');
    if (text) items.push(marker + indent(text, ' '.repeat(marker.length)).slice(marker.length));
  }
  return items.join('\n');
}

const indent = (text: string, by: string) => text.replace(/^(?=.)/gm, by);

function table(element: HTMLTableElement): string[] {
  const shown = (part: Element) => !skipped(part);
  const rows = [...element.rows]
    .filter((row) => (row.parentElement === element || shown(row.parentElement!)) && shown(row))
    .map((row) =>
      [...row.cells].filter(shown).map((cell) => blocks(cell).join(' ').replace(/\n/g, ' ').replace(/\|/g, '\\|')),
    );
  const width = Math.max(0, ...rows.map((row) => row.length));
  if (!width) return [];
  const line = (cells: string[]) => `| ${Array.from({ length: width }, (_, i) => cells[i] ?? '').join(' | ')} |`;
  const [head, ...body] = rows;
  const written = [line(head!), line(Array(width).fill('---')), ...body.map(line)].join('\n');
  const caption = element.caption && shown(element.caption) ? blocks(element.caption) : [];
  return [...caption, written];
}

/** Controls, decoration and our own elements, none of which is part of what was said. */
function skipped(element: Element): boolean {
  if (element.matches(NOT_CONTENT) || element.hasAttribute('hidden')) return true;
  const style = getComputedStyle(element);
  if (style.display === 'none' || style.visibility === 'hidden') return true;
  // The usual ways of leaving text for screen readers only.
  const clipped = /^rect\((0(px)?[, ]*){4}\)$/.test(style.clip) || style.clipPath === 'inset(50%)';
  const speck = style.overflow === 'hidden' && parseFloat(style.width) <= 1 && parseFloat(style.height) <= 1;
  return clipped || (speck && /^(absolute|fixed)$/.test(style.position));
}

/** The text inside `element` exactly as written. */
function exactText(element: Node): string {
  if (element instanceof Text) return element.data;
  if (element instanceof HTMLBRElement) return '\n';
  if (element instanceof Element && skipped(element)) return '';
  return [...element.childNodes].map(exactText).join('');
}

function code(pre: Element): string {
  const language = [pre, ...pre.querySelectorAll('code')]
    .map((element) => LANGUAGE_CLASS.exec(element.getAttribute('class') ?? '')?.[1])
    .find(Boolean);
  const text = exactText(pre).replace(/\n$/, '');
  const inside = (text.match(/`{3,}/g) ?? []).map((run) => run.length);
  const fence = '`'.repeat(Math.max(2, ...inside) + 1);
  return `${fence}${language ?? ''}\n${text}\n${fence}`;
}

/** A container holding code and the label above it, with the label read as its language. */
function labelled(container: Element, written: string[]): string[] {
  const [label, fenced] = written;
  if (written.length !== 2 || !/^[\w+#.-]{1,20}$/.test(label!) || container.querySelectorAll('pre').length !== 1) {
    return written;
  }
  const holder = [...container.children].find((child) => child.textContent?.trim() === label);
  if (!holder || !/^(DIV|SPAN)$/.test(holder.tagName) || holder.childElementCount) return written;
  const [, fence, language] = /^(`{3,})(.*)/.exec(fenced!) ?? [];
  if (!fence || (language && language !== label!.toLowerCase())) return written;
  return [language ? fenced! : fence + label!.toLowerCase() + fenced!.slice(fence.length)];
}

function inlineCode(element: Element): string {
  const text = exactText(element);
  if (!text.includes('`')) return text && `\`${text}\``;
  const fence = '`'.repeat(Math.max(...(text.match(/`+/g) ?? []).map((run) => run.length)) + 1);
  return `${fence} ${text} ${fence}`;
}

/** Typeset maths as the source it was made from, or null if this isn't maths. */
function maths(element: Element): string | null {
  if (!element.matches(MATHS)) return null;
  const source = element.querySelector(MATHS_SOURCE)?.textContent;
  return source ? `$${source}$` : null;
}

/** A link as its words followed by where it goes, for web addresses only. */
function link(element: HTMLAnchorElement): string {
  const text = blocks(element).join(' ');
  const web = element.hasAttribute('href') && /^https?:$/.test(element.protocol);
  if (!web) return text;
  const address = element.getAttribute('href')!;
  const url = /^https?:/i.test(address) ? address : element.href;
  return !text || text === url ? url : `${text} (${url})`;
}

/** One block element, as the blocks it amounts to. */
function block(element: Element): string[] {
  if (element.tagName === 'UL' || element.tagName === 'OL') return [list(element)].filter(Boolean);
  if (element instanceof HTMLTableElement) return table(element);
  if (element.tagName === 'PRE') return [code(element)];
  if (element.tagName === 'HR') return ['---'];
  if (element.tagName === 'BLOCKQUOTE') {
    const quoted = blocks(element).join('\n\n');
    return quoted ? [quoted.replace(/^/gm, '> ').replace(/> $/gm, '>')] : [];
  }
  const heading = /^H([1-6])$/.exec(element.tagName);
  if (heading) return blocks(element).map((text) => `${'#'.repeat(Number(heading[1]))} ${text}`);
  return labelled(element, blocks(element));
}

/** What is inside `element`, as blocks to be kept apart. */
function blocks(element: Element): string[] {
  const out: string[] = [];
  let line = '';
  const end = () => {
    // Only blank lines are trimmed from the front, so that indentation as typed stays.
    const text = line.replace(/^\s*\n/, '').trimEnd();
    if (text) out.push(text);
    line = '';
  };
  /** Adds text in which runs of white space count as one space. */
  const add = (text: string) => {
    line += !line || /\s$/.test(line) ? text.replace(/^ /, '') : text;
  };
  const walk = (node: Node) => {
    if (node instanceof Text) {
      const whiteSpace = node.parentElement ? getComputedStyle(node.parentElement).whiteSpace : '';
      if (/^(pre|break-spaces)/.test(whiteSpace)) line += node.data;
      else add(node.data.replace(/[ \t\n\r\f]+/g, ' '));
    } else if (node instanceof Element && !skipped(node)) {
      const tex = maths(node);
      if (node.matches(DISPLAY_MATHS)) {
        const source = node.querySelector(MATHS_SOURCE)?.textContent;
        end();
        if (source) out.push(`$$${source}$$`);
      } else if (tex !== null) add(tex);
      else if (node instanceof HTMLBRElement) line = `${line.trimEnd()}\n`;
      else if (node.tagName === 'CODE') add(inlineCode(node));
      else if (node instanceof HTMLAnchorElement) add(link(node));
      else if (BLOCKS.has(node.tagName)) {
        end();
        out.push(...block(node));
      } else node.childNodes.forEach(walk);
    }
  };
  element.childNodes.forEach(walk);
  end();
  return out;
}

export function messageText(message: Element): string {
  return blocks(message).join('\n\n');
}

/** What a passage is given as part of: a whole paragraph, list item, code block, table row or heading. */
const UNIT = 'p, li, pre, tr, h1, h2, h3, h4, h5, h6';
const HEADING = 'h1, h2, h3, h4, h5, h6';

function unitOf(node: Node, reply: Element): Element {
  const element = node instanceof Element ? node : node.parentElement!;
  // An item or a row is given whole, not only the paragraph in it.
  let unit = element.closest('li, tr') ?? element.closest(UNIT);
  if (!unit || !reply.contains(unit)) {
    unit = element;
    while (unit !== reply && !BLOCKS.has(unit.tagName)) unit = unit.parentElement!;
  }
  return unit;
}

/** A unit as text. A table row of a passage is given the headings of its columns. */
function unitText(unit: Element, headed = false): string {
  if (skipped(unit)) return '';
  if (unit.tagName === 'LI') {
    const list = unit.parentElement;
    const number = list instanceof HTMLOListElement ? list.start + [...list.children].indexOf(unit) : null;
    const marker = number === null ? '- ' : `${number}. `;
    const text = blocks(unit).join('\n');
    return text && marker + indent(text, ' '.repeat(marker.length)).slice(marker.length);
  }
  if (unit instanceof HTMLTableRowElement) {
    const line = (row: HTMLTableRowElement) =>
      `| ${[...row.cells].map((cell) => blocks(cell).join(' ').replace(/\n/g, ' ').replace(/\|/g, '\\|')).join(' | ')} |`;
    const head = unit.closest('table')!.rows[0]!;
    if (!headed || head === unit) return line(unit);
    return [line(head), `|${' --- |'.repeat(head.cells.length)}`, line(unit)].join('\n');
  }
  return block(unit).join('\n\n');
}

/** The nearest unit after `from`, or before it, that has something in it. */
function beside(from: Element, reply: Element, way: 'previousElementSibling' | 'nextElementSibling'): Element | null {
  for (let at = from; at !== reply; at = at.parentElement!) {
    for (let sibling = at[way]; sibling; sibling = sibling[way]) {
      // Into a list or table, as far as its nearest item or row.
      const inside = sibling.matches(UNIT) ? [] : [...sibling.querySelectorAll(UNIT)];
      const nearest = (way === 'nextElementSibling' ? inside[0] : inside.at(-1)) ?? sibling;
      if (!skipped(sibling) && unitText(nearest)) return nearest;
    }
  }
  return null;
}

/** The part of `reply` around the passage that `range` covers. */
export function sectionOf(reply: Element, range: Range): Section {
  const first = unitOf(range.startContainer, reply);
  const end = unitOf(range.endContainer, reply);
  const units = [first];
  let last = first;
  while (!last.contains(end)) {
    const next = beside(last, reply, 'nextElementSibling');
    if (!next) break;
    units.push((last = next));
  }
  const heading = [...reply.querySelectorAll(HEADING)]
    .filter((h) => !first.contains(h) && h.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING && !skipped(h))
    .at(-1);
  const previous = beside(first, reply, 'previousElementSibling');
  const next = beside(last, reply, 'nextElementSibling');
  const own = units.map((unit) => unitText(unit, true)).join('\n\n');

  const lead = document.createRange();
  lead.setStart(first, 0);
  lead.setEnd(range.startContainer, range.startOffset);
  const preceding = lead.toString();
  const squeeze = (text: string) => text.replace(/\s+/g, ' ');
  const plain = (text: string) => squeeze(text).toLowerCase();
  const repeats = plain(first.textContent!).split(plain(range.toString())).length > 2;
  const follows = squeeze(preceding).trimStart().slice(-60);
  return {
    heading: heading ? unitText(heading) : '',
    before: previous && previous !== heading ? unitText(previous) : '',
    own,
    after: next ? unitText(next) : '',
    // The text sent differs a little from the page's, so this is only about right.
    at: Math.round((preceding.length / (first.textContent!.length || 1)) * unitText(first, true).length),
    follows: repeats && follows ? follows : null,
  };
}
