// One question and its answer, as plain data, so that it can later be kept in a
// thread and saved. No DOM here.
import type { Problem } from './problems.ts';

export interface Exchange {
  passage: string;
  question: string;
  /** The answer as far as it has arrived, in Markdown. */
  answer: string;
  state: 'waiting' | 'answering' | 'done' | 'stopped' | 'failed';
  /** Set when `state` is failed. */
  problem: Problem | null;
}
