import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PROBLEMS } from '../../src/problems.ts';
import { historyOf, type Turn } from '../../src/thread.ts';

const turn = (over: Partial<Turn>): Turn => ({ id: 't', question: 'Q', answer: 'A', state: 'done', problem: null, ...over });

test('finished questions and answers go back as they were', () => {
  assert.deepEqual(historyOf([turn({}), turn({ question: 'Q2', answer: 'A2' })]), [
    { question: 'Q', answer: 'A' },
    { question: 'Q2', answer: 'A2' },
  ]);
});

test('a part of an answer goes back marked as cut off', () => {
  const cut = 'A\n\n[This answer was cut off here.]';
  assert.deepEqual(historyOf([turn({ state: 'stopped' })]), [{ question: 'Q', answer: cut }]);
  assert.deepEqual(historyOf([turn({ state: 'failed', problem: PROBLEMS.network })]), [{ question: 'Q', answer: cut }]);
});

test('a question with no answer, or a refused one, is left out altogether', () => {
  const turns = [
    turn({ state: 'failed', problem: PROBLEMS.rate, answer: '' }),
    turn({ state: 'stopped', answer: '  \n' }),
    turn({ state: 'failed', problem: PROBLEMS.refusal, answer: 'I will not' }),
    turn({ state: 'waiting', answer: '' }),
    turn({ question: 'kept' }),
  ];
  assert.deepEqual(historyOf(turns), [{ question: 'kept', answer: 'A' }]);
});
