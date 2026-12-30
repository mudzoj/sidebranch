import { anchorOf, findAnchor, type Found } from './anchor.ts';
import { createCard } from './card.ts';
import { createCollector } from './collector.ts';
import { sectionOf } from './convert.ts';
import { sectionText } from './section.ts';
import { chatText } from './chat-text.ts';
import { chooseColour } from './colours.ts';
import { moveAsk, moveCard, moveList, moveSide } from './geometry.ts';
import { createHighlights } from './highlights.ts';
import { isKeyMessage, type KeyMessage, type SettingsRequest, type ThreadsReply, type ThreadsRequest } from './messages.ts';
import { CHAT_PATH } from './page-markers.ts';
import { UPDATED } from './problems.ts';
import { createNotice } from './notice.ts';
import { isIntact, readPassage, type Passage } from './passage.ts';
import { createSideList } from './side-list.ts';
import { styles } from './styles.ts';
import { EXPLAIN, isRunning, type Anchor, type Thread } from './thread.ts';
import { createThreads } from './threads.ts';
import { describeContext, describeThread } from './transcript.ts';
import { keepNotice, noticeIfUnrecognised } from './unrecognised.ts';

const host = document.createElement('sidebranch-root');
const root = host.attachShadow({ mode: 'open' });
const style = document.createElement('style');
style.textContent = styles;
root.append(style);
const ask = document.createElement('button');
ask.type = 'button';
ask.className = 'ask';
ask.textContent = 'Ask';

let dragging = false;
let offered: Passage | null = null;
/** How long Ask waits for Claude's toolbar, so that it doesn't appear and then jump. */
const TOOLBAR_WAIT_MS = 400;
let offeredAt = 0;
/** Where the offered passage is, noted while the selection is there to be read. */
let offeredAnchor: Anchor | null = null;
let frame = 0;
type Card = ReturnType<typeof createCard> & {
  /** The chat it was opened in. */
  chat: string;
  /** The passage as the user saw it. */
  text: string;
  /** Where the passage is on the page, or null if it can't be found. */
  passage: Passage | null;
  /** Noted when the card opened, as the page may redraw before anything is asked. */
  anchor: Anchor | null;
  returnTo: HTMLElement | null;
  /** Its thread, once something has been asked. */
  thread: Thread | null;
};
let card: Card | null = null;
const collector = createCollector(() => {
  // claude.ai changes chats without loading anything; this is how it shows.
  if (location.pathname !== loadedFor) void load();
  repaint();
  describe();
});
const threads = createThreads(changed);
const highlights = createHighlights();
/** The chat's threads, as they come on the page. */
const threadsHere = () =>
  threads
    .of(location.pathname)
    .sort((a, b) => (a.anchor.position ?? Infinity) - (b.anchor.position ?? Infinity) || a.anchor.start - b.anchor.start);

const side = createSideList({
  threads: threadsHere,
  open(thread) {
    repaint();
    // Asked for, so the chat may be scrolled to it.
    highlights.where(thread)?.range.startContainer.parentElement!.scrollIntoView({ block: 'center' });
    openThread(thread, side.button);
  },
  remove(thread) {
    threads.remove(thread);
    if (card?.thread === thread) putAway();
    repaint();
  },
  restore(thread) {
    threads.restore(thread);
    repaint();
  },
  discard(thread) {
    threads.stop(thread);
    void destroy(thread);
  },
});
side.button.addEventListener('click', () => {
  if (side.open) return side.close(false);
  mount(side.panel);
  side.show();
  moveList(side.panel, side.button);
});

/** How often the button looks for a better place, as the page's controls come and go. */
const PLACE_EVERY_MS = 250;
let placedAt = 0;

