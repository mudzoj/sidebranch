import type { Passage } from './passage.ts';

export function createCard(passage: Passage): { element: HTMLElement; close: HTMLButtonElement } {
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

  element.append(header, quote);
  return { element, close };
}
