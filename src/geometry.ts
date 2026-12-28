import { TOOLBAR, TRANSCRIPT } from './page-markers.ts';
import { isIntact, type Passage } from './passage.ts';
import { place, type Rect } from './placement.ts';

/** Nudges a fixed-position element back inside a window that has shrunk around it. */
export function keepInWindow(element: HTMLElement): void {
  const { clientWidth, clientHeight } = document.documentElement;
  const { x, y, width, height } = element.getBoundingClientRect();
  element.style.left = `${Math.max(0, Math.min(x, clientWidth - width))}px`;
  element.style.top = `${Math.max(0, Math.min(y, clientHeight - height))}px`;
}

/**
 * Moves a fixed-position element beside its passage. Returns false, leaving the
 * element where it was, when there is nowhere sensible to put it.
 */
export function moveBeside(element: HTMLElement, passage: Passage): boolean {
  const where = locate(passage);
  if (!where) return false;
  const spot = place({
    ...where,
    obstacles: [...document.querySelectorAll(TOOLBAR)].map(rectOf).filter((rect) => rect.width > 0),
    viewport: chatArea(),
    size: { width: element.offsetWidth, height: element.offsetHeight },
  });
  if (!spot) return false;
  element.style.left = `${spot.x}px`;
  element.style.top = `${spot.y}px`;
  return true;
}

const rectOf = (of: Element | Range): Rect => of.getBoundingClientRect();

interface Where {
  selection: Rect;
  reply: Rect;
}

/** Where a passage was last seen, relative to elements that may outlive it. */
const lastSeen = new WeakMap<Passage, { anchor: Element; offsets: Where }[]>();

function locate(passage: Passage): Where | null {
  if (isIntact(passage)) {
    const where = { selection: rectOf(passage.range), reply: rectOf(passage.reply) };
    const anchors = [passage.reply, passage.reply.closest(TRANSCRIPT)].filter((anchor) => anchor !== null);
    lastSeen.set(
      passage,
      anchors.map((anchor) => ({ anchor, offsets: shift(where, rectOf(anchor), -1) })),
    );
    return where;
  }
  const seen = lastSeen.get(passage)?.find(({ anchor }) => anchor.isConnected);
  return seen ? shift(seen.offsets, rectOf(seen.anchor), 1) : null;
}

function shift({ selection, reply }: Where, by: Rect, sign: 1 | -1): Where {
  const move = ({ x, y, width, height }: Rect) => ({ x: x + sign * by.x, y: y + sign * by.y, width, height });
  return { selection: move(selection), reply: move(reply) };
}

/** The part of the window where the chat scrolls, without its scrollbar. */
function chatArea(): Rect {
  const { clientWidth, clientHeight } = document.documentElement;
  const scroller = document.querySelector(TRANSCRIPT)?.parentElement;
  if (!scroller) return { x: 0, y: 0, width: clientWidth, height: clientHeight };
  const rect = scroller.getBoundingClientRect();
  const x = Math.max(0, rect.x);
  const y = Math.max(0, rect.y);
  return {
    x,
    y,
    width: Math.min(clientWidth, rect.x + scroller.clientWidth) - x,
    height: Math.min(clientHeight, rect.bottom) - y,
  };
}