/** Shows the button while this chat has threads. */
function showSide() {
  if (!threadsHere().length && !side.open) return side.button.remove();
  side.count();
  if (side.button.isConnected && performance.now() - placedAt < PLACE_EVERY_MS) return;
  placedAt = performance.now();
  // Before the card, which belongs on top. Moving the card itself would drop its focus.
  if (!side.button.isConnected) {
    if (card?.element.isConnected) root.insertBefore(side.button, card.element);
    else mount(side.button);
  }
  side.button.style.visibility = moveSide(side.button, card?.element ?? null) ? '' : 'hidden';
}

/** The chat whose threads are highlighted. */
let painted = location.pathname;
/** The thread whose highlight is under the pointer. */
let pointed: Thread | null = null;
function point(thread: Thread | null) {
  pointed = thread;
  host.toggleAttribute('data-over', thread !== null);
}

/** Draws the highlights of the last chat painted, the open card's strongest. */
const mark = () => highlights.paint(threads.of(painted), card?.thread ?? null);

/** Highlights the threads of the chat on screen, and no other's. */
function repaint() {
  painted = location.pathname;
  mark();
  // The highlight under the pointer may be gone, with the pointer staying where it is.
  if (pointed && !highlights.where(pointed)) point(null);
  showSide();
  if (card?.thread) {
    const found = highlights.where(card.thread);
    card.lost(!found);
    // The page may have redrawn the passage since the card was opened.
    if (found && !(card.passage && isIntact(card.passage))) card.passage = passageAt(found, card.thread);
  }
}

const passageAt = ({ reply, range }: Found, thread: Thread): Passage => ({
  reply,
  range: range.cloneRange(),
  selected: range.toString(),
  text: thread.passage,
  chat: thread.chat,
});

function describe() {
  if (!card) return;
  // A thread goes on sending the chat it started with.
  if (card.thread) return card.describe(card.thread.context);
  const transcript = collector.transcript();
  card.describe(transcript ? describeContext(transcript, placeOf(card)) : '');
}

/** Where the card's passage is on the page now, or null if it can't be found. */
const onPage = ({ anchor, passage }: Card) =>
  (anchor && findAnchor(anchor)) ?? (passage && isIntact(passage) ? passage : null);

/** The place in the chat of the message holding the card's passage. */
function placeOf(of: Card): number | null {
  const found = onPage(of);
  return (found && collector.place(found.reply)) ?? of.anchor?.position ?? null;
}

/** A thread's turns have changed. */
function changed(thread: Thread) {
  if (card?.thread === thread) return card.show(thread);
  if (thread.unread || isRunning(thread.turns.at(-1)) || thread.turns.at(-1)!.state === 'stopped') return;
  markUnread(thread, true);
  repaint();
}

function markUnread(thread: Thread, unread: boolean) {
  thread.unread = unread;
  threads.edited(thread);
  void saveChange(thread, { unread });
}

/** Saves one thing about a thread, and says in its card if that can't be done. */
async function saveChange(thread: Thread, change: { unsent?: string; unread?: boolean }) {
  const reply: { ok?: boolean } | null | undefined = await tell({ action: 'update', id: thread.id, ...change });
  if (reply?.ok !== false) return;
  thread.unsaved = true;
  if (card?.thread === thread) card.show(thread);
}

/** Asks the worker about the saved threads. Null once the extension is reloaded or updated. */
async function tell(request: ThreadsRequest extends infer R ? (R extends unknown ? Omit<R, 'type'> : never) : never) {
  try {
    return await chrome.runtime.sendMessage({ type: 'sidebranch:threads', ...request });
  } catch {
    return null;
  }
}

/** Says that a thread is still saved. One notice does, however many are. */
let undeleted: HTMLElement | null = null;

/** Deletes a thread from storage, or puts it back and says why. */
async function destroy(thread: Thread) {
  const reply: { ok?: boolean } | null | undefined = await tell({ action: 'delete', ids: [thread.id] });
  if (reply?.ok) return;
  threads.restore(thread);
  repaint();
  undeleted?.remove();
  undeleted = createNotice(reply === null ? UPDATED : "Couldn't delete that side thread. Try again.");
  showNotice(undeleted);
}

