// How a thread's questions and answers show in the card.
import { copyButton, createMarkdownView } from './markdown.ts';
import { isRunning, type Thread, type Turn } from './thread.ts';

/** How often, at most, a growing answer is redrawn. */
const DRAW_EVERY_MS = 80;

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '') => {
  const element = document.createElement(tag);
  element.className = className;
  return element;
};

const button = (label: string) => {
  const element = make('button');
  element.type = 'button';
  element.textContent = label;
  return element;
};

/** One question and its answer, kept up to date with `turn`. */
function createTurnView(turn: Turn) {
  const element = make('div', 'turn');
  const question = make('p', 'asked');
  question.textContent = turn.question;
  const body = make('div', 'answer');
  body.setAttribute('role', 'group');
  body.setAttribute('aria-label', 'Answer');
  // What went wrong, once later questions have taken its place below.
  const note = make('p', 'note');
  // The Markdown itself, so that lists and code survive pasting.
  const copy = copyButton('Copy answer', () => turn.answer);
  element.append(question, body, note, copy);
  const markdown = createMarkdownView(body);
  let drawn = '';
  return {
    turn,
    element,
    update(latest: boolean) {
      if (turn.answer !== drawn) {
        drawn = turn.answer;
        markdown.render(drawn);
      }
      body.hidden = !turn.answer;
      copy.hidden = !turn.answer || isRunning(turn);
      note.textContent = latest ? '' : (turn.problem?.text ?? (turn.state === 'stopped' ? 'Stopped' : ''));
    },
  };
}

export function createThreadView(): {
  element: HTMLElement;
  log: HTMLElement;
  stop: HTMLButtonElement;
  retry: HTMLButtonElement;
  settings: HTMLButtonElement;
  show: (thread: Thread) => void;
  /** Without a key, asking again could only fail. */
  keyless: (none: boolean) => void;
} {
  const element = make('div', 'answering');
  element.hidden = true;

  // Says what is happening, to screen readers too. The answer itself isn't
  // announced as it arrives, which would be a word at a time.
  const state = make('p', 'state');
  state.setAttribute('aria-live', 'polite');

  const log = make('div', 'log');
  log.setAttribute('role', 'region');
  log.setAttribute('aria-label', 'Conversation');
  log.tabIndex = 0;

  const problem = make('p', 'problem');
  problem.setAttribute('role', 'alert');

  const [stop, retry, settings] = [button('Stop'), button('Retry'), button('Open settings')];
  const actions = make('div', 'actions');
  actions.append(stop, retry, settings);

  element.append(log, state, problem, actions);

  const STATES = { waiting: 'Thinking...', answering: 'Answering...', done: 'Answer ready', stopped: 'Stopped', failed: '' };
  const write = (to: HTMLElement, line: string) => {
    if (to.textContent !== line) to.textContent = line;
  };

  let views: ReturnType<typeof createTurnView>[] = [];
  let thread: Thread | null = null;
  let noKey = false;
  const offerRetry = () => (retry.hidden = noKey || !thread?.turns.at(-1)?.problem?.retry);
  /** The text waiting to be drawn, and the timer that will draw it. */
  let pending: ReturnType<typeof setTimeout> | undefined;

  function draw() {
    clearTimeout(pending);
    pending = undefined;
    const { turns } = thread!;
    // Follows the answer only for a reader who is at the end of it.
    const atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 8;
    const top = log.scrollTop;
    let same = 0;
    while (same < views.length && views[same]!.turn === turns[same]) same++;
    for (const view of views.splice(same)) view.element.remove();
    const asked = turns.length > same;
    for (const turn of turns.slice(same)) {
      const view = createTurnView(turn);
      views.push(view);
      log.append(view.element);
    }
    views.forEach((view, i) => view.update(i === views.length - 1));
    // A question just asked is brought into sight.
    log.scrollTop = atEnd || asked ? log.scrollHeight : top;
  }

  return {
    element,
    log,
    stop,
    retry,
    settings,
    keyless(none) {
      noKey = none;
      offerRetry();
    },
    show(shown) {
      thread = shown;
      const turn = shown.turns.at(-1)!;
      element.hidden = false;
      write(state, STATES[turn.state]);
      // An answer that is ready can be seen to be.
      state.classList.toggle('unseen', turn.state === 'done');
      // A growing answer is redrawn now and then; everything else at once.
      if (turn.state === 'answering' && views.at(-1)?.turn === turn) pending ??= setTimeout(draw, DRAW_EVERY_MS);
      else draw();
      // A part of an answer is never left looking like the whole of it.
      const partial = turn.state === 'failed' && turn.answer ? ' The answer above is incomplete.' : '';
      write(problem, turn.problem ? `${turn.problem.text}${partial}` : '');
      stop.hidden = !isRunning(turn) || turn.elsewhere === true;
      offerRetry();
      settings.hidden = !turn.problem?.settings;
    },
  };
}
