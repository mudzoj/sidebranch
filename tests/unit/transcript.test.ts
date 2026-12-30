import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chooseMessages, createMemory, describeContext, describeThread, type Message } from '../../src/transcript.ts';

const messages = (...positions: number[]): Message[] =>
  positions.map((position) => ({
    position,
    role: position % 2 ? 'user' : 'assistant',
    text: `message ${position}`,
    streaming: false,
    omitted: [],
  }));

test('says how many messages are included when none are missing', () => {
  assert.equal(describeContext({ messages: messages(1, 2, 3), total: 3 }), 'Includes 3 messages, text only');
});

test('counts one message in the singular', () => {
  assert.equal(describeContext({ messages: messages(1), total: 1 }), 'Includes 1 message, text only');
});

test('with earlier messages missing, says how many and to scroll up', () => {
  assert.equal(
    describeContext({ messages: messages(29, 30, 31, 32), total: 32 }),
    'Includes 4 of 32 messages. Scroll up to include more.',
  );
});

test('with only later messages missing, says to scroll down', () => {
  assert.equal(
    describeContext({ messages: messages(1, 2), total: 5 }),
    'Includes 2 of 5 messages. Scroll down to include more.',
  );
});

test('with messages missing elsewhere, says to scroll through the chat', () => {
  assert.equal(
    describeContext({ messages: messages(1, 4), total: 4 }),
    'Includes 2 of 4 messages. Scroll through the chat to include more.',
  );
});

test('without a total, claims only what has been loaded', () => {
  assert.equal(
    describeContext({ messages: messages(1, 2), total: null }),
    'Includes the 2 messages loaded so far, text only',
  );
  assert.equal(describeContext({ messages: messages(1), total: null }), 'Includes the message loaded so far, text only');
});

test('with nothing read, does not claim to include anything', () => {
  assert.equal(describeContext({ messages: [], total: null }), 'No messages from this chat could be read.');
});

test('says when images or files are left out', () => {
  const [first, second] = messages(1, 2);
  second!.omitted = ['image'];
  assert.equal(
    describeContext({ messages: [first!, second!], total: 2 }),
    "Includes 2 messages, text only. Images and files aren't included.",
  );
  assert.equal(
    describeContext({ messages: [second!], total: 2 }),
    "Includes 1 of 2 messages. Scroll up to include more. Images and files aren't included.",
  );
});

test('remembers messages seen earlier, in order, and updates those seen again', () => {
  const memory = createMemory();
  memory.add(messages(3, 4), 4);
  memory.add([{ ...messages(3)[0]!, text: 'edited' }, ...messages(1)], 4);
  const { messages: held, total } = memory.transcript();
  assert.deepEqual(held.map((m) => [m.position, m.text]), [[1, 'message 1'], [3, 'edited'], [4, 'message 4']]);
  assert.equal(total, 4);
});

test('drops messages past the count once the chat gets shorter', () => {
  const memory = createMemory();
  memory.add(messages(1, 2, 3, 4, 5, 6), 6);
  memory.add(messages(3), 3);
  assert.deepEqual(memory.transcript().messages.map((m) => m.position), [1, 2, 3]);
});

test('keeps the last count when nothing on screen gives one', () => {
  const memory = createMemory();
  memory.add(messages(1), 4);
  memory.add([], null);
  assert.equal(memory.transcript().total, 4);
});

test('without a total, gaps between positions are still reported', () => {
  assert.equal(
    describeContext({ messages: messages(1, 3), total: null }),
    'Includes 2 messages. Some are missing. Scroll through the chat to include more.',
  );
  assert.equal(
    describeContext({ messages: messages(3, 4), total: null }),
    'Includes 2 messages. Some are missing. Scroll up to include more.',
  );
});

test('with nothing read of a chat of known length, says to scroll through it', () => {
  assert.equal(
    describeContext({ messages: [], total: 4 }),
    'Includes 0 of 4 messages. Scroll through the chat to include more.',
  );
});

