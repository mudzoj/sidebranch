// How threads are written to storage, and read back. What is read may be damaged,
// or written by a later version, so all of it is checked. No DOM, no storage here.
import { CHAT_PATH } from './page-markers.ts';
import { PROBLEMS } from './problems.ts';
import { isRunning, type Anchor, type Thread, type Turn } from './thread.ts';

/** Bumped when what is written changes shape. */
const VERSION = 1;

export const THREAD = 'thread:';
/** A thread's frozen chat is kept apart, so that it is written only once. */
export const TRANSCRIPT = 'transcript:';

export const recordOf = ({ chat, passage, anchor, context, turns, unsent, unread }: Thread) => ({
  v: VERSION,
  chat,
  passage,
  anchor,
  context,
  turns,
  unsent,
  unread,
});

export const recordsOf = (thread: Thread): Record<string, object> => ({
  [THREAD + thread.id]: recordOf(thread),
  [TRANSCRIPT + thread.id]: { v: VERSION, text: thread.transcript },
});

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isText = (value: unknown): value is string => typeof value === 'string';
const isFilled = (value: unknown): value is string => isText(value) && value !== '';
const isWhole = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 0;

export const isChatPath = (value: unknown): value is string =>
  isText(value) && value.length <= 200 && CHAT_PATH.test(value);

export const isAnchor = (value: unknown): value is Anchor =>
  isObject(value) &&
  (value.position === null || isWhole(value.position)) &&
  isText(value.text) &&
  isText(value.prefix) &&
  isText(value.suffix) &&
  isWhole(value.start);

const STATES = ['waiting', 'answering', 'done', 'stopped', 'failed'];

export const isTurn = (value: unknown): value is Turn =>
  isObject(value) &&
  isFilled(value.id) &&
  isFilled(value.question) &&
  isText(value.answer) &&
  STATES.includes(value.state as string) &&
  (value.problem === null || (isObject(value.problem) && isText(value.problem.text)));

/** A thread's own record, or null if it can't be read whole. */
export function parseRecord(record: unknown): ReturnType<typeof recordOf> | null {
  if (!isObject(record) || record.v !== VERSION) return null;
  const { chat, passage, anchor, context, turns, unsent, unread } = record;
  if (!isChatPath(chat) || !isFilled(passage) || !isAnchor(anchor) || !isText(context) || !isText(unsent)) return null;
  if (typeof unread !== 'boolean' || !Array.isArray(turns) || !turns.length || !turns.every(isTurn)) return null;
  return { v: VERSION, chat, passage: passage as string, anchor, context, turns, unsent, unread };
}

/** The thread saved under `id`, or null if it can't be read whole. */
export function parseThread(id: string, record: unknown, transcript: unknown): Thread | null {
  const read = parseRecord(record);
  if (!read || !isObject(transcript) || transcript.v !== VERSION) return null;
  if (!(transcript.text === null || isText(transcript.text))) return null;
  const { v, ...thread } = read;
  // Opens at its latest answer.
  return { id, ...thread, transcript: transcript.text, scroll: Number.MAX_SAFE_INTEGER };
}

/** `turns`, with any answer that is no longer arriving (`live`) marked as interrupted. */
export const interrupted = (turns: Turn[], live: (id: string) => boolean): Turn[] =>
  turns.map((turn) =>
    isRunning(turn) && !live(turn.id) ? { ...turn, state: 'failed', problem: PROBLEMS.interrupted } : turn,
  );

/** `turns` with `turn` added or brought up to date, in place of `replaces` if it retries that one. */
export function putTurn(turns: Turn[], turn: Turn, replaces?: string): Turn[] {
  const kept = turns.filter((other) => other.id !== replaces);
  const at = kept.findIndex((other) => other.id === turn.id);
  return at === -1 ? [...kept, turn] : kept.with(at, turn);
}
