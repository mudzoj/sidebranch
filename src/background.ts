// The service worker: it holds the key and the saved threads, and answers chats.
import { handleOptions } from './options-handler.ts';
import { DEFAULT_MODEL } from './models.ts';
import { serveAsk } from './ask.ts';
import { readKey } from './settings.ts';
import { isKeyMessage, isOptionsRequest, isSettingsRequest, isThreadsRequest, type ThreadsReply, type ThreadsRequest } from './messages.ts';
import { announce, deleteThreads, loadThreads, updateThread } from './store.ts';
import { isChatPath } from './stored.ts';

const CLAUDE = 'https://claude.ai';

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
});

chrome.action.onClicked.addListener(() => void chrome.runtime.openOptionsPage());
