// Reads the open chat as it is shown, and remembers what it has seen.
import { messageText } from './convert.ts';
import { ARTICLE, CHAT_PATH, DECORATION, FILE, IMAGE, MESSAGE, MESSAGE_COUNT, MESSAGE_POSITION, REPLY, ROW, ROW_INDEX, STREAMING, TRANSCRIPT } from './page-markers.ts';
import { createMemory, type Message, type Transcript } from './transcript.ts';

function leftOut(element: Element): Message['omitted'] {
  const omitted: Message['omitted'] = [];
  if ([...element.querySelectorAll(IMAGE)].some((image) => !image.closest(DECORATION))) omitted.push('image');
  if (element.querySelector(FILE)) omitted.push('file');
  return omitted;
}

/** What holds each message and everything sent with it, in page order. */
function holders(): Element[] {
  const found = new Set<Element>();
  for (const element of document.querySelectorAll(`${ARTICLE}, ${ROW}, ${MESSAGE}`)) {
    const article = element.closest(ARTICLE);
    // A row or message around or inside an article is that article's business.
    if (!article && element.querySelector(ARTICLE)) continue;
    found.add(article ?? element.closest(ROW) ?? element);
  }
  return [...found];
}

/** A whole number of at least `least`, or null for anything else a marker might say. */
function whole(value: string | null | undefined, least: number): number | null {
  if (!value || !/^\d+$/.test(value)) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= least ? number : null;
}

function position(holder: Element): number | null {
  const marked = whole(holder.getAttribute(MESSAGE_POSITION), 1);
  if (marked !== null) return marked;
  const index = whole(holder.closest(ROW)?.getAttribute(ROW_INDEX), 0);
  return index === null ? null : index + 1;
}

/** Whether there is anything in a holder to read. Rows also hold spacers and the like. */
const hasMessage = (holder: Element) =>
  holder.matches(MESSAGE) || holder.querySelector(MESSAGE) !== null || leftOut(holder).length > 0;

const isStreaming = (holder: Element) =>
  holder.matches(`[${STREAMING}="true"]`) || holder.querySelector(`[${STREAMING}="true"]`) !== null;

function readMessage(holder: Element): Omit<Message, 'position'> | null {
  const elements = holder.matches(MESSAGE) ? [holder] : [...holder.querySelectorAll(MESSAGE)];
  const omitted = leftOut(holder);
  // Nothing to read yet, or not a message at all.
  if (!elements.length && !omitted.length) return null;
  return {
    // A message without a bubble is a file or picture the user sent by itself.
    role: elements.some((element) => element.matches(REPLY)) ? 'assistant' : 'user',
    text: elements.map(messageText).filter(Boolean).join('\n\n'),
    streaming: isStreaming(holder),
    omitted,
  };
}

/** The holder that `element` is part of, if it is part of one. */
function holderOf(element: Element): Element | null {
  const article = element.closest(ARTICLE);
  if (article) return article;
  const row = element.closest(ROW);
  return row ? (row.querySelector(ARTICLE) ?? row) : element.closest(MESSAGE);
}

/** The place in the chat of the message `element` is in, counted from 1, or null if the page doesn't say. */
export function messagePosition(element: Element): number | null {
  const holder = holderOf(element);
  return holder && position(holder);
}

/** What a holder showed, enough to tell later whether it still shows the same. */
interface Mark {
  /** Enough of its text to tell it from another chat's. */
  opening: string;
  pictures: string;
  streaming: boolean;
}

const markOf = (holder: Element): Mark => ({
  opening: (holder.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 32),
  pictures: [...holder.querySelectorAll(IMAGE)].map((picture) => picture.getAttribute('src')).join(' '),
  streaming: isStreaming(holder),
});

function stillShows(holder: Element, before: Mark): boolean {
  const now = markOf(holder);
  if (now.pictures !== before.pictures) return false;
  // A reply that was still arriving may have grown since.
  if (before.streaming && before.opening) return now.opening.startsWith(before.opening);
  return now.opening === before.opening;
}

const COUNTED = `[${MESSAGE_COUNT}]`;

/** How often, at most, changes are read. A streaming reply changes constantly. */
const READ_EVERY_MS = 200;

/**
 * Reads messages as they appear and change, so that they are still known if the
 * page unloads them. Calls `onChange` after reading.
 */
