// The content script's side of asking for an answer.
import type { AnswerEvent, AskMessage, Save, StopMessage } from './messages.ts';
import { PROBLEMS, type Problem } from './problems.ts';
import type { Question } from './request.ts';

export interface Listener {
  text(more: string): void;
  done(): void;
  failed(problem: Problem): void;
  saved(ok: boolean): void;
}

/** Why there is no talking to the worker: the extension reloaded, or something passing. */
const gone = () => (chrome.runtime?.id ? PROBLEMS.lost : PROBLEMS.updated);

/** Asks, and tells `listener` what comes back. Returns how to stop, which ends the request. */
export function askForAnswer(question: Question & { save?: Save }, listener: Listener): () => void {
  let port: chrome.runtime.Port;
  let over = false;
  const end = () => {
    over = true;
    port?.disconnect();
  };
  try {
    port = chrome.runtime.connect({ name: 'sidebranch:ask' });
    port.onDisconnect.addListener(() => {
      if (over) return;
      over = true;
      listener.failed(gone());
    });
    port.onMessage.addListener((event: AnswerEvent) => {
      if (over) return;
      if (event.type === 'text') return listener.text(event.text);
      if (event.type === 'alive') return;
      if (event.type === 'saved') return listener.saved(event.ok);
      end();
      if (event.type === 'done') listener.done();
      else listener.failed(event.problem);
    });
    port.postMessage({ type: 'sidebranch:ask', ...question } satisfies AskMessage);
  } catch {
    end();
    // Later, so that the caller has its way to stop before hearing anything.
    queueMicrotask(() => listener.failed(gone()));
  }
  return () => {
    if (over) return;
    try {
      // Stopped on purpose, unlike a port that closes with its page.
      port.postMessage({ type: 'sidebranch:stop' } satisfies StopMessage);
    } catch {
      // Already gone.
    }
    end();
  };
}
