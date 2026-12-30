import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PROBLEMS } from '../../src/problems.ts';
import { interrupted, parseThread, putTurn, recordsOf, withColours } from '../../src/stored.ts';
import type { Thread, Turn } from '../../src/thread.ts';

const turn = (id: string, more: Partial<Turn> = {}): Turn => ({
  id,
  question: `${id}?`,
  answer: `${id}.`,
  state: 'done',
  problem: null,
  ...more,
});

const thread: Thread = {
  id: 'abc',
  chat: '/chat/tomatoes',
  passage: 'slowly in the morning',
  anchor: { position: 2, text: 'slowlyinthemorning', prefix: 'them', suffix: 'so', start: 9 },
  transcript: 'The chat so far',
  context: 'Includes 3 messages from when you started this thread.',
  turns: [turn('a')],
  unsent: 'and',
  unread: true,
  scroll: 40,
  colour: 3,
};

test('a thread comes back as it was saved, its transcript kept apart', () => {
  const records = recordsOf(thread);
  assert.deepEqual(Object.keys(records).sort(), ['thread:abc', 'transcript:abc']);
  assert.ok(!JSON.stringify(records['thread:abc']).includes('The chat so far'));
  const back = parseThread('abc', records['thread:abc'], records['transcript:abc']);
  // How far it was scrolled isn't kept: it opens at its latest answer.
  assert.deepEqual(back, { ...thread, scroll: Number.MAX_SAFE_INTEGER });
});

test('what is malformed, or from a later version, is not read', () => {
  const { 'thread:abc': record, 'transcript:abc': transcript } = recordsOf(thread) as any;
  const bad = [
    null,
    'text',
    {},
    { ...record, v: 2 },
    { ...record, chat: '/new' },
    { ...record, chat: 'https://elsewhere/chat/x' },
    { ...record, passage: '' },
    { ...record, anchor: { ...record.anchor, start: -1 } },
    { ...record, anchor: { ...record.anchor, position: '2' } },
    { ...record, turns: [] },
    { ...record, turns: [{ ...record.turns[0], state: 'sleeping' }] },
    { ...record, turns: [{ ...record.turns[0], question: 7 }] },
    { ...record, turns: [{ ...record.turns[0], problem: { text: 1 } }] },
    { ...record, unsent: null },
  ];
  for (const value of bad) assert.equal(parseThread('abc', value, transcript), null, JSON.stringify(value));
  assert.equal(parseThread('abc', record, undefined), null);
  assert.equal(parseThread('abc', record, { v: 1, text: 4 }), null);
});

test('an answer that nothing is bringing any more was interrupted', () => {
  const turns = [
    turn('a'),
    turn('b', { state: 'answering', answer: 'Part' }),
    turn('c', { state: 'waiting', answer: '' }),
    turn('d', { state: 'answering' }),
  ];
  const back = interrupted(turns, (id) => id === 'd');
  assert.deepEqual(back.map((t) => [t.state, t.problem]), [
    ['done', null],
    ['failed', PROBLEMS.interrupted],
    ['failed', PROBLEMS.interrupted],
    ['answering', null],
  ]);
  assert.equal(back[1]!.answer, 'Part');
  assert.equal(PROBLEMS.interrupted.retry, true);
});

test('a turn is added, updated in place, or put where the one it retries was', () => {
  const turns = [turn('a'), turn('b')];
  const ids = (of: Turn[]) => of.map((t) => `${t.id}:${t.answer}`);
  assert.deepEqual(ids(putTurn(turns, turn('c'))), ['a:a.', 'b:b.', 'c:c.']);
  assert.deepEqual(ids(putTurn(turns, turn('a', { answer: 'more' }))), ['a:more', 'b:b.']);
  assert.deepEqual(ids(putTurn(turns, turn('c'), 'b')), ['a:a.', 'c:c.']);
  // Already replaced, by another tab say: nothing else is taken out.
  assert.deepEqual(ids(putTurn(turns, turn('c'), 'gone')), ['a:a.', 'b:b.', 'c:c.']);
});

test('a thread saved before colours is read, and one with a colour that is not one of ours is not', () => {
  const { 'thread:abc': record, 'transcript:abc': transcript } = recordsOf(thread) as any;
  const { colour, ...old } = record;
  assert.equal(colour, 3);
  assert.equal(parseThread('abc', old, transcript)?.colour, undefined);
  assert.equal(parseThread('abc', old, transcript)?.passage, 'slowly in the morning');
  for (const bad of [-1, 6, 1.5, '1', null]) assert.equal(parseThread('abc', { ...record, colour: bad }, transcript), null, String(bad));
});

test('threads without a colour get ones the others have not taken, and the rest keep theirs', () => {
  const of = (id: string, colour?: number) => ({ ...thread, id, colour });
  const coloured = withColours([of('a'), of('b', 0), of('c'), of('d', 2)]);
  assert.deepEqual(coloured.map((t) => [t.id, t.colour]), [['a', 1], ['b', 0], ['c', 3], ['d', 2]]);
});
