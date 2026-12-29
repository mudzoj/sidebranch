// The service worker's side of answering one question, over a port of its own.
// The content script disconnects to stop, which aborts the request.
import { createClient, failureOf } from './client.ts';
import { isAskMessage, type AnswerEvent } from './messages.ts';
import { PROBLEMS, problemFrom } from './problems.ts';
import { buildRequest, type Question } from './request.ts';
import { readKey, readModel } from './settings.ts';

/** Less than the 30 idle seconds after which Chrome stops a service worker. */
const ALIVE_MS = 20_000;

async function answer(asked: Question, post: (event: AnswerEvent) => void, signal: AbortSignal): Promise<void> {
  const key = await readKey();
  if (key === null) return post({ type: 'failed', problem: PROBLEMS.noKey });
  const request = buildRequest(await readModel(), asked);
  if (signal.aborted) return;
  let stop: string | null = null;
  try {
    const stream = await createClient(key).beta.messages.create(request, { signal });
    for await (const event of stream) {
      // Thinking and the mark of a fallback model taking over are not the answer.
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        post({ type: 'text', text: event.delta.text });
      } else if (event.type === 'message_delta') stop = event.delta.stop_reason;
    }
  } catch (error) {
    return post({ type: 'failed', problem: problemFrom(failureOf(error)) });
  }
  if (stop === 'refusal') return post({ type: 'failed', problem: PROBLEMS.refusal });
  if (stop === 'max_tokens') return post({ type: 'failed', problem: PROBLEMS.cutOff });
  if (stop === 'model_context_window_exceeded') return post({ type: 'failed', problem: PROBLEMS.tooLong });
  // A stream that ends without saying why has been cut short.
  if (stop === null) return post({ type: 'failed', problem: PROBLEMS.network });
  post({ type: 'done' });
}

/** Answers the question that arrives on `port`. One port, one question. */
export function serveAsk(port: chrome.runtime.Port): void {
  const controller = new AbortController();
  let asked = false;
  let alive: ReturnType<typeof setInterval> | undefined;
  const post = (event: AnswerEvent) => {
    // Nothing more is wanted once the other end has gone.
    if (controller.signal.aborted) return;
    try {
      port.postMessage(event);
    } catch {
      // It went before its disconnection was heard of.
      controller.abort();
    }
  };
  port.onDisconnect.addListener(() => {
    controller.abort();
    clearInterval(alive);
  });
  port.onMessage.addListener((message: unknown) => {
    if (asked || !isAskMessage(message)) return;
    asked = true;
    // A long silence while the model thinks mustn't end the worker.
    alive = setInterval(() => {
      void chrome.runtime.getPlatformInfo();
      post({ type: 'alive' });
    }, ALIVE_MS);
    answer(message, post, controller.signal)
      .catch(() => post({ type: 'failed', problem: PROBLEMS.other }))
      .finally(() => clearInterval(alive));
  });
}
