// Opens new chats, and holds each draft until its tab asks for it. Drafts are
// kept in session storage, which pages and (by default) content scripts can't
// read, and which is gone when the browser closes.
import { handleOptions } from './options-handler.ts';
import { DEFAULT_MODEL } from './models.ts';
import { serveAsk } from './ask.ts';
import { readKey } from './settings.ts';
import type { Draft } from './draft.ts';
import { isClaimRequest, isKeyMessage, isOpenRequest, isOptionsRequest, isSettingsRequest, isThreadsRequest, type ThreadsReply, type ThreadsRequest } from './messages.ts';
import { announce, deleteThreads, loadThreads, updateThread } from './store.ts';
import { isChatPath } from './stored.ts';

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

/** Only our own content script, at the top of a claude.ai tab. */
const fromChat = (sender: chrome.runtime.MessageSender): boolean =>
  sender.id === chrome.runtime.id &&
  sender.tab?.id !== undefined &&
  sender.frameId === 0 &&
  sender.url !== undefined &&
  new URL(sender.url).origin === CLAUDE;

/** All a chat learns of the key: whether there is one. */
const hasKey = () => readKey().then((key) => key !== null, () => false);

/**
 * The path the tab is on now. `sender.url` stays what the document loaded as,
 * while claude.ai moves between chats without loading anything.
 */
function pathOf(sender: chrome.runtime.MessageSender): string {
  const url = new URL(sender.tab?.url ?? sender.url!);
  return url.origin === CLAUDE ? url.pathname : '';
}

async function threadsRequest(request: ThreadsRequest, sender: chrome.runtime.MessageSender) {
  if (request.action === 'load') {
    const chat = pathOf(sender);
    return { chat, threads: isChatPath(chat) ? await loadThreads(chat) : [] } satisfies ThreadsReply;
  }
  if (request.action === 'delete') await deleteThreads(request.ids);
  else await updateThread(request.id, { ...(request.unsent !== undefined && { unsent: request.unsent }), ...(request.unread !== undefined && { unread: request.unread }) });
  void announce(sender.tab!.id);
  return { ok: true };
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name === 'sidebranch:ask' && port.sender && fromChat(port.sender)) serveAsk(port, pathOf(port.sender));
  else port.disconnect();
});

// Cards already open learn of a key being added or removed.
chrome.storage.local.onChanged.addListener(async (changes) => {
  if (!('apiKey' in changes)) return;
  const message = { type: 'sidebranch:key', hasKey: await hasKey() };
  for (const tab of await chrome.tabs.query({})) {
    // Tabs without our content script refuse it.
    chrome.tabs.sendMessage(tab.id!, message).catch(() => {});
  }
});

chrome.runtime.onMessage.addListener((message: unknown, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return;
  // The settings page and content scripts are told apart by who sent the
  // message, never by what it says, and neither is heard as the other.
  if (sender.url?.split(/[?#]/)[0] === chrome.runtime.getURL('options.html')) {
    if (!isOptionsRequest(message)) return;
    handleOptions(message).then(reply, () => reply({ threads: 0, ending: null, model: DEFAULT_MODEL, failed: true, said: "Couldn't do that. Try again." }));
    return true;
  }
  if (!fromChat(sender)) return;
  if (isKeyMessage(message)) {
    hasKey().then((has) => reply({ hasKey: has }));
    return true;
  }
  if (isThreadsRequest(message)) {
    threadsRequest(message, sender).then(reply, () => reply({ ok: false }));
    return true;
  }
  if (isSettingsRequest(message)) return void chrome.runtime.openOptionsPage();
  if (isOpenRequest(message)) {
    open(message.draft, sender.tab!).then(
      () => reply({ ok: true }),
      () => reply({ ok: false }),
    );
    return true;
  }
  if (isClaimRequest(message)) {
    claim(sender.tab!.id!).then(
      (draft) => reply({ draft }),
      () => reply({ draft: null }),
    );
    return true;
  }
});

chrome.action.onClicked.addListener(() => void chrome.runtime.openOptionsPage());

chrome.tabs.onRemoved.addListener((tabId) => void chrome.storage.session.remove(keyFor(tabId)));
