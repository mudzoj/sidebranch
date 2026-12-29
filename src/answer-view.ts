// How one question's answer shows in the card.
import type { Exchange } from './exchange.ts';
import { copyButton, createMarkdownView } from './markdown.ts';

/** How often, at most, a growing answer is redrawn. */
const DRAW_EVERY_MS = 80;

const button = (label: string) => {
  const element = document.createElement('button');
  element.type = 'button';
  element.textContent = label;
  return element;
};

export function createAnswerView(): {
  element: HTMLElement;
  stop: HTMLButtonElement;
  retry: HTMLButtonElement;
  settings: HTMLButtonElement;
  show: (exchange: Exchange) => void;
} {
  const element = document.createElement('div');
  element.className = 'answering';
  element.hidden = true;

  // Says what is happening, to screen readers too. The answer itself isn't
  // announced as it arrives, which would be a word at a time.
  const state = document.createElement('p');
  state.className = 'state';
  state.setAttribute('aria-live', 'polite');

  const body = document.createElement('div');
  body.className = 'answer';
  body.setAttribute('role', 'region');
  body.setAttribute('aria-label', 'Answer');
  body.tabIndex = 0;
  const markdown = createMarkdownView(body);
  let current: Exchange | null = null;
  /** The text waiting to be drawn, and the timer that will draw it. */
  let pending: ReturnType<typeof setTimeout> | undefined;

  function draw() {
    clearTimeout(pending);
    pending = undefined;
    // Follows the answer only for a reader who is at the end of it.
    const atEnd = body.scrollHeight - body.scrollTop - body.clientHeight < 8;
    const top = body.scrollTop;
    markdown.render(current!.answer);
    body.scrollTop = atEnd && current!.answer ? body.scrollHeight : top;
  }

  const problem = document.createElement('p');
  problem.className = 'problem';
  problem.setAttribute('role', 'alert');

  const [stop, retry, settings] = [button('Stop'), button('Retry'), button('Open settings')];
  const actions = document.createElement('div');
  actions.className = 'actions';
  // The Markdown itself, so that lists and code survive pasting.
  const copy = copyButton('Copy answer', () => current!.answer);
  actions.append(stop, retry, settings, copy);

  element.append(state, body, problem, actions);

  const say = (line: string) => {
    if (state.textContent !== line) state.textContent = line;
  };

  const STATES = { waiting: 'Thinking...', answering: 'Answering...', done: 'Answer ready', stopped: 'Stopped', failed: '' };

  return {
    element,
    stop,
    retry,
    settings,
    show(exchange) {
      element.hidden = false;
      say(STATES[exchange.state]);
      // A new question starts at the top.
      if (exchange !== current) {
        current = exchange;
        draw();
        body.scrollTop = 0;
      } else if (exchange.state === 'answering') pending ??= setTimeout(draw, DRAW_EVERY_MS);
      else draw();
      // A part of an answer is never left looking like the whole of it.
      const partial = exchange.state === 'failed' && exchange.answer ? ' The answer above is incomplete.' : '';
      const wrong = exchange.problem ? `${exchange.problem.text}${partial}` : '';
      if (problem.textContent !== wrong) problem.textContent = wrong;
      copy.hidden = !exchange.answer || exchange.state === 'waiting' || exchange.state === 'answering';
      stop.hidden = exchange.state !== 'waiting' && exchange.state !== 'answering';
      retry.hidden = !exchange.problem?.retry;
      settings.hidden = !exchange.problem?.settings;
    },
  };
}