/** The chat whose saved threads have been asked for. */
let loadedFor = '';

/** Brings in what is saved for the chat on screen. */
async function load() {
  loadedFor = location.pathname;
  if (!CHAT_PATH.test(loadedFor)) return;
  const before = threads.snapshot();
  const reply: (ThreadsReply & { ok?: boolean }) | null | undefined = await tell({ action: 'load' });
  if (!reply?.threads) return;
  // The reply says which chat it is of, and only that chat's threads are touched.
  const gone = threads.adopt(reply.chat, reply.threads, before, card?.thread ?? null);
  // An open list would still be offering them.
  if (gone.length) side.close(false);
  if (card?.thread && gone.includes(card.thread)) putAway();
  else if (card?.thread) {
    // Seen as it arrives, whichever tab it arrived in.
    if (card.thread.unread) markUnread(card.thread, false);
    card.show(card.thread);
  }
  repaint();
  follow();
}

/** Typed text is saved after a pause, not at every key. */
const UNSENT_AFTER_MS = 400;
let unsaved: Thread | null = null;
let unsentTimer: ReturnType<typeof setTimeout> | undefined;

function saveUnsent() {
  clearTimeout(unsentTimer);
  const thread = unsaved;
  unsaved = null;
  if (thread) void saveChange(thread, { unsent: thread.unsent });
}

/** Keeps what is in the box with its thread. */
function noteUnsent(thread: Thread, text: string) {
  if (thread.unsent === text) return;
  if (unsaved && unsaved !== thread) saveUnsent();
  thread.unsent = text;
  threads.edited(thread);
  unsaved = thread;
  clearTimeout(unsentTimer);
  unsentTimer = setTimeout(saveUnsent, UNSENT_AFTER_MS);
}

addEventListener('pagehide', () => {
  if (card?.thread) noteUnsent(card.thread, card.question.value);
  saveUnsent();
});

// claude.ai moves between chats without reloading, through history calls that an
// isolated content script can't observe, so compare addresses here instead.
function dropOtherChats() {
  if (offered && offered.chat !== location.pathname) {
    offered = null;
    ask.remove();
  }
  if (card && card.chat !== location.pathname) closeCard();
  threads.leave(location.pathname);
  // As with threads, a page with no address of its own is something else next time.
  for (const key of drafts.keys()) {
    const [chat] = JSON.parse(key) as [string];
    if (chat !== location.pathname && !CHAT_PATH.test(chat)) drafts.delete(key);
  }
  if (painted !== location.pathname) {
    side.close(false);
    repaint();
  }
  if (loadedFor !== location.pathname) void load();
}

// The chat scrolls inside its own element, the window resizes, Claude's toolbar
// arrives late and replies grow as they stream. Checking once a frame, only
// while something of ours is showing, covers all of them.
function follow() {
  cancelAnimationFrame(frame);
  dropOtherChats();
  const noticeUp = keepNotice();
  // Before the loop may stop: it has a button to take away too.
  showSide();
  if (!offered && !card && !noticeUp && !threads.any() && !side.open) return;
  if (offered) ask.style.visibility = moveAsk(ask, offered, performance.now() - offeredAt < TOOLBAR_WAIT_MS) ? '' : 'hidden';
  // An open card stays put while its passage is out of view, so it can still be read.
  if (card) moveCard(card.element, card.passage);
  frame = requestAnimationFrame(follow);
}

/** What was typed in cards with nothing asked yet, by chat and passage. Never saved. */
const drafts = new Map<string, string>();
const MOST_DRAFTS = 20;
const draftKey = ({ chat, anchor }: Card) => JSON.stringify([chat, anchor?.position, anchor?.start, anchor?.text]);

