const test = require('node:test');
const assert = require('node:assert');
const { dirFor, trimRun, LTR_RUN } = require('../src/renderer/bidi.js');
const { STR, t, setLang } = require('../src/renderer/i18n.js');

test('Arabic sentence that starts with an English term is right-to-left', () => {
  assert.strictEqual(dirFor('Interface هي عقد يحدد الدوال التي يجب على الكلاس تنفيذها'), 'rtl');
  assert.strictEqual(dirFor('الـ transaction بتمسك الـ row lock لحد ما يصير commit'), 'rtl');
  // English-heavy Arabic sentences (more Latin letters than Arabic) are still Arabic sentences.
  assert.strictEqual(dirFor('Repository Pattern بيفصل الـ business logic عن الـ database layer'), 'rtl');
  assert.strictEqual(dirFor('Dependency Injection Container يحل dependencies'), 'rtl');
  assert.strictEqual(dirFor('Eloquent ORM'), 'ltr');
  assert.strictEqual(dirFor('مرحبا'), 'rtl');
});
test('English text, even with one Arabic word, stays left-to-right', () => {
  assert.strictEqual(dirFor('An interface defines a contract that classes implement (عقد).'), 'ltr');
  assert.strictEqual(dirFor('Use SELECT ... FOR UPDATE inside a transaction'), 'ltr');
});
test('no letters inherits the direction', () => {
  assert.strictEqual(dirFor('123 — !!'), null);
  assert.strictEqual(dirFor(''), null);
});
test('English runs keep their own punctuation and leave sentence punctuation outside', () => {
  const runs = [...'استخدم Laravel Queue (Redis). ثم'.matchAll(LTR_RUN)].map((m) => trimRun(m[0]));
  assert.deepStrictEqual(runs, ['Laravel Queue (Redis)']);
  assert.strictEqual(trimRun('save().'), 'save()');
  assert.strictEqual(trimRun('(Redis'), 'Redis');
  assert.strictEqual(trimRun('Contracts ('), 'Contracts');
});
test('every UI string exists in both English and Arabic', () => {
  const en = Object.keys(STR.en).sort();
  const ar = Object.keys(STR.ar).sort();
  assert.deepStrictEqual(ar.filter((k) => !en.includes(k)), []);
  assert.deepStrictEqual(en.filter((k) => !ar.includes(k)), []);
  for (const k of en) {
    const vars = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join();
    assert.strictEqual(vars(STR.ar[k]), vars(STR.en[k]), `placeholders differ for ${k}`);
  }
});
test('t() fills placeholders and falls back to English', () => {
  setLang('ar');
  assert.strictEqual(t('setup.stepOf', { n: 2, total: 5 }), 'الخطوة 2 من 5');
  assert.strictEqual(t('no.such.key'), 'no.such.key');
  setLang('en');
  assert.strictEqual(t('rm.useAi', { n: 42 }), 'Use my AI roadmap (42 sessions)');
});
