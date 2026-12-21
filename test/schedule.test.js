const test = require('node:test');
const assert = require('node:assert');
const Sch = require('../src/main/schedule');

// 2026-12-21 is a Monday (getDay 1)
const ctx = (over = {}) => ({ schedule: { days: [6, 0, 1, 2, 3], practiceDay: 3, windowStart: '09:00', deadline: '18:00', reminderMin: 15 }, days: {}, makeups: {}, installedAt: null, ...over });
const seen = () => ({ prepared: new Set(), ready: new Set(), reminded: new Set() });
const at = (hhmm, date = '2026-12-21') => Sch.atTime(date, hhmm);
const types = (a) => a.map((x) => x.type);

test('no slot on a non-learning day', () => {
  assert.deepEqual(Sch.slotsFor('2026-12-24', ctx()), []); // Thursday
});

test('before the window: only prepare (1h ahead)', () => {
  assert.deepEqual(types(Sch.actions(at('07:00'), ctx(), seen())), []);
  assert.deepEqual(types(Sch.actions(at('08:10'), ctx(), seen())), ['prepare']);
});

test('inside the window: ready notification, reminder, then lock at deadline', () => {
  assert.deepEqual(types(Sch.actions(at('12:30'), ctx(), seen())), ['prepare', 'ready']);
  const s = seen(); s.prepared.add('2026-12-21@day'); s.ready.add('2026-12-21@day');
  assert.deepEqual(types(Sch.actions(at('17:50'), ctx(), s)), ['remind']);
  assert.deepEqual(types(Sch.actions(at('18:00'), ctx(), s)), ['lock']);
  assert.deepEqual(types(Sch.actions(at('21:00'), ctx(), s)), ['lock'], 'catch up later the same day');
});

test('a started/finished day is handled', () => {
  const c = ctx({ days: { '2026-12-21@day': { status: 'passed' } } });
  assert.deepEqual(Sch.actions(at('18:30'), c, seen()), []);
  assert.equal(Sch.openSlotToday(at('10:00'), c), null);
});

test('v1 "@base" history counts for today', () => {
  const c = ctx({ days: { '2026-12-21@base': { status: 'passed' } } });
  assert.equal(Sch.openSlotToday(at('10:00'), c), null);
});

test('rescheduled deadline (make-up) locks at the new time', () => {
  const c = ctx({ days: { '2026-12-21@day': { status: 'rescheduled' } }, makeups: { '2026-12-21': [{ id: 'mk1', time: '21:00' }] } });
  const s = seen(); s.prepared.add('2026-12-21@mk1'); s.ready.add('2026-12-21@mk1');
  assert.deepEqual(types(Sch.actions(at('18:30'), c, s)), []);
  assert.deepEqual(types(Sch.actions(at('21:00'), c, s)), ['lock']);
  assert.equal(Sch.openSlotToday(at('19:00'), c).key, '2026-12-21@mk1');
});

test('slots before installation are not caught up', () => {
  const c = ctx({ installedAt: at('19:00').getTime() });
  assert.deepEqual(Sch.actions(at('20:00'), c, seen()), []);
});

test('nearDeadline blocks schedule edits in the last hour', () => {
  assert.equal(Sch.nearDeadline(at('17:10'), ctx()), true);
  assert.equal(Sch.nearDeadline(at('12:00'), ctx()), false);
});