/** Keeps what is in a card that has no thread, making room by forgetting the oldest. */
function keepDraft(from: Card) {
  if (!from.question.value.trim()) return;
  drafts.set(draftKey(from), from.question.value);
  if (drafts.size > MOST_DRAFTS) drafts.delete(drafts.keys().next().value!);
}

/** Takes back what was typed about this passage, for a card that now holds it. */
function takeDraft(into: Card): string {
  const key = draftKey(into);
  const text = drafts.get(key) ?? '';
  drafts.delete(key);
  return text;
}

/** Takes the card off the page. Its thread, and any answer on its way, carry on. */
function putAway() {
  if (!card) return;
  if (card.thread) {
    noteUnsent(card.thread, card.question.value);
    saveUnsent();
    card.thread.scroll = card.view.log.scrollTop;
  } else keepDraft(card);
  card.element.remove();
  card = null;
  // Its highlight is one among the others again.
  mark();
}

function closeCard() {
  if (!card) return;
  const { returnTo } = card;
  const hadFocus = root.activeElement !== null;
  putAway();
  if (hadFocus && returnTo?.isConnected) returnTo.focus({ preventScroll: true });
}

/** Whether a key is saved, or null until the worker has said. */
let hasKey: boolean | null = null;
let checking: Promise<void> = Promise.resolve();

function setKey(has: boolean) {
  hasKey = has;
  card?.keyed(has);
  describe();
  explain();
}

async function checkKey() {
  try {
    const request: KeyMessage = { type: 'sidebranch:key' };
    const reply: { hasKey?: boolean } | undefined = await chrome.runtime.sendMessage(request);
    setKey(reply?.hasKey === true);
  } catch {
    // Reloaded or updated, leaving this script behind.
    card?.fail(UPDATED);
  }
}

/** A thread about the card's passage, with the chat as it is now. */
function startThread(asked: Card): Thread {
  collector.refresh();
  const transcript = collector.transcript();
  const found = onPage(asked);
  const place = placeOf(asked);
  const chat = chatText(transcript, place);
  // Frozen with the chat, so that follow-ups send the very same text.
  const around = chat !== null && found ? sectionText(sectionOf(found.reply, found.range)) : '';
  const thread: Thread = {
    id: crypto.randomUUID(),
    chat: asked.chat,
    passage: asked.text,
    anchor: asked.anchor!,
    transcript: around ? `${chat}\n\n${around}` : chat,
    context: describeThread(transcript, place),
    colour: chooseColour(threads.of(asked.chat).map((thread) => thread.colour)),
    turns: [],
    unsent: '',
    unread: false,
    scroll: 0,
  };
  threads.add(thread);
  return thread;
}

/**
 * Asks for an explanation of the passage of a card with nothing asked or typed,
 * once it is known that there is a key. The thread it starts stops a second one.
 */
function explain() {
  const opened = card;
  if (!opened || opened.thread || hasKey !== true || opened.question.value.trim()) return;
  // Reloaded or updated: the key check says so in the card.
  if (!chrome.runtime?.id) return;
  dropOtherChats();
  if (card !== opened) return;
  opened.thread = startThread(opened);
  threads.ask(opened.thread, EXPLAIN, true);
  repaint();
  describe();
}

/** Enter or Ask: answers in the card. */
async function submit() {
  const asked = card;
  if (!asked || !asked.question.value.trim()) return;
  await checking;
  // The page may have moved to another chat since the last frame.
  dropOtherChats();
  if (card !== asked) return;
  // A first question stays in the box: there is no thread yet for it to go into.
  if (!asked.thread && !chrome.runtime?.id) return asked.fail(UPDATED);
  if (hasKey === false) return;
  const question = asked.question.value;
  if (!question.trim()) return;
  asked.fail('');
  asked.thread ??= startThread(asked);
  // Refused while an answer is on its way, leaving the question in the box.
  if (!threads.ask(asked.thread, question)) return;
  asked.question.value = '';
  noteUnsent(asked.thread, '');
  repaint();
  describe();
}

