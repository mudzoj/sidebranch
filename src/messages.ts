// What the content script and the service worker say to each other.
import type { Draft } from './draft.ts';
import { isModelId, type ModelId } from './models.ts';
import type { Problem } from './problems.ts';
import type { Question } from './request.ts';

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
export type OptionsRequest = { type: 'sidebranch:options' } & ({ action: 'model'; model: ModelId } | { action: 'read' } | { action: 'remove' } | { action: 'save'; key: string });

export interface OptionsState {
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
  return action === 'read' || action === 'remove' || (action === 'save' && typeof key === 'string');
}

/** From a chat: is there a key? Also sent to chats when that changes. */
export interface KeyMessage {
  type: 'sidebranch:key';
  hasKey?: boolean;
}

/** On a port of its own, from a chat: answer this. */
export type AskMessage = { type: 'sidebranch:ask' } & Question;

/** What comes back on that port. */
export type AnswerEvent =
  | { type: 'text'; text: string }
  | { type: 'done' }
  | { type: 'failed'; problem: Problem }
  /** Nothing new; only that the worker is still at it. */
  | { type: 'alive' };

export function isAskMessage(message: unknown): message is AskMessage {
  if (typeof message !== 'object' || message === null) return false;
  const { type, question, passage, chat, history } = message as Record<string, unknown>;
  return type === 'sidebranch:ask' && isText(question) && isText(passage) && (chat === null || isText(chat)) && isHistory(history);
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