test('a thread says it keeps the chat as it was when it started', () => {
  assert.equal(describeThread({ messages: messages(1, 2, 3), total: 3 }), 'Includes 3 messages from when you started this thread.');
  assert.equal(
    describeThread({ messages: messages(1), total: null }),
    'Includes the message loaded when you started this thread. There may be more.',
  );
  // No advice to scroll: it would change nothing now.
  assert.equal(
    describeThread({ messages: messages(2, 3), total: 3 }),
    'Includes 2 of 3 messages from when you started this thread.',
  );
  assert.equal(describeThread(null), "Doesn't include the chat.");
});

/** Messages of about 10,000 characters each, so that fewer than six fit the budget. */
const long = (...positions: number[]): Message[] => messages(...positions).map((m) => ({ ...m, text: 'x'.repeat(10_000) }));
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
const sized = (position: number, size: number): Message => ({ ...messages(position)[0]!, text: 'x'.repeat(size) });
const chosen = (held: Message[], at: number | null) => chooseMessages(held, at).map((m) => m.position);

test('a chat that fits the budget is sent whole', () => {
  assert.deepEqual(chosen(messages(...upTo(40)), 8), upTo(40));
  assert.deepEqual(chosen(long(1, 2, 3, 4, 5), 2), [1, 2, 3, 4, 5]);
});

test('a long chat keeps the passage and the question before it, the first message, then the nearest', () => {
  assert.deepEqual(chosen(long(...upTo(30)), 20), [1, 18, 19, 20, 21]);
  // At either end, what is nearest is all on one side.
  assert.deepEqual(chosen(long(...upTo(30)), 30), [1, 27, 28, 29, 30]);
  assert.deepEqual(chosen(long(...upTo(30)), 2), [1, 2, 3, 4, 5]);
});

test('the message with the passage and the question before it go whole, however long', () => {
  const held = [sized(1, 100), sized(2, 100), sized(3, 80_000), sized(4, 70_000), sized(5, 100)];
  assert.deepEqual(chosen(held, 4), [3, 4]);
});

test('nearer messages that do not fit end that side, and the first is left out if it is too long', () => {
  const held = [sized(1, 90_000), sized(2, 100), sized(3, 90_000), sized(4, 100), sized(5, 100), sized(6, 100)];
  assert.deepEqual(chosen(held, 6), [4, 5, 6]);
});

test('without knowing where the passage is, the end of the chat is kept', () => {
  assert.deepEqual(chosen(long(...upTo(30)), null), [1, 27, 28, 29, 30]);
});

test('says when messages are left out for length, which scrolling would not change', () => {
  assert.equal(
    describeContext({ messages: long(...upTo(60)), total: 60 }, 30),
    'Includes the first message and the 4 nearest your highlight, of 60.',
  );
  // Where the first message is among the nearest, there is nothing to single out.
  assert.equal(describeContext({ messages: long(...upTo(60)), total: 60 }, 2), 'Includes the 5 messages nearest your highlight, of 60.');
});

test('tells messages left out for length apart from those not loaded yet', () => {
  assert.equal(
    describeContext({ messages: long(...upTo(30).map((n) => n + 30)), total: 60 }, 32),
    'Includes the 5 messages nearest your highlight, of 60. Others are left out for length, and 30 haven\'t loaded (scroll up).',
  );
  assert.equal(
    describeContext({ messages: long(...upTo(30)), total: null }, 2),
    'Includes the 5 messages nearest your highlight, of 30 loaded so far.',
  );
});

test("a thread's line says what was left out, and does not imply that an unknown total was all of it", () => {
  assert.equal(
    describeThread({ messages: long(...upTo(60)), total: 60 }, 2),
    'Includes the 5 messages nearest your highlight, of 60, from when you started this thread.',
  );
  assert.equal(
    describeThread({ messages: long(...upTo(30)), total: 60 }, 30),
    'Includes the first message and the 4 nearest your highlight, of 60, from when you started this thread. Some are left out for length, and 30 had not loaded.',
  );
  assert.equal(
    describeThread({ messages: long(...upTo(30)), total: null }, 2),
    'Includes the 5 messages nearest your highlight, of the 30 loaded when you started this thread. There may be more.',
  );
  assert.equal(
    describeThread({ messages: messages(1, 2, 3), total: null }),
    'Includes the 3 messages loaded when you started this thread. There may be more.',
  );
});
