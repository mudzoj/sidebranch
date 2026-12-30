import { CONTROLS, MESSAGE, TOOLBAR, TRANSCRIPT } from './page-markers.ts';
import { isIntact, type Passage } from './passage.ts';
import { place, placeAsk, placeEdge, placeGrowing, toolbarFor, type Rect } from './placement.ts';

const CARD_MAX_HEIGHT = 360;
/** A card holding an answer fits it, up to this. */
const ANSWERED_MAX_HEIGHT = 520;
/** Below this the chat area can't usefully hold the card, so the window has to. */
const CARD_MIN = { width: 200, height: 120 };
const SPACE = 8;

/** The most each card has been, during its latest answer. */
const reached = new WeakMap<HTMLElement, { turn: string | undefined; height: number }>();

/** Sizes an open card to the space there is, and puts it beside its passage or leaves it where it was. */
export function moveCard(element: HTMLElement, passage: Passage | null): void {
  const area = chatArea();
  const room =
    area.width >= CARD_MIN.width + SPACE && area.height >= CARD_MIN.height + SPACE ? area : windowArea();
  element.style.maxWidth = `${room.width - SPACE}px`;
  // The height is worked out without trying it on the card: resizing it every
  // frame would stop the quote from scrolling.
  const answered = element.classList.contains('answered');
  const fullHeight = Math.min(answered ? ANSWERED_MAX_HEIGHT : CARD_MAX_HEIGHT, room.height - SPACE);
  const quote = element.querySelector('blockquote')!;
  const wanted = answered ? fullHeight : Math.min(fullHeight, element.offsetHeight + quote.scrollHeight - quote.clientHeight);
  const width = element.offsetWidth;
  // An answered card grows with its answer, so it is given a spot for all it may grow to.
  const height = answered ? element.offsetHeight : null;
  const where = passage && locate(passage);
  let maxHeight = fullHeight;
  let spot = where && spotFor(where, room, { width, height: wanted }, height);
  if (where && !spot) {
    // A toolbar across the middle may still leave enough above or below it.
    const band = Math.max(
      0,
      ...toolbars().flatMap((bar) => [bar.y - room.y - SPACE, room.y + room.height - bar.y - bar.height - SPACE]),
    );
    if (band >= CARD_MIN.height && band < wanted) {
      spot = spotFor(where, room, { width, height: band }, height);
      if (spot) maxHeight = band;
    }
  }
  element.style.maxHeight = `${maxHeight}px`;
  if (answered) hold(element, maxHeight);
  if (spot) return moveTo(element, spot);
  // A new card with nowhere to go starts in the far corner, not wherever it fell.
  element.style.left ||= `${room.x + room.width}px`;
  element.style.top ||= `${room.y + room.height}px`;
  keepInside(element, room);
}

/** Keeps a card from shrinking while one answer arrives, which would move what is being read. */
function hold(element: HTMLElement, most: number): void {
  const { turn } = element.dataset;
  const before = reached.get(element);
  // A new answer is let settle first.
  const height = before && before.turn === turn ? Math.min(most, Math.max(before.height, element.getBoundingClientRect().height)) : 0;
  element.style.minHeight = `${height}px`;
  reached.set(element, { turn, height });
}

/** Nudges a fixed-position element back inside an area that has shrunk around it. */
function keepInside(element: HTMLElement, area: Rect): void {
  const { x, y, width, height } = element.getBoundingClientRect();
  element.style.left = `${Math.max(area.x, Math.min(x, area.x + area.width - width))}px`;
  element.style.top = `${Math.max(area.y, Math.min(y, area.y + area.height - height))}px`;
}

/**
 * Moves the Ask button beside Claude's toolbar, or by the passage if there is
 * none. Returns false when it shouldn't show: there is nowhere sensible, or
 * `waiting` is set and the toolbar hasn't turned up yet.
 */
export function moveAsk(element: HTMLElement, passage: Passage, waiting: boolean): boolean {
  const where = locate(passage);
  if (!where) return false;
  const { selection } = where;
  const obstacles = toolbars();
  if (waiting && !toolbarFor(selection, obstacles)) return false;
  const size = { width: element.offsetWidth, height: element.offsetHeight };
  const spot = placeAsk({ selection, obstacles, viewport: chatArea(), size });
  if (spot) moveTo(element, spot);
  return spot !== null;
}

/** Puts the side threads button at an edge of the chat. Returns false if nowhere is clear. */
export function moveSide(element: HTMLElement, card: HTMLElement | null): boolean {
  const area = chatArea();
  // Short of the chat's scrollbar.
  const viewport = { ...windowArea(), width: area.x + area.width };
  const shown = (selector: string) =>
    [...document.querySelectorAll(selector)].map(rectOf).filter((rect) => rect.width > 0 && rect.height > 0);
  const size = { width: element.offsetWidth, height: element.offsetHeight };
  const avoid = [...shown(MESSAGE), ...(card ? [rectOf(card)] : [])];
  const spot = placeEdge({ viewport, size, obstacles: shown(CONTROLS), avoid });
  if (spot) moveTo(element, spot);
  return spot !== null;
}

/** Puts the list of threads by its button, inside the window. */
export function moveList(element: HTMLElement, button: HTMLElement): void {
  const room = windowArea();
  const from = rectOf(button);
  const { width, height } = rectOf(element);
  const under = from.y + from.height + 4;
  const y = under + height <= room.height - 4 ? under : from.y - height - 4;
  moveTo(element, {
    x: Math.max(4, Math.min(from.x + from.width - width, room.width - width - 4)),
    y: Math.max(4, Math.min(y, room.height - height - 4)),
  });
}

/** A spot for a card of `size`, or, given how tall it is `now`, one that may grow to that. */
function spotFor(where: Where, area: Rect, size: { width: number; height: number }, now: number | null) {
  const placement = { ...where, obstacles: toolbars(), viewport: area, size };
  return now === null ? place(placement) : placeGrowing(placement, Math.min(now, size.height));
}

function moveTo(element: HTMLElement, { x, y }: { x: number; y: number }): void {
  element.style.left = `${x}px`;
  element.style.top = `${y}px`;
}

const rectOf = (of: Element | Range): Rect => of.getBoundingClientRect();

const toolbars = () => [...document.querySelectorAll(TOOLBAR)].map(rectOf).filter((rect) => rect.width > 0);

function windowArea(): Rect {
  const { clientWidth, clientHeight } = document.documentElement;
  return { x: 0, y: 0, width: clientWidth, height: clientHeight };
}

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
  const { width: clientWidth, height: clientHeight } = windowArea();
  const scroller = document.querySelector(TRANSCRIPT)?.parentElement;
  if (!scroller) return windowArea();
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
