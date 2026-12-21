const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const fs = require('fs');
const path = require('path');
process.env.LEARNLOCK_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'll-test-'));
const S = require('../src/main/state');
const tutor = require('../src/main/tutor');

const setQuiz = (count, types) => { S.get().settings.quiz.count = count; S.get().settings.quiz.types = types; };

test('MCQ only', () => {
  setQuiz(5, { mcq: true });
  assert.deepEqual(tutor.quizMix(), { count: 5, mix: { mcq: 5 } });
});
test('mixed: about a third open questions', () => {
  setQuiz(6, { mcq: true, tf: true, short: true });
  assert.deepEqual(tutor.quizMix().mix, { mcq: 2, tf: 2, short: 2 });
  setQuiz(5, { mcq: true, code: true });
  assert.deepEqual(tutor.quizMix().mix, { mcq: 4, code: 1 });
});
test('nothing selected falls back to MCQ', () => {
  setQuiz(3, {});
  assert.deepEqual(tutor.quizMix().mix, { mcq: 3 });
});
test('v1 settings migrate', () => {
  const raw = S.migrateV1({ settings: { days: [1, 2, 3], startTime: '17:30', durationMin: 30, passPercent: 80, masterHash: 'x:y', model: 'opus' } });
  assert.equal(raw.settings.schedule.deadline, '17:30');
  assert.equal(raw.settings.quiz.passPercent, 80);
  assert.equal(raw.settings.ai.model, 'opus');
  assert.equal(raw.setupDone, true);
});
test('v1 active lock migrates to the timer shape', () => {
  const T = require('../src/main/session-timer');
  const L = S.migrateLock({ slotKey: 'd@base', sessionId: 'S1', startedAt: 1000, endsAt: 1000 + 1800000, passed: true, bestScore: 80 });
  assert.equal(T.remaining(L, 1000), 1800000);
  assert.equal(L.passed, true);
});
