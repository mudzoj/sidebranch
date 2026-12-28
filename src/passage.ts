import { EDITABLE, REPLY } from './page-markers.ts';

export interface Passage {
  reply: Element;
  /** From the first to the last selected character. */
  range: Range;
  /** What the range held when captured. */
  selected: string;
  /** The passage as the user saw it, with its line breaks. */
  text: string;
  /** The chat it was selected in. */
  chat: string;
}

/** The selected passage, if it lies entirely inside one reply. */
export function readPassage(selection: Selection): Passage | null {
  if (selection.isCollapsed || !selection.rangeCount) return null;
  const nodes = selectedText(selection.getRangeAt(0));
  const reply = nodes[0]?.parentElement?.closest(REPLY);
  if (!reply || nodes.at(-1)!.parentElement?.closest(REPLY) !== reply) return null;
  if (nodes.some((node) => node.parentElement?.closest(EDITABLE))) return null;
  const first = nodes[0]!;
  const last = nodes.at(-1)!;
  const selected = selection.getRangeAt(0);
  const range = document.createRange();
  range.setStart(first, first === selected.startContainer ? selected.startOffset : 0);
  range.setEnd(last, last === selected.endContainer ? selected.endOffset : last.length);
  const text = selection.toString().replace(/^\s*\n/, '').trimEnd();
  return { reply, range, selected: range.toString(), text, chat: location.pathname };
}

/** False once the page has redrawn or removed what was selected. */
export function isIntact(passage: Passage): boolean {
  return passage.reply.isConnected && passage.range.toString() === passage.selected;
}

/**
 * The text nodes that contribute something visible to the selection. A range's
 * own boundaries can't be trusted: a triple-click ends at offset 0 of whatever
 * follows the paragraph.
 */
function selectedText(range: Range): Text[] {
  const top = range.commonAncestorContainer;
  if (top instanceof Text) return top.data.slice(range.startOffset, range.endOffset).trim() ? [top] : [];
  const walker = document.createTreeWalker(top, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    if (!range.intersectsNode(node)) continue;
    const from = node === range.startContainer ? range.startOffset : 0;
    const to = node === range.endContainer ? range.endOffset : node.length;
    if (node.data.slice(from, to).trim()) nodes.push(node);
  }
  return nodes;
}
