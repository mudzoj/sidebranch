import { createThreadView } from './answer-view.ts';
import { givesWay, isRunning, type Thread } from './thread.ts';

export function createCard(passage: string): {
  element: HTMLElement;
  close: HTMLButtonElement;
  question: HTMLTextAreaElement;
  ask: HTMLButtonElement;
  /** Opens the settings page, for a card without a key. */
  addKey: HTMLButtonElement;
  /** Sets out the card for having a key or not; null while that isn't known. */
  keyed: (hasKey: boolean | null) => void;
  /** Puts the keyboard where there is something to do. */
  focus: () => void;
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
  // The colour of this thread's highlight, once there is a thread.
  const swatch = document.createElement('span');
  swatch.className = 'swatch';
  swatch.hidden = true;
  title.append(swatch, 'Sidebranch (unofficial)');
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
  const ask = document.createElement('button');
  ask.type = 'button';
  ask.className = 'send';
  ask.textContent = 'Ask';
  const row = document.createElement('div');
  row.className = 'compose';
  row.append(question, ask);

  // In place of the box while there is no key. The key itself is never typed here.
  const setup = document.createElement('div');
  setup.className = 'setup';
  setup.hidden = true;
  const why = document.createElement('p');
  why.textContent = 'To get answers here, add your Anthropic API key. You only need to do this once.';
  const addKey = document.createElement('button');
  addKey.type = 'button';
  addKey.className = 'send';
  addKey.textContent = 'Add API key';
  setup.append(why, addKey);

  const view = createThreadView();
  const context = document.createElement('p');
  context.className = 'context';
  context.setAttribute('role', 'status');
  context.setAttribute('aria-live', 'polite');
  const focused = () => (element.getRootNode() as ShadowRoot | Document).activeElement as HTMLElement | null;
  const focus = () => (setup.hidden ? question : addKey).focus({ preventScroll: true });
  const keyed = (hasKey: boolean | null) => {
    const held = focused();
    const added = !setup.hidden && hasKey === true;
    // Until it is known, the box shows: typing in it does no harm.
    row.hidden = hasKey === false;
    setup.hidden = hasKey !== false;
    context.hidden = hasKey === false;
    view.keyless(hasKey === false);
    // The keyboard goes to the box that has turned up, or follows the one that has gone.
    if (held && element.contains(held) && (added || held.hidden || (row.hidden && row.contains(held)))) focus();
  };
  const show = (thread: Thread) => {
    element.classList.add('answered');
    element.dataset.colour = String(thread.colour);
    swatch.hidden = false;
    // Sizing starts afresh with each answer.
    element.dataset.turn = thread.turns.at(-1)!.id;
    question.placeholder = 'Ask a follow-up...';
    // Sending waits for the answer on its way. Disabled outright, the button would drop focus.
    const last = thread.turns.at(-1);
    ask.setAttribute('aria-disabled', String(isRunning(last) && !givesWay(last)));
    const held = focused();
    view.show(thread);
    unsaved(thread.unsaved === true);
    // A button that goes away mustn't take the keyboard with it.
    if (held?.hidden && view.element.contains(held)) focus();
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

  // Only changes are written, so that screen readers aren't told twice.
  const describe = (line: string) => {
    if (context.textContent !== line) context.textContent = line;
  };

  element.append(header, quote, missing, view.element, notKept, row, setup, problem, context);
  return { element, close, question, ask, addKey, keyed, focus, show, view, unsaved, lost, fail, describe };
}