function openSettings() {
  // Gone once the extension is reloaded or updated.
  if (!chrome.runtime?.id) return card?.fail(UPDATED);
  const request: SettingsRequest = { type: 'sidebranch:settings' };
  chrome.runtime.sendMessage(request).catch(() => card?.fail(UPDATED));
}

/** The thread about exactly the passage at `anchor`, if there is one. */
function threadAt(chat: string, anchor: Anchor): Thread | null {
  const here = threads.of(chat);
  highlights.paint(here, card?.thread ?? null);
  const selected = findAnchor(anchor);
  if (!selected) return null;
  return (
    here.find((thread) => {
      const found = highlights.where(thread);
      return found?.reply === selected.reply && found.start === selected.start && thread.anchor.text === anchor.text;
    }) ?? null
  );
}

/** Opens a card on a passage just selected, or on a thread kept from before. */
function openCard(
  passage: Passage | null,
  thread: Thread | null = passage && threadAt(passage.chat, offeredAnchor!),
  from = document.activeElement as HTMLElement | null,
) {
  side.close(false);
  // A second card replaces the first, and still hands focus back to the page.
  const returnTo = card ? card.returnTo : from;
  putAway();
  const text = thread?.passage ?? passage!.text;
  const chat = thread?.chat ?? passage!.chat;
  const anchor = thread?.anchor ?? offeredAnchor;
  const opened: Card = { chat, text, passage, anchor, returnTo, thread, ...createCard(text) };
  card = opened;
  opened.view.stop.addEventListener('click', () => threads.stop(opened.thread!));
  opened.view.retry.addEventListener('click', () => threads.retry(opened.thread!));
  opened.view.settings.addEventListener('click', openSettings);
  opened.addKey.addEventListener('click', openSettings);
  opened.keyed(hasKey);
  checking = checkKey();
  opened.ask.addEventListener('click', submit);
  opened.question.addEventListener('input', () => {
    if (opened.thread) noteUnsent(opened.thread, opened.question.value);
  });
  opened.close.addEventListener('click', closeCard);
  offered = null;
  ask.remove();
  // Also sends Claude's selection toolbar away.
  getSelection()?.removeAllRanges();
  mount(opened.element);
  const unread = thread?.unread;
  if (thread) {
    if (unread) markUnread(thread, false);
    opened.question.value = thread.unsent;
    opened.show(thread);
  } else opened.question.value = takeDraft(opened);
  collector.refresh();
  repaint();
  describe();
  follow();
  // Now that the card has its size.
  if (thread) opened.view.log.scrollTop = unread ? opened.view.log.scrollHeight : thread.scroll;
  opened.focus();
  explain();
}

/** Reopens a thread from its highlight or the list. */
function openThread(thread: Thread, from?: HTMLElement) {
  if (card?.thread === thread) return card.focus();
  const found = highlights.where(thread);
  openCard(found && passageAt(found, thread), thread, from);
}

/** What has its own use for a click. */
const CLICKABLE = 'a, button, input, textarea, select, label, summary, [role="button"], [contenteditable]:not([contenteditable="false"])';

/** The thread whose highlight a press at this point would open. */
function threadUnder({ clientX, clientY, target }: MouseEvent): Thread | null {
  if (!(target instanceof Element) || target === host || target.closest(CLICKABLE)) return null;
  return highlights.at(clientX, clientY, target);
}

/** Where the button went down, to tell a click from a drag. */
let pressed = { x: 0, y: 0 };

addEventListener(
  'click',
  (event) => {
    // The second click of a double click is selecting, and a script's is nobody's.
    if (!event.isTrusted || event.button !== 0 || event.detail > 1 || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > 4) return;
    if (!getSelection()?.isCollapsed) return;
    dropOtherChats();
    const thread = threadUnder(event);
    if (thread) openThread(thread);
  },
  true,
);

