// Read the main chat from the page. Everything specific to claude.ai's markup
// is in SELECTORS, so a site change usually means editing only this file.

export const SELECTORS = {
  user: '[data-testid="user-message"]',
  reply: ".font-claude-response",
};
const ANY = `${SELECTORS.user}, ${SELECTORS.reply}`;

export function chatIdFromPath(path) {
  const m = path.match(/\/chat\/([0-9a-f-]{8,})/i);
  return m ? m[1] : null;
}

/** Message elements in page order, outermost only. */
export function findTurns(root = document) {
  const out = [];
  for (const el of root.querySelectorAll(ANY)) {
    if (out.length && out.at(-1).el.contains(el)) continue;
    out.push({ el, role: el.matches(SELECTORS.user) ? "user" : "assistant" });
  }
  return out;
}

const SKIP = "button, svg, script, style, textarea, input, .katex-html, [aria-hidden='true']:not(.katex-html)";
const BLOCK = /^(P|DIV|SECTION|ARTICLE|BLOCKQUOTE|UL|OL|TABLE|FIGURE|DETAILS)$/;

/** Text of a message, keeping the structure Claude needs: tables, lists, code. */
export function toText(el) {
  const walk = (node) => {
    if (node.nodeType === 3) return node.nodeValue;
    if (node.nodeType !== 1 || node.matches(SKIP)) return "";
    const tag = node.tagName.toUpperCase();
    if (tag === "BR") return "\n";
    if (tag === "PRE") {
      const code = node.querySelector("code") || node;
      const lang = (code.className.match(/language-([\w+#-]+)/) || [])[1] || "";
      return `\n\n\`\`\`${lang}\n${code.textContent.replace(/\n$/, "")}\n\`\`\`\n\n`;
    }
    if (tag === "ANNOTATION") return `$${node.textContent}$`; // LaTeX source inside KaTeX
    if (tag === "MATH") {
      const tex = node.querySelector("annotation");
      return tex ? walk(tex) : node.textContent;
    }
    if (tag === "TR") {
      const cells = [...node.children].map((c) => walk(c).trim().replace(/\s*\n\s*/g, " "));
      const line = `| ${cells.join(" | ")} |\n`;
      return node.querySelector("th") && !node.querySelector("td")
        ? line + `|${cells.map(() => " --- |").join("")}\n`
        : line;
    }
    const inner = [...node.childNodes].map(walk).join("");
    if (/^H[1-6]$/.test(tag)) return `\n\n${"#".repeat(+tag[1])} ${inner.trim()}\n\n`;
    if (tag === "LI") {
      const parent = node.parentElement;
      const mark = parent?.tagName === "OL" ? `${[...parent.children].indexOf(node) + (parent.start || 1)}.` : "-";
      return `\n${mark} ${inner.trim().replace(/\n+/g, "\n  ")}`;
    }
    return BLOCK.test(tag) ? `\n\n${inner}\n\n` : inner;
  };
  return walk(el).replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

const same = (a, b) => a.role === b.role && a.text === b.text;

/**
 * Add what is on the page now to what was seen before, in case the page only
 * keeps the messages near the scroll position. Earlier messages are kept only
 * when the first visible message was seen before, and later ones only when the
 * last was, so an edited chat never drags in its abandoned branch.
 */
export function mergeTurns(seen, now) {
  if (!seen.length || !now.length) return now.length ? now : seen;
  const run = (i, j, step) => {
    let n = 0;
    while (seen[i] && now[j] && same(seen[i], now[j])) { n++; i += step; j += step; }
    return n;
  };
  const best = (j, step) => {
    let at = -1, len = 0;
    for (let i = 0; i < seen.length; i++) {
      const n = run(i, j, step);
      if (n > len) { len = n; at = i; }
    }
    return at;
  };
  const head = best(0, 1);
  const tail = best(now.length - 1, -1);
  return [
    ...(head > 0 ? seen.slice(0, head) : []),
    ...now,
    ...(tail >= 0 ? seen.slice(tail + 1) : []),
  ];
}
