import assert from 'node:assert/strict';
import { test } from 'node:test';
import { anchorAt, findInText } from '../../src/anchor-match.ts';

const reply = 'Waterthemslowlyinthemorningsotherootsdrinkbeforetheheat.';
const at = (text: string, needle: string, nth = 0) => {
  let index = -1;
  for (let i = 0; i <= nth; i++) index = text.indexOf(needle, index + 1);
  return anchorAt(text, index, needle.length, 2);
};

test('a passage is found again where it was', () => {
  const anchor = at(reply, 'slowlyinthemorning');
  assert.equal(anchor.text, 'slowlyinthemorning');
  assert.equal(findInText(reply, anchor), 9);
});

test('it is still found after the message grows, or gains text before it', () => {
  const anchor = at(reply, 'beforetheheat.');
  assert.equal(findInText(`${reply}Thenagainatdusk.`, anchor), reply.indexOf('before'));
  assert.equal(findInText(`Tip:${reply}`, anchor), reply.indexOf('before') + 4);
});

test('of two alike, the one with the same surroundings is found, not the first', () => {
  const text = 'Inspringwaterdaily.Insummerwaterdaily.';
  const second = at(text, 'water', 1);
  assert.equal(findInText(text, second), text.lastIndexOf('water'));
  assert.equal(findInText(`New.${text}`, second), text.lastIndexOf('water') + 4);
});

test('repeats that nothing tells apart are settled only by where they were', () => {
  const text = 'abc'.repeat(40);
  const anchor = at(text, 'abc', 20);
  assert.equal(findInText(text, anchor), 60);
  // Moved, any of them could be it.
  assert.equal(findInText(`x${text}`, anchor), null);
});

test('when unsure, nothing is found', () => {
  const anchor = at(reply, 'slowly');
  assert.equal(findInText('Somethingelseentirely.', anchor), null);
  // The same word in other surroundings is another passage.
  assert.equal(findInText('Itgrowsslowlyinshade.', anchor), null);
  // Cut short at the start of a message, a word alone is not enough to go on.
  assert.equal(findInText('Theyrot.', at('Thesoil', 'The')), null);
});
