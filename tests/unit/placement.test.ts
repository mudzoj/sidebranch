import assert from 'node:assert/strict';
import { test } from 'node:test';
import { place, placeAsk, placeEdge, placeGrowing, type Rect } from '../../src/placement.ts';

const viewport = { x: 0, y: 0, width: 1104, height: 1222 };
const reply = { x: 300, y: 7, width: 736, height: 989 };
const selection = { x: 484, y: 720, width: 114, height: 19 };
const size = { width: 56, height: 28 };

test('sits in the margin right of the reply, level with the selection', () => {
  const spot = place({ selection, reply, obstacles: [], viewport, size });
  assert.deepEqual(spot, { x: 1040, y: 716 });
});

test('with no room in the margin, takes a free spot near the selection', () => {
  const narrow = { x: 0, y: 0, width: 1060, height: 1222 };
  const spot = place({ selection, reply, obstacles: [], viewport: narrow, size });
  // Just below the selection, ending where it ends.
  assert.deepEqual(spot, { x: 542, y: 743 });
});

const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test('never overlaps a toolbar, wherever the toolbar is', () => {
  const narrow = { x: 0, y: 0, width: 1060, height: 1222 };
  const below = { x: 500, y: 747, width: 201, height: 36 };
  const spot = place({ selection, reply, obstacles: [below], viewport: narrow, size });
  assert.ok(spot);
  const placed = { ...spot, ...size };
  assert.ok(!overlaps(placed, below), 'overlaps the toolbar');
  assert.ok(!overlaps(placed, selection), 'covers the selection');
});

test('stays within the window at its edges', () => {
  const small = { x: 0, y: 0, width: 400, height: 300 };
  const corner = { x: 2, y: 280, width: 20, height: 19 };
  const column = { x: 0, y: 0, width: 400, height: 300 };
  const spot = place({ selection: corner, reply: column, obstacles: [], viewport: small, size });
  assert.ok(spot);
  assert.ok(spot.x >= 4 && spot.x + size.width <= 396, `x ${spot.x}`);
  assert.ok(spot.y >= 4 && spot.y + size.height <= 296, `y ${spot.y}`);
  assert.ok(!overlaps({ ...spot, ...size }, corner), 'covers the selection');
});

test('goes away when the passage is scrolled out of view', () => {
  for (const y of [-40, 1230]) {
    const spot = place({ selection: { ...selection, y }, reply, obstacles: [], viewport, size });
    assert.equal(spot, null);
  }
});

test('a card too big to sit clear of the passage still shows, clear of the toolbar', () => {
  const window = { x: 0, y: 0, width: 700, height: 300 };
  const tall = { x: 100, y: 60, width: 400, height: 200 };
  const toolbar = { x: 200, y: 16, width: 201, height: 36 };
  const card = { width: 320, height: 220 };
  const spot = place({ selection: tall, reply: { x: 80, y: 0, width: 600, height: 300 }, obstacles: [toolbar], viewport: window, size: card });
  assert.ok(spot);
  assert.ok(!overlaps({ ...spot, ...card }, toolbar), 'overlaps the toolbar');
  assert.ok(spot.x >= 4 && spot.x + card.width <= 696 && spot.y >= 4 && spot.y + card.height <= 296);
});

test('never offers a spot that runs off any side of the viewport', () => {
  const area = { x: 232, y: 0, width: 318, height: 300 };
  const passage = { x: 300, y: 100, width: 100, height: 20 };
  const column = { x: 248, y: 0, width: 286, height: 300 };
  for (const oversized of [{ width: 320, height: 200 }, { width: 200, height: 320 }]) {
    assert.equal(place({ selection: passage, reply: column, obstacles: [], viewport: area, size: oversized }), null);
  }
});

test('does not use the margin when the reply is scrolled off to the left', () => {
  const scrolled = { x: -700, y: 7, width: 736, height: 989 };
  const partly = place({ selection: { ...selection, x: 120 }, reply: scrolled, obstacles: [], viewport: { ...viewport, x: 100 }, size });
  assert.ok(partly);
  assert.ok(partly.x >= 104, `x ${partly.x}`);
});

