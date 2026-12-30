import { createNotice } from './notice.ts';
import { BUSY, CHAT_PATH, EDITABLE, REPLY, SIDEBAR, USER_MESSAGE } from './page-markers.ts';

/** How long replies get to turn up before we conclude they aren't going to. */
const LOADING_GRACE_MS = 2000;
let pending: ReturnType<typeof setTimeout> | undefined;

/** Chats already told about, so each is told once per page load. */
const told = new Set<string>();
let shown: { element: HTMLElement; chat: string } | null = null;

/** Selected text on the chat itself, not in something being typed, a user message or the sidebar. */
function worthANotice(selection: Selection): boolean {
  if (!selection.toString().trim() || document.activeElement?.matches(EDITABLE)) return false;
  return [selection.anchorNode, selection.focusNode].every((node) => {
    const element = node instanceof Element ? node : node?.parentElement;
    return !element?.closest(`${EDITABLE}, ${USER_MESSAGE}, ${SIDEBAR}`);
  });
}

/**
 * Call when something is selected that isn't a passage. Speaks up if that's
 * because nothing on this chat page looks like a reply.
 */
export function noticeIfUnrecognised(selection: Selection, show: (notice: HTMLElement) => void): void {
  const chat = location.pathname;
  const unrecognised = () =>
    worthANotice(selection) && CHAT_PATH.test(chat) && !told.has(chat) && !document.querySelector(REPLY);
  if (!unrecognised()) return;
  clearTimeout(pending);
  // Everything is checked again after the wait, as any of it may have changed.
  pending = setTimeout(() => {
    if (location.pathname !== chat || !unrecognised()) return;
    if (document.readyState !== 'complete' || document.querySelector(BUSY)) return;
    told.add(chat);
    shown = { element: createNotice("Sidebranch can't recognise replies here. Claude's layout may have changed."), chat };
    show(shown.element);
  }, LOADING_GRACE_MS);
}

/** True while a notice is up. Takes it down if the user has left its chat. */
export function keepNotice(): boolean {
  if (shown && (!shown.element.isConnected || shown.chat !== location.pathname)) {
    shown.element.remove();
    shown = null;
  }
  return shown !== null;
}
