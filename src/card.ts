import { createThreadView } from './answer-view.ts';
import { isRunning, type Thread } from './thread.ts';

export function createCard(passage: string): {
  element: HTMLElement;
  close: HTMLButtonElement;
  question: HTMLTextAreaElement;
  send: HTMLButtonElement;
  settings: HTMLButtonElement;
  ask: HTMLButtonElement;
  /** Sets out the card for having a key or not; null while that isn't known. */
  keyed: (hasKey: boolean | null) => void;
  show: (thread: Thread) => void;
  view: ReturnType<typeof createThreadView>;
  /** Says that the thread couldn't be saved. */
  unsaved: (failed: boolean) => void;
  /** Says that the passage can't be shown on the page. */
  lost: (gone: boolean) => void;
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
  quote.textContent = passage;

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

  const view = createThreadView();
  let asked = false;
  let keys: boolean | null = null;
  const invite = () => (question.placeholder = asked && keys ? 'Ask a follow-up...' : 'Ask about this...');
  const keyed = (hasKey: boolean | null) => {
    keys = hasKey;
    invite();
    ask.hidden = hasKey !== true;
    settings.hidden = hasKey !== false;
    // With a key, asking here comes first and the new chat second, below.
    send.className = hasKey ? 'link' : 'send';
    if (hasKey && send.parentElement === row) row.after(send);
    else if (!hasKey && send.parentElement !== row) row.append(send);
  };
  const show = (thread: Thread) => {
    element.classList.add('answered');
    asked = true;
    invite();
    // Sending waits for the answer on its way. Disabled outright, the button would drop focus.
    ask.setAttribute('aria-disabled', String(isRunning(thread.turns.at(-1))));
    const focused = (element.getRootNode() as ShadowRoot | Document).activeElement as HTMLElement | null;
    view.show(thread);
    unsaved(thread.unsaved === true);
    // A button that goes away mustn't take the keyboard with it.
    if (focused?.hidden && view.element.contains(focused)) question.focus({ preventScroll: true });
  };

  const missing = document.createElement('p');
  missing.className = 'context';
  missing.textContent = "This passage isn't on screen or can't be found.";
  missing.hidden = true;
  const lost = (gone: boolean) => {
    missing.hidden = !gone;
  };

  const notKept = document.createElement('p');
  notKept.className = 'context';
  notKept.setAttribute('aria-live', 'polite');
  const unsaved = (failed: boolean) => {
    const line = failed ? "Couldn't save this side thread, so it may be gone after a reload." : '';
    if (notKept.textContent !== line) notKept.textContent = line;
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

  element.append(header, quote, missing, view.element, notKept, row, settings, problem, context);
  return { element, close, question, send, ask, settings, keyed, show, view, unsaved, lost, fail, describe };
}
