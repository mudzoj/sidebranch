import type { Passage } from './passage.ts';

export function createCard(passage: Passage): {
  element: HTMLElement;
  close: HTMLButtonElement;
  question: HTMLTextAreaElement;
  send: HTMLButtonElement;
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
  row.append(question, send);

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

  element.append(header, quote, row, problem, context);
  return { element, close, question, send, fail, describe };
}
