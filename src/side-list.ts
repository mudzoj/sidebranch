// The "Side threads" button and the list it opens.
import { EXPLAIN, type Thread } from './thread.ts';

export interface ListActions {
  /** The threads of the chat on screen, in page order. */
  threads: () => Thread[];
  open: (thread: Thread) => void;
  /** Takes a thread out, until `restore` or `discard`. */
  remove: (thread: Thread) => void;
  restore: (thread: Thread) => void;
  /** There is no going back now. */
  discard: (thread: Thread) => void;
}

function button(label: string, className = '') {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = className;
  element.textContent = label;
  return element;
}

const span = (className: string, text: string) => {
  const element = document.createElement('span');
  element.className = className;
  element.textContent = text;
  return element;
};

export function createSideList(actions: ListActions) {
  const toggle = button('', 'side');
  toggle.setAttribute('aria-expanded', 'false');
  const panel = document.createElement('div');
  panel.className = 'threads';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Side threads');
  const list = document.createElement('ul');
  panel.append(list);

  /** What the open list holds: the threads there were, and whether each is deleted. */
  let rows: { thread: Thread; deleted: boolean }[] = [];
  let open = false;

  function count() {
    const label = `Side threads (${actions.threads().length})`;
    if (toggle.textContent !== label) toggle.textContent = label;
  }

  function draw(focus: { thread: Thread } | null) {
    count();
    list.replaceChildren(
      ...rows.map((row) => {
        const { thread } = row;
        const item = document.createElement('li');
        // The user's own first question says more than the automatic one, which they all share.
        const own = thread.turns.find((turn) => turn.question !== EXPLAIN)?.question;
        const question = own ?? EXPLAIN;
        let first: HTMLButtonElement;
        if (row.deleted) {
          first = button('Undo');
          first.addEventListener('click', () => {
            row.deleted = false;
            actions.restore(thread);
            draw(row);
          });
          item.append(span('gone', 'Thread deleted.'), first);
        } else {
          item.dataset.colour = String(thread.colour);
          first = button('', 'entry');
          first.append(span('snippet', thread.passage), span('first', question));
          first.addEventListener('click', () => {
            close(false);
            actions.open(thread);
          });
          const remove = button('Delete');
          remove.setAttribute('aria-label', `Delete thread: ${own ?? thread.passage}`);
          remove.addEventListener('click', () => {
            row.deleted = true;
            actions.remove(thread);
            draw(row);
          });
          item.append(span('swatch', ''), first, remove);
        }
        if (focus?.thread === thread) queueMicrotask(() => first.focus({ preventScroll: true }));
        return item;
      }),
    );
  }

  /** `toButton` returns the keyboard to the button, for a user who was using it. */
  function close(toButton: boolean) {
    if (!open) return;
    open = false;
    panel.remove();
    toggle.setAttribute('aria-expanded', 'false');
    for (const { thread, deleted } of rows) if (deleted) actions.discard(thread);
    rows = [];
    if (toButton && actions.threads().length) toggle.focus({ preventScroll: true });
  }

  return {
    button: toggle,
    panel,
    close,
    count,
    get open() {
      return open;
    },
    /** Opens or closes the list. The caller puts the panel on the page first. */
    show(): void {
      open = true;
      toggle.setAttribute('aria-expanded', 'true');
      rows = actions.threads().map((thread) => ({ thread, deleted: false }));
      draw(rows[0] ?? null);
    },
  };
}
