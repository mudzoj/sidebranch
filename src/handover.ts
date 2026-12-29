// The content script's side of taking a draft to a new chat.
import { fillComposer, type FillProblem } from './composer.ts';
import type { Draft } from './draft.ts';
import { isDraft, type ClaimReply, type ClaimRequest, type OpenReply, type OpenRequest } from './messages.ts';

export const UPDATED = 'Sidebranch was updated. Reload this page to continue.';
const NOT_OPENED = "Couldn't open a new chat. Your question is still here, so you can try again.";

/** Opens a new chat holding `draft`. Returns what to tell the user if it couldn't. */
export async function openNewChat(draft: Draft): Promise<string | null> {
  // Gone once the extension is reloaded or updated, leaving this script behind.
  if (!chrome.runtime?.id) return UPDATED;
  try {
    const request: OpenRequest = { type: 'sidebranch:open', draft };
    const reply: OpenReply | undefined = await chrome.runtime.sendMessage(request);
    return reply?.ok ? null : NOT_OPENED;
  } catch (error) {
    return /context invalidated/i.test(String(error)) ? UPDATED : NOT_OPENED;
  }
}

/** Fills in the draft this tab was opened for, if it was opened for one. */
export async function receiveDraft(couldNot: (problem: FillProblem, draft: Draft) => void): Promise<void> {
  const request: ClaimRequest = { type: 'sidebranch:claim' };
  let reply: ClaimReply | undefined;
  try {
    reply = await chrome.runtime.sendMessage(request);
  } catch {
    return;
  }
  if (!isDraft(reply?.draft)) return;
  const problem = await fillComposer(reply.draft);
  if (problem) couldNot(problem, reply.draft);
}