// A highlight can't set the pointer itself; page.css does when our element says so.
addEventListener(
  'mousemove',
  (event) => {
    if (!threads.any()) return;
    point(event.buttons === 0 && painted === location.pathname ? threadUnder(event) : null);
  },
  true,
);

// Keys pressed in our UI are ours, not the page's shortcuts. This listens on
// window in the capture phase from document_start, so it runs before the page's.
const swallowed = new Set<string>();
for (const type of ['keydown', 'keypress', 'keyup'] as const) {
  addEventListener(
    type,
    (event) => {
      const ours = event.composedPath().includes(host);
      // The release of a key that closed the card lands outside it.
      const releaseOfOurs = type === 'keyup' && swallowed.delete(event.code);
      if (ours && type === 'keydown') swallowed.add(event.code);
      if (ours || releaseOfOurs) event.stopImmediatePropagation();
      // Enter sends, and Shift+Enter starts a new line.
      const typing = card && event.composedPath()[0] === card.question;
      if (type === 'keydown' && typing && event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
        event.preventDefault();
        void submit();
      }
      // Esc while composing with an input method belongs to the composition.
      if (type === 'keydown' && event.key === 'Escape' && !event.isComposing) {
        if (side.open) side.close(true);
        else closeCard();
      }
    },
    true,
  );
}

// Pressing the button must not clear the selection it is about.
ask.addEventListener('mousedown', (event) => event.preventDefault());
ask.addEventListener('click', () => {
  if (offered) openCard(offered);
});

function update() {
  const selection = getSelection();
  const passage = !dragging && selection ? readPassage(selection) : null;
  // A redraw also empties the selection, but that isn't the user clearing it.
  if (!passage && !dragging && offered && selection?.isCollapsed && !isIntact(offered)) return;
  offered = passage;
  if (offered) {
    offeredAnchor = anchorOf(offered);
    offeredAt = performance.now();
    mount(ask);
    follow();
  } else {
    ask.remove();
    if (!dragging && selection) noticeIfUnrecognised(selection, showNotice);
  }
}

function mount(element: HTMLElement) {
  if (!host.isConnected) document.body.append(host);
  root.append(element);
}

function showNotice(notice: HTMLElement) {
  mount(notice);
  follow();
}

// Nor is what is typed or pasted into our UI any business of the page's.
for (const type of ['beforeinput', 'input', 'paste', 'copy', 'cut']) {
  host.addEventListener(type, (event) => event.stopPropagation());
}

document.addEventListener('selectionchange', update);
addEventListener(
  'pointerdown',
  (event) => {
    if (event.button !== 0 || event.composedPath().includes(host)) return;
    // A press elsewhere puts the list away.
    side.close(false);
    pressed = { x: event.clientX, y: event.clientY };
    dragging = true;
    // Pressing elsewhere dismisses a button that outlived a redraw.
    if (offered && !isIntact(offered)) {
      offered = null;
      ask.remove();
    }
  },
  true,
);
function endDrag() {
  // Only drags that began on the page, wherever they are released.
  if (!dragging) return;
  dragging = false;
  // The selection is only final once the browser has handled the release.
  setTimeout(update);
}
addEventListener('pointerup', endDrag, true);
addEventListener('pointercancel', endDrag, true);
// The release never arrives if the window loses focus mid-drag.
addEventListener('blur', endDrag);

chrome.runtime.onMessage.addListener((message: unknown, sender) => {
  if (sender.id !== chrome.runtime.id) return;
  if (isKeyMessage(message)) setKey(message.hasKey === true);
  // Another tab, or the settings page, has changed what is saved.
  if ((message as { type?: unknown })?.type === 'sidebranch:changed') void load();
});

// Known before the first card opens, so that its layout doesn't shift.
checking = checkKey();
void load();
// A move to another chat that changes nothing we watch is still noticed.
setInterval(() => {
  if (location.pathname !== loadedFor) void load();
}, 500);
