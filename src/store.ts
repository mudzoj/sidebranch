// The saved threads. Only the service worker reads or writes them, one change at
// a time, and a change is to one turn or one field, never a whole thread: so two
// tabs can't undo each other. A change to a thread that is gone is dropped, and
// only a question that starts a thread makes one.
import type { Save } from './messages.ts';
import { closed } from './settings.ts';
import { interrupted, parseRecord, parseThread, putTurn, recordsOf, THREAD, TRANSCRIPT, withColours } from './stored.ts';
import type { Thread, Turn } from './thread.ts';

/** The turns whose answers are arriving now, by id. */
export const live = new Set<string>();

/** Threads deleted since the worker started, which a late write mustn't make again. */
const deleted = new Set<string>();

let last: Promise<unknown> = Promise.resolve();
function inTurn<T>(change: () => Promise<T>): Promise<T> {
  const done = last.then(() => closed).then(change);
  last = done.catch(() => {});
  return done;
}

const all = () => chrome.storage.local.get<Record<string, unknown>>(null);
const read = async (key: string) => (await chrome.storage.local.get<Record<string, unknown>>(key))[key];
const threadKeys = (stored: Record<string, unknown>) => Object.keys(stored).filter((key) => key.startsWith(THREAD));

/** The threads of one chat. What can't be read is left where it is. */
export const loadThreads = (chat: string): Promise<Thread[]> =>
  inTurn(async () => {
    const stored = await all();
    const saved = threadKeys(stored).flatMap((key) => {
      const id = key.slice(THREAD.length);
      const thread = parseThread(id, stored[key], stored[TRANSCRIPT + id]);
      return thread?.chat === chat ? [thread] : [];
    });
    const threads = withColours(saved);
    // A colour just given is written down, so that it stays that thread's.
    const given = threads.filter((_, i) => saved[i]!.colour === undefined);
    const records = given.map(({ id, colour }) => [THREAD + id, { ...parseRecord(stored[THREAD + id])!, colour }]);
    // Should that fail, the threads can still be shown.
    if (records.length) await chrome.storage.local.set(Object.fromEntries(records)).catch(() => {});
    return threads.map((thread) => {
      const turns = interrupted(thread.turns, (turn) => live.has(turn));
      return { ...thread, turns: turns.map((turn) => (live.has(turn.id) ? { ...turn, elsewhere: true } : turn)) };
    });
  });

/** Saves one question and its answer so far, starting the thread if `save` says how. */
export const saveTurn = ({ thread: id, replaces, seed }: Save, turn: Turn, transcript: string | null): Promise<void> =>
  inTurn(async () => {
    const key = THREAD + id;
    const found = await read(key);
    if (found === undefined) {
      if (!seed || deleted.has(id)) return;
      const { turns, ...about } = seed;
      const thread = { ...about, id, transcript, turns: putTurn(turns, turn, replaces), unsent: '', unread: false, scroll: 0 };
      return chrome.storage.local.set(recordsOf(thread));
    }
    const record = parseRecord(found);
    if (record) await chrome.storage.local.set({ [key]: { ...record, turns: putTurn(record.turns, turn, replaces) } });
  });

export const updateThread = (id: string, change: { unsent?: string; unread?: boolean }): Promise<void> =>
  inTurn(async () => {
    const record = parseRecord(await read(THREAD + id));
    if (record) await chrome.storage.local.set({ [THREAD + id]: { ...record, ...change } });
  });

export const deleteThreads = (ids: string[]): Promise<void> =>
  inTurn(() => remove(ids));

function remove(ids: string[]) {
  for (const id of ids) deleted.add(id);
  return chrome.storage.local.remove(ids.flatMap((id) => [THREAD + id, TRANSCRIPT + id]));
}

/** How many are saved, including any that can't be read. */
export const countThreads = (): Promise<number> => inTurn(async () => threadKeys(await all()).length);

export const deleteAllThreads = (): Promise<void> =>
  inTurn(async () => remove(threadKeys(await all()).map((key) => key.slice(THREAD.length))));

/** Tells chats that what is saved has changed, all but the tab that changed it. */
export async function announce(except?: number): Promise<void> {
  for (const tab of await chrome.tabs.query({})) {
    // Tabs without our content script refuse it.
    if (tab.id !== except) chrome.tabs.sendMessage(tab.id!, { type: 'sidebranch:changed' }).catch(() => {});
  }
}
