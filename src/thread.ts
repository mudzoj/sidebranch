// A side thread as plain, serialisable data, so that it can later be saved. No DOM here.
import { PROBLEMS, type Problem } from './problems.ts';

/**
 * Where a passage is, in terms that survive the page redrawing it. All text here
 * has its white space taken out, which the page is free to change.
 */
export interface Anchor {
  /** The message's place in the chat, counted from 1, or null if the page doesn't say. */
  position: number | null;
  text: string;
  /** What came just before and after it in the message. */
  prefix: string;
  suffix: string;
  /** Where it began in the message, which tells repeats of it apart. */
  start: number;
}

/** One question and its answer. */
export interface Turn {
  /** Tells it apart from the others, among those another tab may have added. */
  id: string;
  question: string;
  /** The answer as far as it has arrived, in Markdown. */
  answer: string;
  state: 'waiting' | 'answering' | 'done' | 'stopped' | 'failed';
  /** Set when `state` is failed. */
  problem: Problem | null;
  /** Asked by Sidebranch when the card opened, not typed. Not itself saved. */
  automatic?: boolean;
  /** Its answer is arriving for another tab, so this one can't stop it. */
  elsewhere?: boolean;
}

export interface Thread {
  id: string;
  /** The path of the chat it belongs to. */
  chat: string;
  /** The passage as the user saw it. */
  passage: string;
  anchor: Anchor;
  /** The chat as it was sent with the first question, and is sent with every later one. */
  transcript: string | null;
  /** What to tell the user that is. */
  context: string;
  /** Which of the colours marks it, so that its highlight can be told from the others. */
  colour: number;
  turns: Turn[];
  /** Typed but not yet asked. */
  unsent: string;
  /** An answer arrived while the thread was closed. */
  unread: boolean;
  /** How far down its conversation was left. */
  scroll: number;
  /** Known to be in storage. Not itself saved, and nor is the next. */
  stored?: boolean;
  /** The last attempt to save it failed. */
  unsaved?: boolean;
}

/** What is asked about a passage before the user has typed anything. */
export const EXPLAIN = 'Explain this';

/** Whether this is an automatic explanation still arriving, which a typed question may cut short. */
export const givesWay = (turn: Turn | undefined) => isRunning(turn) && turn!.automatic === true && !turn!.elsewhere;

/** A question and answer as sent back to the model. */
export interface Past {
  question: string;
  answer: string;
}

export const isRunning = (turn: Turn | undefined) => turn?.state === 'waiting' || turn?.state === 'answering';

/**
 * What of the earlier turns the model is told. A question with nothing to show
 * for it is left out, so that nothing empty is sent and questions don't pile up
 * unanswered. A refused answer is left out with its question, as the API advises.
 */
export function historyOf(turns: Turn[]): Past[] {
  return turns
    .filter((turn) => !isRunning(turn) && turn.answer.trim() && turn.problem?.text !== PROBLEMS.refusal.text)
    .map(({ question, answer, state }) => ({
      question,
      answer: state === 'done' ? answer : `${answer}\n\n[This answer was cut off here.]`,
    }));
}
