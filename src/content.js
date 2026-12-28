// The side-thread interface on claude.ai: Ask button, highlights, markers, card.
import DOMPurify from "dompurify";
import { marked } from "marked";
import css from "./content.css";
import { findAnchor, fromRange, toRange } from "./lib/anchor.js";
import { openInClaude } from "./lib/request.js";
import { SELECTORS, chatIdFromPath, findTurns, mergeTurns, toText } from "./lib/transcript.js";

const CARD_WIDTH = 380;
const GAP = 16;

// ---------- small helpers ----------

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key in node) node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.filter((c) => c != null));
  return node;
}

async function call(type, data = {}) {
  const reply = await chrome.runtime.sendMessage({ type, ...data });
  if (reply?.error) throw new Error(reply.error);
  return reply?.value;
}

function renderMarkdown(text) {
  const clean = DOMPurify.sanitize(marked.parse(text, { gfm: true, breaks: true }), {
    // No images or forms: an answer must not be able to load anything by itself.
    ALLOWED_TAGS: ["p", "br", "strong", "em", "del", "code", "pre", "ul", "ol", "li", "blockquote", "h1", "h2", "h3", "h4", "h5", "h6", "table", "thead", "tbody", "tr", "th", "td", "hr", "a"],
    ALLOWED_ATTR: ["href", "start", "align"],
    ALLOWED_URI_REGEXP: /^https?:/i,
    RETURN_DOM_FRAGMENT: true,
  });
  for (const a of clean.querySelectorAll("a")) Object.assign(a, { target: "_blank", rel: "noopener noreferrer" });
  return clean;
}

// ---------- state ----------

let chatId = null;
let seen = []; // main chat turns, including ones the page has since unloaded
let threads = [];
let placed = new Map(); // thread id -> {range, reply}
let openId = null; // thread shown in the card
let hasKey = false;
const running = new Map(); // thread id -> port
const stops = new Map(); // thread id -> stop the running answer
const removed = new Set(); // deleted threads, so a late save can't bring one back
const drafts = new Map(); // thread id -> unsent text

const openThread = () => threads.find((t) => t.id === openId) || null;

// ---------- page elements (in a shadow root, so styles don't mix) ----------

const host = el("sidebranch-root");
const root = host.attachShadow({ mode: "open" });
const askButton = el("button", { className: "ask", hidden: true, textContent: "Ask", onmousedown: (e) => e.preventDefault(), onclick: startThread });
const markers = el("div");
const card = el("section", { className: "card", hidden: true, role: "dialog", "aria-label": "Side thread" });
root.append(el("style", { textContent: css }), markers, askButton, card);
// Claude's page listens for typing and moves focus to its own box.
for (const type of ["keydown", "keyup", "keypress", "paste", "copy", "cut", "beforeinput", "input"]) host.addEventListener(type, (e) => e.stopPropagation());

// Highlights use the CSS Custom Highlight API: the page's own elements are
// never changed, so they can't break when Claude re-renders a message.
const highlight = new Highlight();
const activeHighlight = new Highlight();
CSS.highlights.set("sidebranch", highlight);
CSS.highlights.set("sidebranch-active", activeHighlight);
document.head.append(el("style", {
  textContent: `::highlight(sidebranch){background-color:rgba(74,160,134,.26)}::highlight(sidebranch-active){background-color:rgba(74,160,134,.5)}`,
}));

// ---------- reading the page ----------

function readChat() {
  seen = mergeTurns(seen, findTurns().map(({ el, role }) => ({ role, text: toText(el) })).filter((t) => t.text));
  return seen;
}

function placeThreads() {
  const replies = findTurns().filter((t) => t.role === "assistant").map((t) => t.el);
  const texts = replies.map((r) => r.textContent);
  placed = new Map();
  highlight.clear();
  activeHighlight.clear();
  for (const thread of threads) {
    const hit = findAnchor(texts, thread.anchor);
    const range = hit && toRange(replies[hit.index], hit.offset, thread.anchor.exact.length);
    if (!range) continue;
    placed.set(thread.id, { range, reply: replies[hit.index] });
    (thread.id === openId ? activeHighlight : highlight).add(range);
  }
  layout();
}

