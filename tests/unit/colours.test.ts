import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chooseColour } from '../../src/colours.ts';

test('a new thread takes the lowest colour no other thread in the chat has', () => {
  assert.equal(chooseColour([]), 0);
  assert.equal(chooseColour([0, 1]), 2);
  // One freed by a delete is taken again.
  assert.equal(chooseColour([0, 2]), 1);
});

test('once all six are taken, they come round again in turn', () => {
  const all = [0, 1, 2, 3, 4, 5];
  assert.equal(chooseColour(all), 0);
  assert.equal(chooseColour([...all, 0]), 1);
  assert.equal(chooseColour([...all, ...all]), 0);
});