export function createCollector(onChange: () => void = () => {}) {
  const memory = createMemory();
  /** The chat each holder was last seen in, and what it showed then. */
  const owners = new WeakMap<Element, Mark & { chat: string }>();
  /** Holders that have changed since they were last read. */
  const dirty = new Set<Element>();
  let chat = location.pathname;
  /** Whether anything has been read in this chat. */
  let hasRead = false;
  /** True while the page gives no message a position. */
  let unmarked = false;
  /** True while some message on the page can't be placed among the others. */
  let incomplete = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  // claude.ai changes chats without reloading, and a content script can't see
  // the history calls that do it, so the address is compared before anything else.
  function checkChat() {
    if (location.pathname === chat) return;
    if (CHAT_PATH.test(chat)) disown(chat);
    chat = location.pathname;
    memory.clear();
    hasRead = false;
    unmarked = false;
    incomplete = false;
    // Anything waiting to be read belongs to the chat just left.
    dirty.clear();
  }

  /**
   * True while a holder still shows what it showed in another chat, because the
   * address changes before the page does. The page may reuse it for this one.
   */
  function leftOver(holder: Element): boolean {
    const owner = owners.get(holder);
    return owner !== undefined && owner.chat !== chat && stillShows(holder, owner);
  }

  /**
   * Marks everything on the page as the old chat's, including what was never
   * read. Not if the page has already moved on: then none of what was read in the
   * old chat is still showing.
   */
  function disown(old: string) {
    const present = holders();
    const read = present.filter((holder) => owners.get(holder)?.chat === old);
    const swapped = hasRead && !read.some((holder) => stillShows(holder, owners.get(holder)!));
    if (swapped) return;
    // What was already left over from a chat before this one stays that chat's.
    for (const holder of present) {
      if (!leftOver(holder)) owners.set(holder, { chat: old, ...markOf(holder) });
    }
  }

  function schedule() {
    timer ??= setTimeout(flush, READ_EVERY_MS);
  }

  /** Reads what has changed. */
  function flush() {
    note(observer.takeRecords());
    checkChat();
    clearTimeout(timer);
    timer = undefined;
    if (!CHAT_PATH.test(chat)) return dirty.clear();

    // The chat just left may still be on the page, and its count isn't ours.
    const counts = holders()
      .filter((holder) => !leftOver(holder))
      .map((holder) => (holder.matches(COUNTED) ? holder : holder.querySelector(COUNTED)))
      .filter((element) => element !== null)
      .map((element) => whole(element.getAttribute(MESSAGE_COUNT), 1))
      .filter((count) => count !== null);
    let count = counts.length ? Math.max(...counts) : null;

    const present = holders().filter((holder) => !leftOver(holder) && hasMessage(holder));
    const unplaced = present.filter((holder) => position(holder) === null).length;
    // With nothing to tell any message apart by, only what is on the page can be
    // trusted, so all of it is read again each time.
    const wasUnmarked = unmarked;
    unmarked = present.length ? unplaced === present.length : unmarked;
    if (unmarked || wasUnmarked) {
      memory.clear();
      for (const holder of present) dirty.add(holder);
    }
    if (unmarked) count = null;
    // One message without a place is left out, so nothing can be called complete.
    incomplete = !unmarked && unplaced > 0;

    // What changed may since have become part of something else, such as a row's article.
    const changed = new Set([...dirty].filter((element) => element.isConnected).map(holderOf));
    const messages: Message[] = [];
    for (const holder of changed) {
      if (!holder || leftOver(holder)) continue;
      owners.set(holder, { chat, ...markOf(holder) });
      const message = readMessage(holder);
      hasRead ||= message !== null;
      const at = unmarked ? messages.length + 1 : position(holder);
      if (message && at !== null) messages.push({ position: at, ...message });
    }
    dirty.clear();
    memory.add(messages, count);
    onChange();
  }

  /** Marks what the page's changes touched. Cheap, as it runs on every change. */
  function note(records: MutationRecord[]) {
    checkChat();
    for (const { target, addedNodes, removedNodes } of records) {
      const element = target instanceof Element ? target : target.parentElement;
      const holder = element && holderOf(element);
      if (holder) {
        dirty.add(holder);
        continue;
      }
      for (const node of addedNodes) {
        if (!(node instanceof Element)) continue;
        const found = node.querySelectorAll(`${ARTICLE}, ${ROW}, ${MESSAGE}`);
        for (const inside of [node, ...found]) {
          const added = holderOf(inside);
          if (added) dirty.add(added);
        }
      }
      // A message that has gone may mean the chat is now shorter.
      if (removedNodes.length && (unmarked || element?.closest(TRANSCRIPT))) schedule();
    }
    if (dirty.size) schedule();
  }

  const observer = new MutationObserver((records) => note(records));
  observer.observe(document, {
    subtree: true,
    childList: true,
    characterData: true,
    attributeFilter: [MESSAGE_COUNT, MESSAGE_POSITION, ROW_INDEX, STREAMING],
  });
  for (const holder of holders()) dirty.add(holder);
  schedule();

  return {
    /** Looks over everything on the page again, in case a change was missed. */
    refresh(): void {
      checkChat();
      for (const holder of holders()) dirty.add(holder);
      flush();
    },
    /** The place among the messages of the one `element` is in, or null if it can't be told. */
    place(element: Element): number | null {
      if (!unmarked) return messagePosition(element);
      // Unmarked messages are numbered as they stand on the page.
      const present = holders().filter((holder) => !leftOver(holder) && hasMessage(holder));
      const holder = holderOf(element);
      return (holder && present.indexOf(holder) + 1) || null;
    },
    /** Everything seen of the chat on screen, or null if this isn't a chat. */
    transcript(): Transcript | null {
      if (dirty.size || timer !== undefined || location.pathname !== chat) flush();
      if (!CHAT_PATH.test(chat)) return null;
      return incomplete ? { ...memory.transcript(), total: null } : memory.transcript();
    },
  };
}
