// The threads of this page visit and the answers on their way. No DOM here.
import { askForAnswer } from './answer.ts';
import { CHAT_PATH } from './page-markers.ts';
import { isChatPath } from './stored.ts';
import { givesWay, historyOf, isRunning, type Thread, type Turn } from './thread.ts';

/** `onChange` hears of every change to a thread's turns. */
export function createThreads(onChange: (thread: Thread) => void) {
  let threads: Thread[] = [];
  /** How to end the request of each thread that has one. */
  const running = new Map<Thread, () => void>();
  /** Counts what has happened to each thread here, to tell whether what was loaded is out of date. */
  const edits = new Map<Thread, number>();
  const edited = (thread: Thread) => edits.set(thread, (edits.get(thread) ?? 0) + 1);
  /** Deleted here, or about to be: a load must not bring them back. */
  const removed = new Set<string>();

  /** Ends the thread's request, keeping what has arrived. */
  function stop(thread: Thread) {
    const end = running.get(thread);
    if (!end) return;
    end();
    running.delete(thread);
    const turn = thread.turns.at(-1);
    if (turn && isRunning(turn)) turn.state = 'stopped';
    edited(thread);
    onChange(thread);
  }

  /** Asks `question` after the turns in `before`, and follows the answer. */
  function run(thread: Thread, question: string, before: Turn[], replaces?: string, automatic?: boolean) {
    const turn: Turn = { id: crypto.randomUUID(), question, answer: '', state: 'waiting', problem: null, ...(automatic && { automatic }) };
    thread.turns = [...before, turn];
    const update = (change: Partial<Turn>) => {
      // The page may have moved to another chat without anything having noticed.
      if (location.pathname !== thread.chat) return stop(thread);
      Object.assign(turn, change);
      edited(thread);
      if (!isRunning(turn)) running.delete(thread);
      onChange(thread);
    };
    edited(thread);
    // A page without an address of its own has nowhere to keep a thread for.
    const { chat, passage, anchor, context, colour } = thread;
    const save = isChatPath(chat)
      ? { thread: thread.id, turn: turn.id, replaces, ...(!thread.stored && { seed: { chat, passage, anchor, context, colour, turns: before } }) }
      : undefined;
    running.set(
      thread,
      askForAnswer(
        { question, passage, chat: thread.transcript, history: historyOf(before), save },
        {
          text: (more) => update({ answer: turn.answer + more, state: 'answering' }),
          done: () => update({ state: 'done' }),
          failed: (problem) => update({ state: 'failed', problem }),
          saved: (ok) => {
            thread.stored ||= ok;
            if (thread.unsaved === !ok) return;
            thread.unsaved = !ok;
            onChange(thread);
          },
        },
      ),
    );
    onChange(thread);
  }

  const busy = (thread: Thread) => running.has(thread) || isRunning(thread.turns.at(-1));

  return {
    stop,
    of: (chat: string) => threads.filter((thread) => thread.chat === chat),
    any: () => threads.length > 0,
    add: (thread: Thread) => void threads.push(thread),
    /** Takes a thread out, leaving its request alone in case it is put back. */
    remove(thread: Thread): void {
      removed.add(thread.id);
      threads = threads.filter((other) => other !== thread);
    },
    restore(thread: Thread): void {
      removed.delete(thread.id);
      threads.push(thread);
    },
    /**
     * A thread takes one question at a time: while one is being answered, others
     * wait, unless it is only an automatic explanation, which is stopped.
     */
    ask(thread: Thread, question: string, automatic?: boolean): boolean {
      if (givesWay(thread.turns.at(-1))) stop(thread);
      if (busy(thread)) return false;
      run(thread, question, thread.turns, undefined, automatic);
      return true;
    },
    /** Asks the latest question again, in its place. */
    retry(thread: Thread): void {
      const last = thread.turns.at(-1);
      if (last && !busy(thread)) run(thread, last.question, thread.turns.slice(0, -1), last.id);
    },
    /** How things stand now, to be given to `adopt` with what is loaded after this. */
    snapshot: () => new Map(threads.map((thread) => [thread, { stored: thread.stored, edits: edits.get(thread) }])),
    /**
     * Brings the threads of `chat` in line with what is saved. Returns those that
     * have been deleted elsewhere.
     */
    adopt(chat: string, saved: Thread[], before: Map<Thread, { stored?: boolean; edits?: number }>, open: Thread | null): Thread[] {
      for (const loaded of saved) {
        if (removed.has(loaded.id)) continue;
        const mine = threads.find((thread) => thread.id === loaded.id);
        if (!mine) {
          threads.push({ ...loaded, stored: true });
          continue;
        }
        mine.stored = true;
        // What has happened here since is newer.
        if (before.get(mine)?.edits !== edits.get(mine) || running.has(mine)) continue;
        if (JSON.stringify(mine.turns) !== JSON.stringify(loaded.turns)) mine.turns = loaded.turns;
        mine.unread = loaded.unread;
        // Not from under the user's typing.
        if (mine !== open) mine.unsent = loaded.unsent;
      }
      const ids = new Set(saved.map((thread) => thread.id));
      // Only those known to be saved when the loading started: a newer one isn't missing.
      const gone = threads.filter((thread) => thread.chat === chat && before.get(thread)?.stored && !ids.has(thread.id));
      for (const thread of gone) stop(thread);
      threads = threads.filter((thread) => !gone.includes(thread));
      return gone;
    },
    /** Notes something typed or seen, which what is being loaded may not know of. */
    edited: (thread: Thread) => void edited(thread),
    /**
     * Ends the requests of every chat but `chat`. A thread from a page that has no
     * address of its own is dropped, as the next page there is something else.
     */
    leave(chat: string): void {
      for (const thread of [...running.keys()]) if (thread.chat !== chat) stop(thread);
      threads = threads.filter((thread) => thread.chat === chat || CHAT_PATH.test(thread.chat));
    },
  };
}
