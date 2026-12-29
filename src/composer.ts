// Puts a draft into Claude's message box. It never sends it.
import type { Draft } from './draft.ts';
import { ATTACHMENT, ATTACHMENT_AREA, COMPOSER, COMPOSER_FALLBACK } from './page-markers.ts';

/**
 * `unfilled`: nothing of the draft is in the box. `partly`: some of the question
 * is. With the question in, `noChat`: the chat can't be seen to have arrived,
 * and `partChat`: only some of it did.
 */
export type FillProblem = 'unfilled' | 'partly' | 'noChat' | 'partChat';

/** How long the box gets to turn up. */
const WAIT_MS = 8000;
/** How long it must stay the same element, as the app may replace it while loading. */
const STABLE_MS = 700;
/** How long the text gets to show after being put in. */
const ARRIVE_MS = 3000;

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

const visible = (element: Element) => element.getClientRects().length > 0;

const findComposer = () =>
  [COMPOSER, COMPOSER_FALLBACK]
    .flatMap((selector) => [...document.querySelectorAll<HTMLElement>(selector)])
    .find(visible) ?? null;

async function waitForComposer(): Promise<HTMLElement | null> {
  const deadline = Date.now() + WAIT_MS;
  let seen: HTMLElement | null = null;
  let since = 0;
  while (Date.now() < deadline) {
    const box = findComposer();
    if (box !== seen) [seen, since] = [box, Date.now()];
    else if (box && Date.now() - since >= STABLE_MS) return box;
    await sleep(100);
  }
  return findComposer();
}

const textIn = (box: HTMLElement) => box.textContent ?? '';

function attachmentsBy(box: HTMLElement): number {
  const area = box.closest(ATTACHMENT_AREA) ?? box.parentElement?.parentElement ?? box;
  return area.querySelectorAll(ATTACHMENT).length;
}

/** Text without white space or the marks an editor may turn into formatting. */
const bare = (text: string) => text.replace(/[\s`*_>#|\\-]+/g, '');

/** Whether the box, which held `before`, has since gained all of `part` with nothing much lost. */
function gained(box: HTMLElement, part: string, before: string): boolean {
  const [has, wants] = [bare(textIn(box)), bare(part)];
  return has.includes(wants.slice(-40)) && has.length - bare(before).length >= wants.length * 0.9;
}

/**
 * Pastes `text` at the end of the box. Resolves to true once it can be seen
 * there, whether as text or as an attachment, along with the box as it now is.
 */
async function put(box: HTMLElement, text: string): Promise<{ arrived: boolean; box: HTMLElement; before: string }> {
  box.focus();
  const selection = getSelection()!;
  selection.selectAllChildren(box);
  selection.collapseToEnd();
  // An editor hears of a moved caret only after a moment.
  await sleep(50);
  const [before, attached] = [textIn(box), attachmentsBy(box)];
  const data = new DataTransfer();
  data.setData('text/plain', text);
  const paste = new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true });
  const unhandled = box.dispatchEvent(paste);
  await sleep(100);
  // Only if nothing took the paste, so that nothing can go in twice.
  if (unhandled && textIn(box) === before && attachmentsBy(box) === attached) {
    document.execCommand('insertText', false, text);
  }

  const deadline = Date.now() + ARRIVE_MS;
  let now = box;
  do {
    await sleep(200);
    now = findComposer() ?? now;
    // A long paste may become an attachment instead of text.
    if (gained(now, text, before) || attachmentsBy(now) > attached) return { arrived: true, box: now, before };
  } while (Date.now() < deadline);
  return { arrived: false, box: now, before };
}

/** Puts in the question and then the chat, each at most once. */
export async function fillComposer({ ask, chat }: Draft): Promise<FillProblem | null> {
  const found = await waitForComposer();
  // Anything already there is the user's.
  if (!found || textIn(found).trim() || attachmentsBy(found)) return 'unfilled';

  const asked = await put(found, ask);
  if (!asked.arrived) return textIn(asked.box).trim() ? 'partly' : 'unfilled';
  if (chat === null) return null;

  // Whatever the user has typed meanwhile stays, with the chat after it.
  const added = await put(findComposer() ?? asked.box, `\n\n${chat}`);
  if (added.arrived) return null;
  return bare(textIn(added.box)).length > bare(added.before).length ? 'partChat' : 'noChat';
}
