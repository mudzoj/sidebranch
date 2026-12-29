// What the content script and the service worker say to each other.
import type { Draft } from './draft.ts';
import { isModelId, type ModelId } from './models.ts';
import type { Problem } from './problems.ts';
import type { Question } from './request.ts';
import { isAnchor, isChatPath, isTurn } from './stored.ts';
import type { Anchor, Thread, Turn } from './thread.ts';

/** From a chat: open a new chat with this in its message box. */
export interface OpenRequest {
  type: 'sidebranch:open';
  draft: Draft;
}
export interface OpenReply {
  ok: boolean;
}

/** From a new tab: is there a draft waiting for me? */
export interface ClaimRequest {
  type: 'sidebranch:claim';
}
export interface ClaimReply {
  draft: Draft | null;
}

/** From a chat: show the settings page. */
export interface SettingsRequest {
  type: 'sidebranch:settings';
}

export const isSettingsRequest = (message: unknown): message is SettingsRequest =>
  typeof message === 'object' && message !== null && (message as SettingsRequest).type === 'sidebranch:settings';

/** From the settings page only. */
export type OptionsRequest = { type: 'sidebranch:options' } & ({ action: 'model'; model: ModelId } | { action: 'read' } | { action: 'deleteThreads' } | { action: 'remove' } | { action: 'save'; key: string });

export interface OptionsState {
  /** How many side threads are saved. */
  threads: number;
  /** The last four characters of the saved key, or null if there is none. */
  ending: string | null;
  model: ModelId;
}
export interface OptionsReply extends OptionsState {
  /** What happened, in words for the user. */
  said?: string;
  failed?: boolean;
}

export function isOptionsRequest(message: unknown): message is OptionsRequest {
  if (typeof message !== 'object' || message === null) return false;
  const { type, action, key, model } = message as Record<string, unknown>;
  if (type !== 'sidebranch:options') return false;
  if (action === 'model') return isModelId(model);
  return action === 'read' || action === 'deleteThreads' || action === 'remove' || (action === 'save' && typeof key === 'string');
}

/** From a chat: is there a key? Also sent to chats when that changes. */
export interface KeyMessage {
  type: 'sidebranch:key';
  hasKey?: boolean;
}

/** What it takes to make a thread that isn't saved yet. */
export interface Seed {
  chat: string;
  passage: string;
  anchor: Anchor;
  context: string;
  /** The turns before the one being asked. */
  turns: Turn[];
}

/** Where the answer to a question is to be kept. */
export interface Save {
  thread: string;
  turn: string;
  /** The turn that this one asks again. */
  replaces?: string;
  seed?: Seed;
}

/** On a port of its own, from a chat: answer this. */
export type AskMessage = { type: 'sidebranch:ask'; save?: Save } & Question;

/** On the same port: the user doesn't want the rest. A port closed without it was interrupted. */
export interface StopMessage {
  type: 'sidebranch:stop';
}

export const isStopMessage = (message: unknown): message is StopMessage =>
  typeof message === 'object' && message !== null && (message as StopMessage).type === 'sidebranch:stop';

/** From a chat, about the threads saved for it. */
export type ThreadsRequest = { type: 'sidebranch:threads' } & (
  | { action: 'load' }
  | { action: 'update'; id: string; unsent?: string; unread?: boolean }
  | { action: 'delete'; ids: string[] }
);
export interface ThreadsReply {
  /** The chat the tab is on, which is the only one it is given. */
  chat: string;
  threads: Thread[];
}

export function isThreadsRequest(message: unknown): message is ThreadsRequest {
  if (typeof message !== 'object' || message === null) return false;
  const { type, action, id, ids, unsent, unread } = message as Record<string, unknown>;
  if (type !== 'sidebranch:threads') return false;
  if (action === 'load') return true;
  if (action === 'delete') return Array.isArray(ids) && ids.every(isText);
  return (
    action === 'update' &&
    isText(id) &&
    (unsent === undefined || typeof unsent === 'string') &&
    (unread === undefined || typeof unread === 'boolean')
  );
}

/** What comes back on that port. */
export type AnswerEvent =
  | { type: 'text'; text: string }
  | { type: 'done' }
  | { type: 'failed'; problem: Problem }
  /** Whether the answer so far could be saved. */
  | { type: 'saved'; ok: boolean }
  /** Nothing new; only that the worker is still at it. */
  | { type: 'alive' };

export function isAskMessage(message: unknown): message is AskMessage {
  if (typeof message !== 'object' || message === null) return false;
  const { type, question, passage, chat, history, save } = message as Record<string, unknown>;
  return type === 'sidebranch:ask' && isText(question) && isText(passage) && (chat === null || isText(chat)) && isHistory(history) && (save === undefined || isSave(save));
}

function isSave(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false;
  const { thread, turn, replaces, seed } = value as Record<string, unknown>;
  return isText(thread) && isText(turn) && (replaces === undefined || isText(replaces)) && (seed === undefined || isSeed(seed));
}

function isSeed(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false;
  const { chat, passage, anchor, context, turns } = value as Record<string, unknown>;
  return isChatPath(chat) && isText(passage) && isAnchor(anchor) && typeof context === 'string' && Array.isArray(turns) && turns.every(isTurn);
}

const isHistory = (value: unknown) =>
  value === undefined ||
  (Array.isArray(value) && value.every((past) => isText(past?.question) && isText(past?.answer)));

export const isKeyMessage = (message: unknown): message is KeyMessage =>
  typeof message === 'object' && message !== null && (message as KeyMessage).type === 'sidebranch:key';

const isText = (value: unknown) => typeof value === 'string' && value.length > 0;

export const isDraft = (value: unknown): value is Draft =>
  typeof value === 'object' &&
  value !== null &&
  isText((value as Draft).ask) &&
  ((value as Draft).chat === null || isText((value as Draft).chat));

export const isOpenRequest = (message: unknown): message is OpenRequest =>
  typeof message === 'object' &&
  message !== null &&
  (message as OpenRequest).type === 'sidebranch:open' &&
  isDraft((message as OpenRequest).draft);

export const isClaimRequest = (message: unknown): message is ClaimRequest =>
  typeof message === 'object' && message !== null && (message as ClaimRequest).type === 'sidebranch:claim';
