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

export function place({ selection, reply, obstacles, viewport, size }: Placement): { x: number; y: number } | null {
  if (!overlaps(selection, viewport)) return null;
  const level = Math.round(selection.y + selection.height / 2 - size.height / 2);
  const endX = selection.x + selection.width - size.width;
  const under = (r: Rect) => r.y + r.height + GAP;
  const over = (r: Rect) => r.y - size.height - GAP;
  const candidates = [
    { x: reply.x + reply.width + GAP, y: level },
    ...[selection, ...obstacles].flatMap((r) => [
      { x: endX, y: under(r) },
      { x: endX, y: over(r) },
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
    inWindow.find(
      (spot) =>
        spot.x + size.width <= viewport.x + viewport.width - EDGE &&
        rects.every((r) => !overlaps({ ...spot, ...size }, r)),
    );
  // Covering some of the passage beats not showing at all; covering the toolbar never does.
  return clearOf([selection, ...obstacles]) ?? clearOf(obstacles) ?? null;
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}
