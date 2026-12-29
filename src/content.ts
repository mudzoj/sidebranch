import { createCard } from './card.ts';
import { createCollector } from './collector.ts';
import { buildDraft } from './draft.ts';
import { moveAsk, moveCard } from './geometry.ts';
import { openNewChat, receiveDraft } from './handover.ts';
import { createDraftNotice } from './notice.ts';
import { isIntact, readPassage, type Passage } from './passage.ts';
import { styles } from './styles.ts';
import { describeContext } from './transcript.ts';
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
let frame = 0;
type Card = ReturnType<typeof createCard> & { passage: Passage; returnTo: HTMLElement | null };
let card: Card | null = null;
const collector = createCollector(describe);

function describe() {
  if (!card) return;
  const transcript = collector.transcript();
  card.describe(transcript ? describeContext(transcript) : '');
}

// claude.ai moves between chats without reloading, through history calls that an
// isolated content script can't observe, so compare addresses here instead.
function dropOtherChats() {
  if (offered && offered.chat !== location.pathname) {
    offered = null;
    ask.remove();
  }
  if (card && card.passage.chat !== location.pathname) closeCard();
}

// The chat scrolls inside its own element, the window resizes, Claude's toolbar
// arrives late and replies grow as they stream. Checking once a frame, only
// while something of ours is showing, covers all of them.
function follow() {
  cancelAnimationFrame(frame);
  dropOtherChats();
  const noticeUp = keepNotice();
  if (!offered && !card && !noticeUp) return;
  if (offered) ask.style.visibility = moveAsk(ask, offered, performance.now() - offeredAt < TOOLBAR_WAIT_MS) ? '' : 'hidden';
  // An open card stays put while its passage is out of view, so it can still be read.
  if (card) moveCard(card.element, card.passage);
  frame = requestAnimationFrame(follow);
}

function closeCard() {
  if (!card) return;
  const { element, returnTo } = card;
  const hadFocus = root.activeElement !== null;
  element.remove();
  card = null;
  if (hadFocus && returnTo?.isConnected) returnTo.focus({ preventScroll: true });
}

let sending = false;

/** Takes the question, passage and chat to a new chat, for the user to send. */
async function send() {
  const asked = card;
  if (!asked || sending || !asked.question.value.trim()) return;
  sending = true;
  asked.fail('');
  collector.refresh();
  const draft = buildDraft(asked.question.value, asked.passage.text, collector.transcript());
  const problem = await openNewChat(draft);
  sending = false;
  if (card !== asked) return;
  if (problem) asked.fail(problem);
  else closeCard();
}

function openCard(passage: Passage) {
  // A second card replaces the first, and still hands focus back to the page.
  const returnTo = card ? card.returnTo : (document.activeElement as HTMLElement | null);
  card?.element.remove();
  card = { passage, returnTo, ...createCard(passage) };
  card.close.addEventListener('click', closeCard);
  card.send.addEventListener('click', send);
  offered = null;
  ask.remove();
  // Also sends Claude's selection toolbar away.
  getSelection()?.removeAllRanges();
  mount(card.element);
  collector.refresh();
  describe();
  follow();
  card.question.focus({ preventScroll: true });
}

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
        void send();
      }
      // Esc while composing with an input method belongs to the composition.
      if (type === 'keydown' && event.key === 'Escape' && !event.isComposing) closeCard();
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

void receiveDraft((problem, draft) => showNotice(createDraftNotice(problem, draft)));
