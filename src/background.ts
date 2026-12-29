// Opens new chats, and holds each draft until its tab asks for it. Drafts are
// kept in session storage, which pages and (by default) content scripts can't
// read, and which is gone when the browser closes.
import type { Draft } from './draft.ts';
import { isClaimRequest, isOpenRequest } from './messages.ts';

const CLAUDE = 'https://claude.ai';
const NEW_CHAT = `${CLAUDE}/new`;
/** A draft not collected by then never will be. */
const KEPT_MS = 5 * 60_000;

interface Held {
  draft: Draft;
  expires: number;
}

const keyFor = (tabId: number) => `draft:${tabId}`;

async function dropExpired() {
  const all = await chrome.storage.session.get<Record<string, Held>>(null);
  const old = Object.keys(all).filter((key) => all[key]!.expires < Date.now());
  await chrome.storage.session.remove(old);
}

async function open(draft: Draft, from: chrome.tabs.Tab): Promise<void> {
  await dropExpired();
  // The tab starts blank and behind, so the draft is stored before anything in
  // it can ask, and a failure to store leaves no trace.
  const tab = await chrome.tabs.create({
    url: 'about:blank',
    active: false,
    openerTabId: from.id,
    windowId: from.windowId,
    index: from.index + 1,
  });
  const key = keyFor(tab.id!);
  try {
    await chrome.storage.session.set({ [key]: { draft, expires: Date.now() + KEPT_MS } satisfies Held });
    await chrome.tabs.update(tab.id!, { url: NEW_CHAT, active: true });
  } catch (error) {
    await chrome.storage.session.remove(key);
    await chrome.tabs.remove(tab.id!);
    throw error;
  }
}

/** The draft for a tab, once. */
async function claim(tabId: number): Promise<Draft | null> {
  const key = keyFor(tabId);
  const held = (await chrome.storage.session.get<Record<string, Held>>(key))[key];
  if (!held) return null;
  await chrome.storage.session.remove(key);
  return held.expires < Date.now() ? null : held.draft;
}

chrome.runtime.onMessage.addListener((message: unknown, sender, reply) => {
  // Only our own content script, at the top of a claude.ai tab.
  if (sender.id !== chrome.runtime.id || sender.tab?.id === undefined || sender.frameId !== 0) return;
  if (!sender.url || new URL(sender.url).origin !== CLAUDE) return;
  if (isOpenRequest(message)) {
    open(message.draft, sender.tab).then(
      () => reply({ ok: true }),
      () => reply({ ok: false }),
    );
    return true;
  }
  if (isClaimRequest(message)) {
    claim(sender.tab.id).then(
      (draft) => reply({ draft }),
      () => reply({ draft: null }),
    );
    return true;
  }
});

chrome.tabs.onRemoved.addListener((tabId) => void chrome.storage.session.remove(keyFor(tabId)));
