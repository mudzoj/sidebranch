export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Placement {
  selection: Rect;
  reply: Rect;
  obstacles: Rect[];
  viewport: Rect;
  size: { width: number; height: number };
}

const GAP = 4;
const EDGE = 4;
/** How far from the selection a toolbar can be and still belong to it. Claude's was measured 8px away. */
const NEAR = 24;

/** The toolbar that came up for this selection. Claude adds it at the end of the page, so the last match wins. */
export function toolbarFor(selection: Rect, toolbars: Rect[]): Rect | undefined {
  const { x, y, width, height } = selection;
  const around = { x: x - NEAR, y: y - NEAR, width: width + 2 * NEAR, height: height + 2 * NEAR };
  return toolbars.findLast((toolbar) => overlaps(toolbar, around));
}

/** Beside Claude's selection toolbar if there is one, otherwise next to the selection. */
export function placeAsk({ selection, obstacles, viewport, size }: Omit<Placement, 'reply'>): { x: number; y: number } | null {
  if (!overlaps(selection, viewport)) return null;
  const toolbar = toolbarFor(selection, obstacles);
  if (toolbar) {
    const y = Math.round(toolbar.y + toolbar.height / 2 - size.height / 2);
    const beside = [
      { x: toolbar.x + toolbar.width + GAP, y },
      { x: toolbar.x - size.width - GAP, y },
    ].find((spot) => fits({ ...spot, ...size }, viewport, [selection, ...obstacles]));
    if (beside) return beside;
  }
  // A reply as wide as the window leaves no margin, so only spots by the text are considered.
  return place({ selection, reply: viewport, obstacles, viewport, size });
}

export function place({ selection, reply, obstacles, viewport, size }: Placement): { x: number; y: number } | null {
  if (!overlaps(selection, viewport)) return null;
  const level = Math.round(selection.y + selection.height / 2 - size.height / 2);
  const endX = selection.x + selection.width - size.width;
  const under = (r: Rect) => r.y + r.height + GAP;
  const over = (r: Rect) => r.y - size.height - GAP;
  const around = [selection, ...obstacles];
  const candidates = [
    { x: reply.x + reply.width + GAP, y: level },
    ...around.flatMap((r) => [
      { x: endX, y: under(r) },
      { x: endX, y: over(r) },
    ]),
    // Beside, for when there is no room above or below.
    ...around.flatMap((r) => [
      { x: r.x + r.width + GAP, y: level },
      { x: r.x - size.width - GAP, y: level },
    ]),
  ];
  const clamp = (value: number, from: number, length: number, own: number) =>
    Math.max(from + EDGE, Math.min(value, from + length - own - EDGE));
  const inWindow = candidates.map(({ x, y }, i) => ({
    // The margin spot is only a margin spot if it needs no sideways nudge.
    x: i === 0 ? x : clamp(x, viewport.x, viewport.width, size.width),
    y: clamp(y, viewport.y, viewport.height, size.height),
  }));
  const clearOf = (rects: Rect[]) =>
    inWindow.find((spot) => fits({ ...spot, ...size }, viewport, rects));
  // Covering some of the passage beats not showing at all; covering the toolbar never does.
  return clearOf([selection, ...obstacles]) ?? clearOf(obstacles) ?? null;
}

/** Inside the viewport, and clear of everything in `rects`. */
function fits(box: Rect, viewport: Rect, rects: Rect[]): boolean {
  return (
    box.x >= viewport.x + EDGE &&
    box.y >= viewport.y + EDGE &&
    box.x + box.width <= viewport.x + viewport.width - EDGE &&
    box.y + box.height <= viewport.y + viewport.height - EDGE &&
    rects.every((r) => !overlaps(box, r))
  );
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

const MARGIN = 8;
const STEP = 40;

/**
 * A spot at the edge of the window, as near halfway down as there is one. It
 * never covers `obstacles`, and covers `avoid` only if it must.
 */
export function placeEdge({ viewport, size, obstacles, avoid = [] }: {
  viewport: Rect;
  size: { width: number; height: number };
  obstacles: Rect[];
  avoid?: Rect[];
}): { x: number; y: number } | null {
  const right = viewport.x + viewport.width - size.width - MARGIN;
  const middle = Math.round(viewport.y + (viewport.height - size.height) / 2);
  const heights = [middle];
  for (let away = STEP; away < viewport.height / 2; away += STEP) heights.push(middle - away, middle + away);
  const spots = [right, viewport.x + MARGIN].flatMap((x) => heights.map((y) => ({ x, y })));
  const clearOf = (rects: Rect[]) => spots.find((spot) => fits({ ...spot, ...size }, viewport, rects));
  return clearOf([...obstacles, ...avoid]) ?? clearOf(obstacles) ?? null;
}

/**
 * Where a card now `height` tall goes, if it may grow to `size`. The spot is
 * chosen for the full size, so that growing never sends it to another side of the
 * passage. Within it, the card keeps as close to the passage as it can.
 */
export function placeGrowing(placement: Placement, height: number): { x: number; y: number } | null {
  const spot = place(placement);
  if (!spot) return null;
  const { selection, size } = placement;
  const lowest = spot.y + size.height - height;
  // Over the passage, it grows upwards from just above it.
  if (spot.y + size.height <= selection.y) return { x: spot.x, y: lowest };
  const beside = spot.x >= selection.x + selection.width || spot.x + size.width <= selection.x;
  const wanted = beside ? selection.y : selection.y + selection.height + GAP;
  return { x: spot.x, y: Math.max(spot.y, Math.min(wanted, lowest)) };
}
