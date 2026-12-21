const test = require('node:test');
const assert = require('node:assert');
const { extractJson, simplifySchema, dropNulls } = require('../src/main/ai/json');

test('extractJson handles plain, fenced and wrapped JSON', () => {
  assert.deepEqual(extractJson('{"a":1}'), { a: 1 });
  assert.deepEqual(extractJson('Here:\n```json\n{"a":2}\n```'), { a: 2 });
  assert.deepEqual(extractJson('Sure! {"a":3} hope that helps'), { a: 3 });
  assert.throws(() => extractJson('no json here'));
});

test('strict schema makes all properties required and optional ones nullable', () => {
  const s = simplifySchema({ type: 'object', properties: { a: { type: 'string' }, b: { type: 'integer' } }, required: ['a'] }, { strict: true });
  assert.deepEqual(s.required, ['a', 'b']);
  assert.deepEqual(s.properties.b.type, ['integer', 'null']);
  assert.equal(s.additionalProperties, false);
  assert.deepEqual(dropNulls({ a: 'x', b: null, c: [{ d: null }] }), { a: 'x', c: [{}] });
});
