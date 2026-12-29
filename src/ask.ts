// The service worker's side of answering one question, over a port of its own.
// The content script disconnects to stop, which aborts the request.
import { createClient, failureOf } from './client.ts';
import { isAskMessage, isStopMessage, type AnswerEvent, type AskMessage, type Save } from './messages.ts';
import { PROBLEMS, problemFrom, type Problem } from './problems.ts';
import { buildRequest, type Question } from './request.ts';
import { readKey, readModel } from './settings.ts';
import { announce, live, saveTurn } from './store.ts';
import type { Turn } from './thread.ts';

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

/** How often, at most, a growing answer is written down. */
const SAVE_EVERY_MS = 1000;

/**
 * Writes the question and its answer down as they go, so that they outlast the
 * page. Returns what to do with each event on its way there, and how to end if
 * the page stops listening.
 */
function keeper(asked: AskMessage, save: Save, tab: number | undefined, post: (event: AnswerEvent) => void) {
  const turn: Turn = { id: save.turn, question: asked.question, answer: '', state: 'waiting', problem: null };
  let timer: ReturnType<typeof setTimeout> | undefined;
  let ended = false;
  const write = () =>
    saveTurn(save, { ...turn }, asked.chat).then(
      () => post({ type: 'saved', ok: true }),
      () => post({ type: 'saved', ok: false }),
    );
  live.add(turn.id);
  // Other tabs hear of the question now, and of the answer when it ends.
  void write().then(() => announce(tab));

  async function end(state: Turn['state'], problem: Problem | null, except?: number) {
    if (ended) return;
    ended = true;
    clearTimeout(timer);
    Object.assign(turn, { state, problem });
    await write();
    live.delete(turn.id);
    await announce(except);
  }

  return {
    end,
    hear(event: AnswerEvent) {
      // Written before it is told, so that a page that has seen the end can reload.
      if (event.type === 'done') return void end('done', null, tab).then(() => post(event));
      if (event.type === 'failed') return void end('failed', event.problem, tab).then(() => post(event));
      if (event.type === 'text') {
        turn.answer += event.text;
        // The first words are written at once: a browser that closes now still has some.
        if (turn.state === 'waiting') {
          turn.state = 'answering';
          void write();
        } else {
          timer ??= setTimeout(() => {
            timer = undefined;
            void write();
          }, SAVE_EVERY_MS);
        }
      }
      post(event);
    },
  };
}

/** Answers the question that arrives on `port`, from a tab on `chat`. One port, one question. */
export function serveAsk(port: chrome.runtime.Port, chat: string): void {
  const controller = new AbortController();
  let asked = false;
  let stopped = false;
  let alive: ReturnType<typeof setInterval> | undefined;
  let kept: ReturnType<typeof keeper> | undefined;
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
    // Unless it was stopped, the page went away in the middle of the answer.
    // Settled before aborting, which looks to the reading of the stream like a failure.
    void kept?.end(stopped ? 'stopped' : 'failed', stopped ? null : PROBLEMS.interrupted);
    controller.abort();
    clearInterval(alive);
  });
  port.onMessage.addListener((message: unknown) => {
    if (isStopMessage(message)) {
      stopped = true;
      return;
    }
    if (asked || !isAskMessage(message)) return;
    asked = true;
    // A long silence while the model thinks mustn't end the worker.
    alive = setInterval(() => {
      void chrome.runtime.getPlatformInfo();
      post({ type: 'alive' });
    }, ALIVE_MS);
    const { save } = message;
    // A thread is only ever started for the chat the tab is on.
    if (save && (!save.seed || save.seed.chat === chat)) kept = keeper(message, save, port.sender?.tab?.id, post);
    // Nor is a thread started for a chat the tab has left, which it should be told.
    else if (save) post({ type: 'saved', ok: false });
    const tell = kept?.hear ?? post;
    // What goes wrong once the other end has gone is our own aborting.
    const hear = (event: AnswerEvent) => controller.signal.aborted || tell(event);
    answer(message, hear, controller.signal)
      .catch(() => hear({ type: 'failed', problem: PROBLEMS.other }))
      .finally(() => clearInterval(alive));
  });
}