for (const [name, area, passage, toolbar] of [
  ['a passage on one line', { x: 0, y: 0, width: 700, height: 600 }, { x: 100, y: 324, width: 300, height: 24 }, { x: 116, y: 280, width: 201, height: 36 }],
  ['a tall passage', { x: 232, y: 0, width: 700, height: 600 }, { x: 300, y: 200, width: 500, height: 200 }, { x: 400, y: 260, width: 201, height: 36 }],
] as const) {
  test(`finds the free space beside the toolbar, for ${name}`, () => {
    const card = { width: 320, height: 360 };
    const spot = place({ selection: passage, reply: area, obstacles: [toolbar], viewport: area, size: card });
    assert.ok(spot, 'nowhere found');
    assert.ok(!overlaps({ ...spot, ...card }, toolbar), 'overlaps the toolbar');
  });
}

const claudes = { x: 500, y: 676, width: 201, height: 36 };

test("Ask goes right of Claude's toolbar, on its line", () => {
  assert.deepEqual(placeAsk({ selection, obstacles: [claudes], viewport, size }), { x: 705, y: 680 });
});

test("Ask goes left of Claude's toolbar when there is no room on its right", () => {
  const narrow = { ...viewport, width: 740 };
  assert.deepEqual(placeAsk({ selection, obstacles: [claudes], viewport: narrow, size }), { x: 440, y: 680 });
});

test('Ask ignores toolbars elsewhere on the page', () => {
  const elsewhere = { x: 300, y: 1100, width: 201, height: 36 };
  assert.deepEqual(placeAsk({ selection, obstacles: [elsewhere], viewport, size }), { x: 542, y: 743 });
});

const window = { x: 0, y: 0, width: 1000, height: 800 };
const pill = { width: 120, height: 32 };

test('the side threads button sits at the right edge, halfway down', () => {
  assert.deepEqual(placeEdge({ viewport: window, size: pill, obstacles: [] }), { x: 872, y: 384 });
});

test('it moves along the edge past whatever is there, and to the left edge if it must', () => {
  const middle = { x: 850, y: 300, width: 150, height: 150 };
  const moved = placeEdge({ viewport: window, size: pill, obstacles: [middle] })!;
  assert.equal(moved.x, 872);
  assert.equal(overlaps({ ...moved, ...pill }, middle), false);
  const right = { x: 850, y: 0, width: 150, height: 800 };
  assert.deepEqual(placeEdge({ viewport: window, size: pill, obstacles: [right] }), { x: 8, y: 384 });
});

test('it keeps off what it would rather not cover, but covers that before hiding', () => {
  const soft = { x: 700, y: 0, width: 300, height: 800 };
  assert.deepEqual(placeEdge({ viewport: window, size: pill, obstacles: [], avoid: [soft] }), { x: 8, y: 384 });
  assert.deepEqual(placeEdge({ viewport: window, size: pill, obstacles: [], avoid: [window] }), { x: 872, y: 384 });
});

test('with nowhere clear of the controls, it has no place', () => {
  assert.equal(placeEdge({ viewport: window, size: pill, obstacles: [window] }), null);
});

const full = { width: 440, height: 520 };
/** A column too wide to leave a margin for the card. */
const column = { x: 232, y: 0, width: 868, height: 1222 };
const growing = (selection: Rect, height: number, within = viewport) =>
  placeGrowing({ selection, reply: column, obstacles: [], viewport: within, size: full }, height);

test('a growing card under its passage keeps its top where it is', () => {
  const high = { x: 500, y: 100, width: 100, height: 20 };
  for (const height of [150, 520]) assert.deepEqual(growing(high, height), { x: 160, y: 124 });
});

test('a growing card with no room under its passage goes over it, and grows upwards', () => {
  const low = { x: 700, y: 900, width: 100, height: 20 };
  assert.deepEqual(growing(low, 150), { x: 360, y: 746 });
  assert.deepEqual(growing(low, 520), { x: 360, y: 376 });
});

test('a growing card beside its passage starts level with it, and moves up only as it must', () => {
  const wide = { x: 0, y: 0, width: 1104, height: 600 };
  const passage = { x: 300, y: 300, width: 100, height: 20 };
  const narrow = { x: 232, y: 0, width: 300, height: 600 };
  const at = (height: number) =>
    placeGrowing({ selection: passage, reply: narrow, obstacles: [], viewport: wide, size: full }, height);
  assert.deepEqual(at(150), { x: 536, y: 300 });
  assert.deepEqual(at(520), { x: 536, y: 50 });
});

test('a growing card goes away with its passage, like any other', () => {
  assert.equal(growing({ x: 500, y: -40, width: 100, height: 20 }, 150), null);
});
