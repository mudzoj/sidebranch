import assert from 'node:assert/strict';
import { test } from 'node:test';
import { place, type Rect } from '../../src/placement.ts';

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
