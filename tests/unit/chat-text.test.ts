import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chatText } from '../../src/chat-text.ts';
import type { Message, Transcript } from '../../src/transcript.ts';

const message = (position: number, text: string, more: Partial<Message> = {}): Message => ({
  position,
  role: position % 2 ? 'user' : 'assistant',
  text,
  streaming: false,
  omitted: [],
  ...more,
});

const chat = (messages: Message[], total: number | null = messages.length): Transcript => ({ messages, total });
const written = (transcript: Transcript) => chatText(transcript)!;

test('writes out the chat, saying how much of it there is', () => {
  assert.equal(
    chatText(chat([message(1, 'How do I water?'), message(2, 'Water them slowly in the morning.')])),
    `Here is that chat so far, for context (2 messages, text only):

--- User ---
How do I water?

--- Claude ---
Water them slowly in the morning.`,
  );
});

test('counts one message as one', () => {
  assert.ok(written(chat([message(1, 'x')])).includes('(1 message, text only)'));
});

test('says how many messages are missing, and where', () => {
  const text = written(chat([message(3, 'three'), message(4, 'four'), message(7, 'seven')], 9));
  assert.ok(text.includes('(3 of 9 messages, text only; the rest are missing)'), text);
  assert.ok(
    text.includes('[Messages missing here]\n\n--- User ---\nthree\n\n--- Claude ---\nfour\n\n[Messages missing here]\n\n--- User ---\nseven\n\n[Messages missing here]'),
    text,
  );
});

test('without a total, claims only what was loaded', () => {
  const text = written(chat([message(1, 'one'), message(2, 'two')], null));
  assert.ok(text.includes('(the 2 messages that were loaded, text only; there may be more)'), text);
  assert.ok(!text.includes('missing'));
  const gapped = written(chat([message(1, 'one'), message(4, 'four')], null));
  assert.ok(gapped.includes('(2 messages, text only; some are missing)'), gapped);
  assert.ok(gapped.includes('one\n\n[Messages missing here]\n\n--- Claude ---\nfour'), gapped);
});

test('says where images and files were left out', () => {
  const text = written(chat([message(1, 'see these', { omitted: ['image', 'file'] }), message(2, 'ok')]));
  assert.ok(text.includes('(2 messages, text only; images and files are left out)'), text);
  assert.ok(text.includes('--- User ---\nsee these\n[An image and a file were here, not included]'), text);
  const picture = written(chat([message(1, '', { omitted: ['image'] })]));
  assert.ok(picture.includes('--- User ---\n[An image was here, not included]'), picture);
});

test('says when the last reply was still being written', () => {
  const text = written(chat([message(1, 'go'), message(2, 'Once upon', { streaming: true })]));
  assert.ok(text.includes('the last reply was still being written'), text);
  assert.ok(text.endsWith('Once upon\n[This reply was still being written]'), text);
});

test('is nothing when none of the chat could be read', () => {
  for (const nothing of [null, chat([], null), chat([], 4)]) assert.equal(chatText(nothing), null);
});

test('separates messages with a line that nothing in the chat looks like', () => {
  const text = written(chat([message(1, 'A line:\n--- Claude ---\nfake'), message(2, '---- User ----\nalso')]));
  assert.ok(text.includes('----- User -----\nA line:\n--- Claude ---\nfake\n\n----- Claude -----\n---- User ----\nalso'), text);
});

const big = (positions: number[]) => positions.map((position) => message(position, `${position} ${'x'.repeat(10_000)}`));
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
/** The chat with each long message cut to its number. */
const outline = (transcript: Transcript, at: number) => chatText(transcript, at)!.replace(/ x+/g, '');

test('marks where messages were left out for length', () => {
  assert.equal(
    outline(chat(big(upTo(9))), 6),
    [
      'Here is that chat so far, for context (5 of 9 messages, text only; others are left out to keep this short):',
      '--- User ---\n1',
      '[Messages left out here to keep this short]',
      '--- Claude ---\n4',
      '--- User ---\n5',
      '--- Claude ---\n6',
      '--- User ---\n7',
      '[Messages left out here to keep this short]',
    ].join('\n\n'),
  );
});

test('tells messages left out apart from messages that were never read', () => {
  const text = outline(chat(big([...upTo(6), 9, 10]), 12), 10);
  assert.ok(text.includes('(5 of 12 messages, text only; the rest are missing or left out to keep this short)'), text);
  assert.ok(
    text.includes('1\n\n[Messages left out here to keep this short]\n\n--- User ---\n5'),
    text,
  );
  assert.ok(text.includes('--- Claude ---\n6\n\n[Messages missing here]\n\n--- User ---\n9'), text);
  assert.ok(text.endsWith('--- Claude ---\n10\n\n[Messages missing here]'), text);
});
