// The threads of this page visit and the answers on their way. No DOM here.
import { askForAnswer } from './answer.ts';
import { CHAT_PATH } from './page-markers.ts';
import { historyOf, isRunning, type Thread, type Turn } from './thread.ts';

/** `onChange` hears of every change to a thread's turns. */
export function createThreads(onChange: (thread: Thread) => void) {
  let threads: Thread[] = [];
  /** How to end the request of each thread that has one. */
  const running = new Map<Thread, () => void>();

  /** Ends the thread's request, keeping what has arrived. */
  function stop(thread: Thread) {
    const end = running.get(thread);
    if (!end) return;
    end();
    running.delete(thread);
    const turn = thread.turns.at(-1);
    if (turn && isRunning(turn)) turn.state = 'stopped';
    onChange(thread);
  }

  /** Asks `question` after the turns in `before`, and follows the answer. */
  function run(thread: Thread, question: string, before: Turn[]) {
    const turn: Turn = { question, answer: '', state: 'waiting', problem: null };
    thread.turns = [...before, turn];
    const update = (change: Partial<Turn>) => {
      // The page may have moved to another chat without anything having noticed.
      if (location.pathname !== thread.chat) return stop(thread);
      Object.assign(turn, change);
      if (!isRunning(turn)) running.delete(thread);
      onChange(thread);
    };
    running.set(
      thread,
      askForAnswer(
        { question, passage: thread.passage, chat: thread.transcript, history: historyOf(before) },
        {
          text: (more) => update({ answer: turn.answer + more, state: 'answering' }),
          done: () => update({ state: 'done' }),
          failed: (problem) => update({ state: 'failed', problem }),
        },
      ),
    );
    onChange(thread);
  }

  return {
    stop,
    of: (chat: string) => threads.filter((thread) => thread.chat === chat),
    any: () => threads.length > 0,
    add: (thread: Thread) => void threads.push(thread),
    /** Takes a thread out, leaving its request alone in case it is put back. */
    remove: (thread: Thread) => void (threads = threads.filter((other) => other !== thread)),
    /** A thread takes one question at a time: while one is being answered, others wait. */
    ask(thread: Thread, question: string): boolean {
      if (running.has(thread)) return false;
      run(thread, question, thread.turns);
      return true;
    },
    /** Asks the latest question again, in its place. */
    retry(thread: Thread): void {
      const last = thread.turns.at(-1);
      if (last && !running.has(thread)) run(thread, last.question, thread.turns.slice(0, -1));
    },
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
