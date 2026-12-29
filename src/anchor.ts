// Passages on the page: noting where one is, and finding it again.
import { anchorAt, findInText } from './anchor-match.ts';
import { messagePosition } from './collector.ts';
import { NOT_ANCHORED, REPLY } from './page-markers.ts';
import type { Passage } from './passage.ts';
import type { Anchor } from './thread.ts';

/**
 * A message's text without its white space, and where each character of it is.
 * How the page splits text into nodes, and spaces it, is its own affair.
 */
function read(reply: Element) {
  const walker = document.createTreeWalker(reply, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, (node) =>
    node instanceof Element && node.matches(NOT_ANCHORED) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  );
  const nodes: Text[] = [];
  const offsets: number[] = [];
  let text = '';
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!(node instanceof Text)) continue;
    for (const { 0: character, index } of node.data.matchAll(/\S/g)) {
      text += character;
      nodes.push(node);
      offsets.push(index);
    }
  }
  return { text, nodes, offsets };
}

export const bare = (text: string) => text.replace(/\s+/g, '');

export function anchorOf({ reply, range }: Passage): Anchor {
  const { text, nodes, offsets } = read(reply);
  const inside = nodes.flatMap((node, i) =>
    range.comparePoint(node, offsets[i]!) >= 0 && range.comparePoint(node, offsets[i]! + 1) <= 0 ? [i] : [],
  );
  return anchorAt(text, inside[0] ?? 0, inside.length ? inside.at(-1)! - inside[0]! + 1 : 0, messagePosition(reply));
}

export interface Found {
  reply: Element;
  range: Range;
  /** Where the passage begins in the message. */
  start: number;
}

/** Whether a passage found before is still there. */
export const stillAt = ({ reply, range }: Found, anchor: Anchor): boolean =>
  range.startContainer.isConnected &&
  reply.contains(range.startContainer) &&
  bare(range.toString()) === anchor.text &&
  messagePosition(reply) === anchor.position;

/** Where the anchored passage is now, or null unless it is in one place beyond doubt. */
export function findAnchor(anchor: Anchor): Found | null {
  let found: Found | null = null;
  for (const reply of document.querySelectorAll(REPLY)) {
    if (anchor.position !== null && messagePosition(reply) !== anchor.position) continue;
    const { text, nodes, offsets } = read(reply);
    const start = findInText(text, anchor);
    if (start === null) continue;
    if (found) return null;
    const last = start + anchor.text.length - 1;
    const range = document.createRange();
    range.setStart(nodes[start]!, offsets[start]!);
    range.setEnd(nodes[last]!, offsets[last]! + 1);
    found = { reply, range, start };
  }
  return found;
}
