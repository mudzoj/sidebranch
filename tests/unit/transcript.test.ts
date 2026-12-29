import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMemory, describeContext, describeThread, type Message } from '../../src/transcript.ts';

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
  assert.equal(describeThread({ messages: messages(1), total: null }), 'Includes 1 message from when you started this thread.');
  // No advice to scroll: it would change nothing now.
  assert.equal(
    describeThread({ messages: messages(2, 3), total: 3 }),
    'Includes 2 of 3 messages from when you started this thread.',
  );
  assert.equal(describeThread(null), "Doesn't include the chat.");
});
