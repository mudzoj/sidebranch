import { createAnswerView } from './answer-view.ts';
import type { Exchange } from './exchange.ts';
import type { Passage } from './passage.ts';

export function createCard(passage: Passage): {
  element: HTMLElement;
  close: HTMLButtonElement;
  question: HTMLTextAreaElement;
  send: HTMLButtonElement;
  settings: HTMLButtonElement;
  ask: HTMLButtonElement;
  /** Sets out the card for having a key or not; null while that isn't known. */
  keyed: (hasKey: boolean | null) => void;
  show: (exchange: Exchange) => void;
  view: ReturnType<typeof createAnswerView>;
  /** Says why the question couldn't be sent. */
  fail: (problem: string) => void;
  /** Says what of the chat will be sent. An empty line hides itself. */
  describe: (line: string) => void;
} {
  const element = document.createElement('div');
  element.className = 'card';
  element.setAttribute('role', 'dialog');
  element.setAttribute('aria-label', 'Ask about this passage');

  const header = document.createElement('header');
  const title = document.createElement('span');
  title.textContent = 'Sidebranch (unofficial)';
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'Close';
  header.append(title, close);

  const quote = document.createElement('blockquote');
  quote.tabIndex = 0;
  quote.textContent = passage.text;

  const question = document.createElement('textarea');
  question.rows = 1;
  question.placeholder = 'Ask about this...';
  question.setAttribute('aria-label', 'Your question');
  const send = document.createElement('button');
  send.type = 'button';
  send.className = 'send';
  send.textContent = 'Open in new chat';
  const row = document.createElement('div');
  row.className = 'compose';
  const ask = document.createElement('button');
  ask.type = 'button';
  ask.className = 'send';
  ask.textContent = 'Ask';
  ask.hidden = true;
  row.append(question, ask, send);

  const settings = document.createElement('button');
  settings.type = 'button';
  settings.className = 'link';
  settings.textContent = 'Get answers here instead';
  settings.hidden = true;

  const view = createAnswerView();
  const keyed = (hasKey: boolean | null) => {
    ask.hidden = hasKey !== true;
    settings.hidden = hasKey !== false;
    // With a key, asking here comes first and the new chat second, below.
    send.className = hasKey ? 'link' : 'send';
    if (hasKey && send.parentElement === row) row.after(send);
    else if (!hasKey && send.parentElement !== row) row.append(send);
  };
  const show = (exchange: Exchange) => {
    element.classList.add('answered');
    const focused = (element.getRootNode() as ShadowRoot | Document).activeElement as HTMLElement | null;
    view.show(exchange);
    // A button that goes away mustn't take the keyboard with it.
    if (focused?.hidden && view.element.contains(focused)) question.focus({ preventScroll: true });
  };

  const problem = document.createElement('p');
  problem.className = 'problem';
  problem.setAttribute('role', 'alert');
  const fail = (text: string) => {
    problem.textContent = text;
  };

  const context = document.createElement('p');
  context.className = 'context';
  context.setAttribute('role', 'status');
  context.setAttribute('aria-live', 'polite');
  // Only changes are written, so that screen readers aren't told twice.
  const describe = (line: string) => {
    if (context.textContent !== line) context.textContent = line;
  };

  element.append(header, quote, view.element, row, settings, problem, context);
  return { element, close, question, send, ask, settings, keyed, show, view, fail, describe };
}
