const test = require('node:test');
const assert = require('node:assert');
const T = require('../src/main/session-timer');

const cfg = { extendStepMin: 10, maxExtensions: 2, maxPauseMin: 15, graceSec: 60 };
const MIN = 60000;

test('remaining counts down from the duration', () => {
  const l = T.create({ slotKey: 'k', sessionId: 'S1', durationMs: 30 * MIN, now: 0 });
  assert.equal(T.remaining(l, 10 * MIN), 20 * MIN);
});

test('pause freezes the clock; resume continues', () => {
  const l = T.create({ slotKey: 'k', sessionId: 'S1', durationMs: 30 * MIN, now: 0 });
  assert.ok(T.pause(l, cfg, 10 * MIN));
  assert.equal(T.remaining(l, 14 * MIN), 20 * MIN);
  assert.equal(T.resume(l, 15 * MIN), 5 * MIN);
  assert.equal(T.remaining(l, 15 * MIN), 20 * MIN);
  assert.equal(T.pauseLeftMs(l, cfg, 15 * MIN), 10 * MIN);
});

test('pause budget auto-resumes at the cap', () => {
  const l = T.create({ slotKey: 'k', sessionId: 'S1', durationMs: 30 * MIN, now: 0 });
  T.pause(l, cfg, 5 * MIN);
  assert.equal(T.step(l, cfg, 19 * MIN), null);
  assert.equal(T.step(l, cfg, 25 * MIN), 'auto-resume');
  assert.equal(l.status, 'running');
  assert.equal(l.pausedTotalMs, 15 * MIN);
  // resumed at minute 20: 25 left at minute 20 -> 20 left at minute 25
  assert.equal(T.remaining(l, 25 * MIN), 20 * MIN);
  assert.equal(T.pause(l, cfg, 26 * MIN), false, 'no pause budget left');
});

test('pause disabled when maxPauseMin is 0', () => {
  const l = T.create({ slotKey: 'k', sessionId: 'S1', durationMs: 30 * MIN, now: 0 });
  assert.equal(T.pause(l, { ...cfg, maxPauseMin: 0 }, 1), false);
});

test('extend adds time and respects the cap', () => {
  const l = T.create({ slotKey: 'k', sessionId: 'S1', durationMs: 30 * MIN, now: 0 });
  assert.ok(T.extend(l, cfg, 5 * MIN));
  assert.equal(T.remaining(l, 5 * MIN), 35 * MIN);
  assert.ok(T.extend(l, cfg, 5 * MIN));
  assert.equal(T.extend(l, cfg, 5 * MIN), false);
  assert.equal(T.extensionsLeft(l, cfg), 0);
  assert.equal(T.extensionsLeft(l, { ...cfg, maxExtensions: 0 }), Infinity);
});

test('time up -> overtime -> extend from now, or grace-over', () => {
  const l = T.create({ slotKey: 'k', sessionId: 'S1', durationMs: 30 * MIN, now: 0 });
  assert.equal(T.step(l, cfg, 30 * MIN), 'expired');
  assert.equal(l.status, 'overtime');
  assert.equal(T.step(l, cfg, 30 * MIN + 30000), null);
  assert.ok(T.extend(l, cfg, 30 * MIN + 30000));
  assert.equal(l.status, 'running');
  assert.equal(T.remaining(l, 30 * MIN + 30000), 10 * MIN);
  assert.equal(T.step(l, cfg, 40 * MIN + 30000), 'expired');
  assert.equal(T.step(l, cfg, 41 * MIN + 30000), 'grace-over');
});

test('nextEventIn', () => {
  const l = T.create({ slotKey: 'k', sessionId: 'S1', durationMs: 30 * MIN, now: 0 });
  assert.equal(T.nextEventIn(l, cfg, 10 * MIN), 20 * MIN);
  T.pause(l, cfg, 10 * MIN);
  assert.equal(T.nextEventIn(l, cfg, 12 * MIN), 13 * MIN);
});