let refreshTimer;
function scheduleRefresh() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(refresh, 250);
}

async function refresh() {
  const id = chatIdFromPath(location.pathname);
  if (id !== chatId) {
    chatId = id;
    seen = [];
    threads = [];
    openId = null;
    askButton.hidden = true;
    renderCard();
    if (id) {
      const loaded = await call("getThreads", { chatId: id }).catch(() => []);
      if (chatId !== id) return;
      threads = loaded;
      // Anything still "streaming" in storage was cut off by a closed tab.
      for (const m of threads.flatMap((t) => t.messages)) if (m.status === "streaming") Object.assign(m, { status: "error", error: "This answer was interrupted." });
    }
  }
  if (!chatId) return placeThreads();
  readChat();
  placeThreads();
}

// ---------- selecting text ----------

function selectedPassage() {
  const selection = getSelection();
  if (!chatId || !selection.rangeCount || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  const replyOf = (node) => (node.nodeType === 1 ? node : node.parentElement)?.closest(SELECTORS.reply);
  const reply = replyOf(range.startContainer);
  if (!reply || !range.toString().trim()) return null;
  // Triple-click ends the selection at the start of the next element.
  if (!reply.contains(range.endContainer)) {
    if (range.endOffset !== 0) return null;
    const trimmed = range.cloneRange();
    trimmed.setEnd(reply, reply.childNodes.length);
    if (trimmed.toString().trim() !== range.toString().trim()) return null;
    return { range: trimmed, reply };
  }
  return { range, reply };
}

function updateAskButton() {
  const passage = selectedPassage();
  askButton.hidden = !passage;
  if (!passage) return;
  const rects = passage.range.getClientRects();
  const box = rects[rects.length - 1] || passage.range.getBoundingClientRect();
  askButton.style.left = `${Math.min(box.right + 6, innerWidth - 70)}px`;
  askButton.style.top = `${Math.min(Math.max(box.bottom + 6, 8), innerHeight - 44)}px`;
}

function startThread() {
  const passage = selectedPassage();
  if (!passage) return;
  const { range, reply } = passage;
  const node = range.commonAncestorContainer;
  const block = (node.nodeType === 1 ? node : node.parentElement).closest("tr, li, p, pre, blockquote, h1, h2, h3, h4");
  const anchor = { ...fromRange(range, reply), context: block && reply.contains(block) ? toText(block).slice(0, 1500) : "" };
  const existing = threads.find((t) => t.anchor.exact === anchor.exact && t.anchor.prefix === anchor.prefix && t.anchor.head === anchor.head);
  const thread = existing || { id: crypto.randomUUID(), createdAt: Date.now(), anchor, messages: [] };
  if (!existing) threads.push(thread);
  getSelection().removeAllRanges();
  askButton.hidden = true;
  show(thread.id);
}

// ---------- opening and closing ----------

function show(id) {
  dropEmpty(id);
  openId = id;
  renderCard();
  placeThreads();
  card.querySelector("textarea")?.focus({ preventScroll: true });
  call("hasKey").then((value) => { if (value !== hasKey) { hasKey = value; renderFoot(); } }, () => {});
}

function close() {
  dropEmpty(null);
  openId = null;
  renderCard();
  placeThreads();
}

// A highlight with no question asked isn't worth keeping.
function dropEmpty(keep) {
  threads = threads.filter((t) => t.id === keep || t.messages.length);
}

async function remove(thread) {
  removed.add(thread.id);
  stops.get(thread.id)?.();
  threads = threads.filter((t) => t !== thread);
  close();
  await call("deleteThread", { chatId, id: thread.id });
}

// ---------- asking ----------

function save(id, thread) {
  if (removed.has(thread.id)) return;
  return call("saveThread", { chatId: id, thread }).catch(() => {
    if (openId === thread.id) note("Couldn't save this thread. Reload the page to keep using Sidebranch.");
  });
}

function ask(thread, text) {
  thread.messages.push({ role: "user", text, at: Date.now() });
  answer(thread);
}

function retry(thread) {
  if (thread.messages.at(-1).role === "assistant") thread.messages.pop();
  answer(thread);
}

function answer(thread) {
  const id = chatId;
  const chat = readChat();
  const request = { type: "ask", chat, thread: structuredClone(thread) };
  const message = { role: "assistant", text: "", status: "streaming", at: Date.now() };
  thread.messages.push(message);
  const port = chrome.runtime.connect({ name: "ask" });
  running.set(thread.id, port); // before rendering, so the card shows Stop
  save(id, thread);
  renderCard();
  placeThreads();

  const ping = setInterval(() => port.postMessage({ type: "ping" }), 20000); // keeps the worker awake
  const autosave = setInterval(() => save(id, thread), 2000);
  const finish = (changes) => {
    if (message.status !== "streaming") return;
    Object.assign(message, changes);
    clearInterval(ping);
    clearInterval(autosave);
    if (running.get(thread.id) === port) running.delete(thread.id);
    port.disconnect();
    save(id, thread);
    if (openId === thread.id) renderCard();
    layout();
  };
  stops.set(thread.id, () => finish({ status: message.text ? "stopped" : "error", error: message.text ? undefined : "Stopped." }));

  port.onMessage.addListener((event) => {
    if (event.type === "text") {
      message.text += event.text;
      if (openId === thread.id) renderStream(message);
    } else if (event.type === "done") {
      finish(message.text ? { status: event.truncated ? "stopped" : "done" } : { status: "error", error: "Claude sent an empty answer." });
    } else if (event.type === "error") {
      if (event.code === "refusal") message.text = ""; // a declined answer is incomplete, so don't keep it
      finish({ status: "error", error: event.message, code: event.code });
    }
  });
  port.onDisconnect.addListener(() => finish({ status: "error", error: "This answer was interrupted." }));
  port.postMessage(request);
}
async function askInClaude(thread, text) {
  const { url, paste } = openInClaude(readChat(), thread, text);
  if (paste) {
    try {
      await navigator.clipboard.writeText(paste);
    } catch {
      return note("Couldn't copy the chat. Click the page and try again.");
    }
  }
  window.open(url, "_blank", "noopener");
  thread.messages.push({ role: "user", text, at: Date.now(), openedInClaude: true, pasted: Boolean(paste) });
  save(chatId, thread);
  renderCard();
  placeThreads();
}

// ---------- the card ----------

let body, foot;

function renderCard() {
  const thread = openThread();
  card.hidden = !thread;
  if (!thread) return card.replaceChildren();
  const hadFocus = card.contains(root.activeElement);
  const head = el("header", {},
    el("span", { className: "quote", textContent: thread.anchor.exact, title: thread.anchor.exact }),
    thread.messages.length ? el("button", { className: "icon", title: "Delete thread", "aria-label": "Delete thread", textContent: "×", onclick: () => confirmDelete(thread, head) }) : null,
    el("button", { className: "icon", title: "Close and keep the highlight (Esc)", "aria-label": "Close", textContent: "–", onclick: close }),
  );
  body = el("div", { className: "body" }, ...thread.messages.map((m) => bubble(thread, m)));
  foot = el("footer");
  card.replaceChildren(head, body, foot);
  renderFoot();
  if (hadFocus) foot.querySelector("textarea").focus({ preventScroll: true }); // so typing and Esc keep working
  body.scrollTop = body.scrollHeight;
  layout();
}

function confirmDelete(thread, head) {
  const cancel = el("button", { className: "plain", textContent: "Keep", onclick: renderCard });
  head.replaceChildren(el("span", { className: "quote", textContent: "Delete this thread?" }), cancel, el("button", { className: "danger", textContent: "Delete", onclick: () => remove(thread) }));
  cancel.focus();
}

function bubble(thread, m) {
  if (m.role === "user") {
    const hint = m.pasted ? "Opened in a new Claude chat. Paste there to add this chat, then send." : "Opened in a new Claude chat.";
    return el("div", { className: "user" }, el("div", { className: "said", textContent: m.text }), m.openedInClaude ? el("div", { className: "hint", textContent: hint }) : null);
  }
  const node = el("div", { className: "answer" });
  if (m.text) node.append(renderMarkdown(m.text));
  if (m.status === "streaming" && !m.text) node.append(el("div", { className: "hint thinking", textContent: "Thinking..." }));
  if (m.status === "stopped") node.append(el("div", { className: "hint", textContent: "Stopped early." }));
  if (m.status === "error") {
    node.append(el("div", { className: "error", role: "alert" }, el("span", { textContent: m.error }),
      m === thread.messages.at(-1) ? el("button", { className: "plain", textContent: "Retry", onclick: () => retry(thread) }) : null,
      m.code === "key" ? el("button", { className: "plain", textContent: "Settings", onclick: () => call("openSettings") }) : null));
  }
  return node;
}

let streamFrame = 0;
function renderStream(message) {
  if (streamFrame) return;
  streamFrame = requestAnimationFrame(() => {
    streamFrame = 0;
    const node = body?.lastElementChild;
    if (message.status !== "streaming" || openThread()?.messages.at(-1) !== message || !node) return;
    const follow = body.scrollHeight - body.scrollTop - body.clientHeight < 40;
    node.replaceChildren(renderMarkdown(message.text));
    if (follow) body.scrollTop = body.scrollHeight;
    layout();
  });
}

function note(text) {
  foot?.querySelector(".note")?.remove();
  foot?.append(el("div", { className: "hint note", role: "alert", textContent: text }));
}

function renderFoot() {
  const thread = openThread();
  if (!thread || !foot) return;
  const busy = running.has(thread.id);
  const hadFocus = root.activeElement?.tagName === "TEXTAREA";
  const take = () => {
    const text = input.value.trim();
    if (text) drafts.delete(thread.id);
    return text;
  };
  const send = () => {
    if (running.has(thread.id)) return;
    const text = take();
    if (text) hasKey ? ask(thread, text) : askInClaude(thread, text);
  };
  const input = el("textarea", {
    rows: 1, value: drafts.get(thread.id) || "",
    placeholder: thread.messages.length ? "Ask a follow-up..." : "Ask about this...",
    "aria-label": "Your question",
    oninput: () => { drafts.set(thread.id, input.value); grow(); },
    onkeydown: (e) => {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
    },
  });
  const grow = () => { input.style.height = "auto"; input.style.height = `${Math.min(input.scrollHeight, 140)}px`; layout(); };
  const openButton = el("button", {
    className: hasKey ? "plain" : "primary", textContent: "Open in Claude",
    title: "Opens a new Claude chat with your question filled in, on your Claude plan. You press send there.",
    onclick: () => { const text = take(); text ? askInClaude(thread, text) : input.focus(); },
  });
  const count = seen.length;
  foot.replaceChildren(
    input,
    el("div", { className: "actions" },
      hasKey
        ? el("span", { className: "hint", textContent: `Knows this chat (${count} message${count === 1 ? "" : "s"})`, title: "Everything loaded on this page so far. If the count looks low, scroll up to load older messages." })
        : el("button", { className: "plain", textContent: "Add a key to answer here", title: "With an Anthropic API key, answers appear in this card. It is billed separately from your Claude plan.", onclick: () => call("openSettings") }),
      el("span", { className: "space" }),
      busy ? null : openButton,
      busy ? el("button", { className: "primary", textContent: "Stop", onclick: () => stops.get(thread.id)?.() })
        : hasKey ? el("button", { className: "primary", textContent: "Ask", onclick: send }) : null,
    ),
  );
  grow();
  if (hadFocus) input.focus({ preventScroll: true });
}

// ---------- positions ----------

function layout() {
  const dark = isDark();
  host.classList.toggle("dark", dark);

  // Markers at the end of each highlight, unless something covers that spot.
  const dots = [];
  for (const thread of threads) {
    const place = placed.get(thread.id);
    if (!place || !thread.messages.length) continue;
    const rects = place.range.getClientRects();
    const box = rects[rects.length - 1];
    if (!box || box.bottom < 0 || box.top > innerHeight) continue;
    const under = document.elementsFromPoint(box.right - 1, box.top + box.height / 2).find((e) => e !== host);
    if (!under || !(place.reply.contains(under) || under.contains(place.reply))) continue;
    const answers = thread.messages.filter((m) => m.role === "user").length;
    const dot = el("button", { className: "marker", textContent: answers, title: "Open side thread", "aria-label": `Open side thread, ${answers} question${answers === 1 ? "" : "s"}`, onclick: () => show(thread.id) });
    dot.style.left = `${box.right - 5}px`;
    dot.style.top = `${box.top - 11}px`;
    dots.push(dot);
  }
  markers.replaceChildren(...dots);

  const place = placed.get(openId);
  if (card.hidden) return;
  const box = place?.range.getBoundingClientRect();
  const column = place?.reply.getBoundingClientRect();
  const room = column ? innerWidth - column.right : 0;
  const width = Math.min(CARD_WIDTH, innerWidth - 2 * GAP);
  card.style.width = `${width}px`;
  const height = card.offsetHeight;
  let left = innerWidth - width - GAP;
  let top = box ? box.top - 8 : GAP * 4;
  if (box && room >= width + GAP) {
    left = Math.min(column.right + GAP, left);
  } else if (box) {
    // No margin: sit under the highlighted line, or above it near the bottom.
    left = Math.min(Math.max(box.left, GAP), left);
    top = box.bottom + 8 + height > innerHeight - GAP && box.top - 8 - height > GAP ? box.top - 8 - height : box.bottom + 8;
  }
  card.style.left = `${left}px`;
  card.style.top = `${Math.max(GAP, Math.min(top, innerHeight - height - GAP))}px`;
}

function isDark() {
  for (const node of [document.body, document.documentElement]) {
    const [r, g, b, a = 1] = (getComputedStyle(node).backgroundColor.match(/[\d.]+/g) || []).map(Number);
    if (r !== undefined && a > 0) return 0.299 * r + 0.587 * g + 0.114 * b < 128;
  }
  return matchMedia("(prefers-color-scheme: dark)").matches;
}

let layoutFrame = 0;
function scheduleLayout() {
  if (layoutFrame) return;
  layoutFrame = requestAnimationFrame(() => {
    layoutFrame = 0;
    if (!askButton.hidden) updateAskButton();
    layout();
  });
}

// ---------- events ----------

document.addEventListener("selectionchange", () => { if (getSelection().isCollapsed) askButton.hidden = true; });
document.addEventListener("mouseup", () => setTimeout(updateAskButton));
document.addEventListener("keyup", (e) => { if (e.shiftKey || e.key === "Shift") updateAskButton(); });
document.addEventListener("scroll", scheduleLayout, { capture: true, passive: true });
addEventListener("resize", scheduleLayout);
document.addEventListener("click", (e) => {
  if (e.composedPath().includes(host) || !getSelection().isCollapsed) return;
  for (const [id, { range }] of placed) {
    for (const r of range.getClientRects()) {
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) return show(id);
    }
  }
});
root.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
// Coming back from the settings tab: pick up a newly added key.
addEventListener("focus", () => call("hasKey").then((v) => { if (v !== hasKey) { hasKey = v; renderFoot(); } }, () => {}));

document.documentElement.append(host);
new MutationObserver(scheduleRefresh).observe(document.body, { childList: true, subtree: true, characterData: true });
globalThis.navigation?.addEventListener("navigatesuccess", scheduleRefresh);
call("hasKey").then((v) => { hasKey = v; }, () => {});
refresh();
