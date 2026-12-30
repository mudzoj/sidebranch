import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sectionText } from '../../src/section.ts';

const parts = { heading: '## Watering', before: 'Before it.', own: 'Water slowly.', after: 'After it.', at: 6, follows: null };
const INTRO = "The highlighted passage is in this part of Claude's reply:";

test('gives the heading, the block with the passage and those beside it, in order', () => {
  assert.equal(sectionText(parts), `${INTRO}\n\n## Watering\n\nBefore it.\n\nWater slowly.\n\nAfter it.`);
  assert.equal(sectionText({ ...parts, heading: '', before: '', after: '' }), `${INTRO}\n\nWater slowly.`);
});

test('says which occurrence is meant where the passage repeats in its block', () => {
  assert.ok(sectionText({ ...parts, follows: 'water early, then' }).endsWith('After it.\n\nThe highlighted one comes right after: "water early, then"'));
});

test('keeps within its cap by trimming the blocks beside, at their far ends', () => {
  const text = sectionText({ ...parts, before: `${'b'.repeat(3000)} END`, after: `START ${'a'.repeat(3000)}` });
  assert.ok(text.length < 1650, String(text.length));
  assert.ok(text.includes('## Watering\n\n...bbb'), text);
  assert.ok(text.includes('b END\n\nWater slowly.\n\nSTART a'), text);
  assert.ok(text.endsWith('a...'), text);
  // A short one leaves its room to the other.
  const lopsided = sectionText({ ...parts, after: 'a'.repeat(3000) });
  assert.ok(lopsided.includes('Before it.') && lopsided.length > 1500, lopsided);
});

test("always keeps the passage's own surroundings, around the passage if the block is too long", () => {
  const own = `${'x '.repeat(2000)}THE PASSAGE${' y'.repeat(2000)}`;
  const text = sectionText({ ...parts, own, at: 4000 });
  assert.ok(text.includes('THE PASSAGE'), text);
  assert.ok(text.length < 1650, String(text.length));
  assert.ok(!text.includes('Before it.') && !text.includes('After it.'));
  const atEnd = sectionText({ ...parts, own: `${'x '.repeat(2000)}THE END`, at: 4000 });
  assert.ok(atEnd.includes('THE END'), atEnd);
});
