// What the content script and the service worker say to each other.
import type { Draft } from './draft.ts';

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
