// Remember a highlighted passage by its text and surroundings, and find it
// again after a reload. The approach (quote plus context, W3C TextQuoteSelector
// style) follows Marginalia by Midhun Krishna, MIT License; see NOTICE.md.

const CONTEXT = 64;

function textNodes(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  let pos = 0;
  while (walker.nextNode()) {
    const node = walker.currentNode;
    nodes.push({ node, start: pos, end: pos + node.length });
    pos += node.length;
  }
  return nodes;
}

export function fromRange(range, root) {
  const before = document.createRange();
  before.selectNodeContents(root);
  before.setEnd(range.startContainer, range.startOffset);
  const full = root.textContent;
  let start = before.toString().length;
  let exact = range.toString();
  start += exact.length - exact.trimStart().length;
  exact = exact.trim();
  return {
    exact,
    prefix: full.slice(Math.max(0, start - CONTEXT), start),
    suffix: full.slice(start + exact.length, start + exact.length + CONTEXT),
    head: full.slice(0, 80),
  };
}

const commonPrefix = (a, b) => { let n = 0; while (n < a.length && a[n] === b[n]) n++; return n; };
const commonSuffix = (a, b) => { let n = 0; while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n++; return n; };

/**
 * Pure: best place for the anchor among several reply texts, as {index, offset}.
 * Null when it is missing or when two places fit equally well: a missing
 * highlight is better than one on the wrong words.
 */
export function findAnchor(texts, anchor) {
  let best = null, bestScore = -1, tied = false;
  const needed = anchor.prefix.length + anchor.suffix.length > 0;
  texts.forEach((text, index) => {
    const sameReply = anchor.head && text.startsWith(anchor.head) ? 1000 : 0;
    for (let at = text.indexOf(anchor.exact); at >= 0; at = text.indexOf(anchor.exact, at + 1)) {
      const end = at + anchor.exact.length;
      const around =
        commonSuffix(text.slice(Math.max(0, at - CONTEXT), at), anchor.prefix) +
        commonPrefix(text.slice(end, end + CONTEXT), anchor.suffix);
      if (needed && !around) continue;
      const score = sameReply + around;
      if (score > bestScore) { best = { index, offset: at }; bestScore = score; tied = false; }
      else if (score === bestScore) tied = true;
    }
  });
  return tied ? null : best;
}

export function toRange(root, offset, length) {
  const nodes = textNodes(root);
  const first = nodes.find((n) => n.end > offset);
  const last = nodes.find((n) => n.end >= offset + length);
  if (!first || !last) return null;
  const range = document.createRange();
  range.setStart(first.node, offset - first.start);
  range.setEnd(last.node, offset + length - last.start);
  return range;
}
