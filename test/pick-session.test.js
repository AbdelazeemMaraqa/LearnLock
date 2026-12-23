// pickSession: optional practice day, and sessions finished ahead of time are skipped.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.LEARNLOCK_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'll-pick-'));
const S = require('../src/main/state');

const cur = {
  id: 'pick-test', title: 'Pick test', phases: [{ phase: 1, name: 'P' }],
  sessions: [
    { id: 'S001', phase: 1, phaseName: 'P', title: 'One', objectives: ['a'], type: 'learn' },
    { id: 'S002', phase: 1, phaseName: 'P', title: 'Two', objectives: ['a'], type: 'practice', practiceKind: 'js' },
    { id: 'S003', phase: 1, phaseName: 'P', title: 'Three', objectives: ['a'], type: 'learn' },
  ],
};

test('setup', () => { S.load(); S.setCurriculum(cur); });

const wed = new Date(2026, 11, 23); // a Wednesday

test('no practice day: roadmap order, completed sessions skipped', () => {
  const st = S.get();
  st.settings.schedule.practiceDay = -1;
  st.progress.completed = {};
  assert.strictEqual(S.pickSession(wed).id, 'S001');
  st.progress.completed.S001 = { date: 'x' };
  assert.strictEqual(S.pickSession(wed).id, 'S002'); // practice in order, not held back
  st.progress.completed.S002 = { date: 'x' };
  assert.strictEqual(S.pickSession(wed).id, 'S003');
});

test('a session done ahead of its day is skipped', () => {
  const st = S.get();
  st.settings.schedule.practiceDay = -1;
  st.progress.completed = { S002: { date: 'x' } }; // learned ahead
  st.progress.incomplete = [];
  assert.strictEqual(S.pickSession(wed).id, 'S001');
  st.progress.completed.S001 = { date: 'x' };
  assert.strictEqual(S.pickSession(wed).id, 'S003');
});

test('practice day on Wednesday prefers practice; other days skip it', () => {
  const st = S.get();
  st.settings.schedule.practiceDay = 3;
  st.progress.completed = {};
  assert.strictEqual(S.pickSession(wed).id, 'S002');
  assert.strictEqual(S.pickSession(new Date(2026, 11, 24)).id, 'S001');
});
