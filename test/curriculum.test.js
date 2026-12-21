const test = require('node:test');
const assert = require('node:assert');
const C = require('../src/main/curriculum');

test('bundled curriculum is valid', () => {
  const c = C.normalize(require('../curriculum/curriculum.json'));
  assert.deepEqual(C.validate(c), []);
  assert.equal(c.id, 'bundled-backend');
});

test('normalize fills ids, phase names and splits objective strings', () => {
  const c = C.normalize({ title: 'X', phases: [{ phase: 1, name: 'Basics' }], sessions: [{ title: 'A', objectives: 'one; two', type: 'practice', practiceKind: 'rust' }] });
  assert.equal(c.sessions[0].id, 'S001');
  assert.equal(c.sessions[0].phaseName, 'Basics');
  assert.deepEqual(c.sessions[0].objectives, ['one', 'two']);
  assert.equal(c.sessions[0].practiceKind, 'design');
  assert.deepEqual(C.validate(c), []);
});

test('validate reports problems', () => {
  const errs = C.validate({ sessions: [{ id: 'a', type: 'nope', objectives: [] }, { id: 'a', title: 't', type: 'learn', objectives: ['x'] }] });
  assert.ok(errs.some((e) => /Duplicate/.test(e)));
  assert.ok(errs.some((e) => /missing title/.test(e)));
  assert.ok(errs.some((e) => /type must be/.test(e)));
  assert.deepEqual(C.validate({}), ['Roadmap has no sessions.']);
});
