import assert from 'node:assert/strict';
import { test } from 'node:test';
import { problemFrom } from '../../src/problems.ts';

test('a key Anthropic rejects points to settings, with nothing to retry', () => {
  assert.deepEqual(problemFrom({ status: 401, type: 'authentication_error' }), {
    text: "Anthropic didn't accept your API key. Check it in settings.",
    retry: false,
    settings: true,
  });
});

const text = (failure: Parameters<typeof problemFrom>[0]) => problemFrom(failure).text;

test('running out of credits is told apart, however the API says it', () => {
  const credits = 'Your API account is out of credits, or at its spending limit. Add credits at platform.claude.com, then retry.';
  assert.equal(text({ status: 402, type: 'billing_error' }), credits);
  assert.equal(text({ status: 400, type: 'invalid_request_error', message: 'Your credit balance is too low to access the API.' }), credits);
  assert.equal(text({ status: 429, type: 'rate_limit_error', code: 'enforced_spend_limit_reached' }), credits);
  assert.equal(problemFrom({ status: 402 }).retry, true);
});

test('rate limits, overload, server faults and a lost network can be retried', () => {
  assert.equal(text({ status: 429, type: 'rate_limit_error' }), 'Too many requests for your API key just now. Wait a moment, then retry.');
  const busy = 'Claude is overloaded just now. Wait a moment, then retry.';
  assert.equal(text({ status: 529, type: 'overloaded_error' }), busy);
  // An error in the middle of a stream has no status.
  assert.equal(text({ type: 'overloaded_error' }), busy);
  assert.equal(text({ status: 500, type: 'api_error' }), 'Anthropic had a problem answering. Retry in a moment.');
  assert.equal(text({ network: true }), "Couldn't reach Anthropic. Check your connection, then retry.");
  for (const failure of [{ status: 429 }, { status: 529 }, { status: 500 }, { network: true }]) {
    assert.equal(problemFrom(failure).retry, true);
  }
});

test('a chat too long for the model says so, and that nothing was trimmed', () => {
  const long = 'This chat is too long for this model, and Sidebranch never trims it. Use "Open in new chat" instead.';
  assert.equal(text({ status: 400, type: 'invalid_request_error', message: 'prompt is too long: 1200000 tokens > 1000000 maximum' }), long);
  assert.equal(text({ status: 413, type: 'request_too_large' }), long);
});

test('what a key or account is not allowed to do points where it can be fixed', () => {
  assert.equal(
    text({ status: 401, type: 'authentication_error', message: 'CORS requests are not allowed for this Organization because of its settings' }),
    "Your Anthropic organisation doesn't allow requests from a browser. Use a key from another organisation or workspace.",
  );
  assert.equal(text({ status: 403, type: 'permission_error' }), "Your API key isn't allowed to do this. Check its workspace at platform.claude.com.");
  assert.equal(text({ status: 404, type: 'not_found_error' }), "Your API key can't use this model. Choose another in settings.");
  assert.equal(problemFrom({ status: 404 }).settings, true);
});

test('anything else admits it, without repeating what the API said', () => {
  const problem = problemFrom({ status: 400, type: 'invalid_request_error', message: 'messages.0: SECRET CHAT' });
  assert.equal(problem.text, "Anthropic couldn't take this request. Retry, or use \"Open in new chat\".");
  assert.equal(problem.retry, true);
});

test('a spending limit you set yourself arrives as a bad request, and is told apart', () => {
  const failure = { status: 400, type: 'invalid_request_error', message: 'You have reached your specified API usage limits.' };
  assert.match(text(failure), /spending limit/);
});
