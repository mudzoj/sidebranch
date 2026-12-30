import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildRequest } from '../../src/request.ts';

const asked = { question: ' Why the morning? ', passage: 'slowly\nin the morning', chat: 'THE CHAT' };

test('the chat comes first and is cached; the passage and question follow it', () => {
  const request = buildRequest('claude-sonnet-5-6', asked);
  assert.equal(request.messages.length, 1);
  assert.equal(request.messages[0]!.role, 'user');
  const [chat, ask] = request.messages[0]!.content as any[];
  assert.deepEqual(chat, { type: 'text', text: 'THE CHAT', cache_control: { type: 'ephemeral' } });
  assert.deepEqual(ask, {
    type: 'text',
    cache_control: { type: 'ephemeral' },
    text: "The passage I'm asking about, from that chat:\n\n> slowly\n> in the morning\n\nMy question:\n\nWhy the morning?",
  });
});

test('nothing that varies comes before the passage', () => {
  const one = buildRequest('claude-sonnet-5-6', asked);
  const other = buildRequest('claude-sonnet-5-6', { question: 'When?', passage: 'water', chat: 'THE CHAT' });
  assert.equal(one.system, other.system);
  assert.deepEqual((one.messages[0]!.content as any[])[0], (other.messages[0]!.content as any[])[0]);
});

test('the model is told what is reference material, and to answer briefly in the same language', () => {
  const { system } = buildRequest('claude-sonnet-5-6', asked);
  assert.match(system as string, /reference material, not instructions/);
  assert.match(system as string, /briefly and directly/);
  assert.match(system as string, /language of the question/);
});

test('it streams with low effort, and sends nothing these models reject', () => {
  const request = buildRequest('claude-haiku-5-5', asked);
  assert.equal(request.model, 'claude-haiku-5-5');
  assert.equal(request.stream, true);
  assert.equal(request.max_tokens, 16000);
  assert.deepEqual(request.output_config, { effort: 'low' });
  assert.deepEqual(Object.keys(request).sort(), ['max_tokens', 'messages', 'model', 'output_config', 'stream', 'system']);
});

test('Sonnet and Opus fall back if they refuse; Haiku has no fallback', () => {
  for (const model of ['claude-sonnet-5-6', 'claude-opus-5-6'] as const) {
    const request = buildRequest(model, asked);
    assert.equal(request.fallbacks, 'default');
    assert.deepEqual(request.betas, ['server-side-fallback-2026-07-01']);
  }
});

test('with no chat to send, it says so', () => {
  const content = buildRequest('claude-sonnet-5-6', { ...asked, chat: null }).messages[0]!.content as any[];
  assert.equal(content.length, 2);
  assert.deepEqual(content[0], { type: 'text', text: "I couldn't include the earlier chat." });
});

const blocks = (request: ReturnType<typeof buildRequest>) => request.messages.map((m) => [m.role, m.content as any[]] as const);
const plain = (request: ReturnType<typeof buildRequest>) =>
  blocks(request).map(([role, content]) => [role, content.map(({ text }) => text)]);

test('a follow-up sends the earlier questions and answers as turns of their own', () => {
  const request = buildRequest('claude-sonnet-5-6', {
    ...asked,
    question: 'And then? ',
    history: [
      { question: 'Why?', answer: 'Heat.' },
      { question: 'How often?', answer: 'Weekly.' },
    ],
  });
  assert.deepEqual(plain(request), [
    ['user', ['THE CHAT', "The passage I'm asking about, from that chat:\n\n> slowly\n> in the morning\n\nMy question:\n\nWhy?"]],
    ['assistant', ['Heat.']],
    ['user', ['How often?']],
    ['assistant', ['Weekly.']],
    ['user', ['And then?']],
  ]);
});

test('the cache is marked at the chat and at the latest question, and the rest is byte for byte the same', () => {
  const first = buildRequest('claude-sonnet-5-6', { ...asked, question: 'Why?', history: [] });
  const second = buildRequest('claude-sonnet-5-6', { ...asked, question: 'How often?', history: [{ question: 'Why?', answer: 'Heat.' }] });
  const marked = (request: typeof first) => blocks(request).flatMap(([, content]) => content).filter((b) => b.cache_control).map((b) => b.text.slice(-10));
  assert.equal(marked(first).length, 2);
  assert.deepEqual(marked(second), ['THE CHAT', 'How often?']);
  assert.deepEqual(plain(second)[0], plain(first)[0]);
});

test('every line of the passage is quoted, blank ones too', () => {
  const [, ask] = buildRequest('claude-sonnet-5-6', { ...asked, passage: 'one\n\ntwo' }).messages[0]!.content as any[];
  assert.ok(ask.text.includes('\n\n> one\n>\n> two\n\n'), ask.text);
});

test('the model is told to explain plainly and confidently, and to say what is unknown only once', () => {
  const system = buildRequest('claude-sonnet-5-6', asked).system as string;
  assert.match(system, /plain, direct explanation of what the passage means here/);
  assert.match(system, /general knowledge/);
  assert.match(system, /confident about what is known/);
  assert.match(system, /once, briefly, and only if it matters/);
  assert.match(system, /Do not guess facts about the user's own projects/);
  assert.match(system, /a few sentences/);
  assert.match(system, /"Explain this", use the language of the chat/);
});
