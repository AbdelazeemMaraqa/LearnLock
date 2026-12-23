// Dev/test-only provider (LEARNLOCK_FAKE_AI=1): returns canned content instantly, no network.
const has = (schema, k) => (schema.required || []).includes(k);
const AR = process.env.LEARNLOCK_FAKE_AI === 'ar';
const log = (...a) => { if (process.env.LEARNLOCK_FAKE_LOG) require('fs').appendFileSync(process.env.LEARNLOCK_FAKE_LOG, a.join(' ') + '\n'); };
module.exports = {
  id: 'fake',
  async generate(_cfg, { prompt, schema }) {
    await new Promise((r) => setTimeout(r, 300));
    if (has(schema, 'ok')) return { ok: true, model: 'fake' };
    // LEARNLOCK_FAKE_AI=ar: Arabic/English mixed lesson, to check text direction.
    if (has(schema, 'sections') && process.env.LEARNLOCK_FAKE_AI === 'ar') {
      return { title: 'Interfaces مقابل Abstract classes', hook_md: 'Interface هي عقد (contract) يحدد الدوال التي يجب على الكلاس تنفيذها، بدون أي تنفيذ.',
        sections: [{ heading: 'Level 1: الفكرة', body_md: 'Repository Pattern بيفصل الـ business logic عن الـ database layer.\n\nDependency Injection Container يحل dependencies تلقائياً.' }, { heading: 'الفرق الأساسي', body_md: 'الـ abstract class ممكن يحتوي على كود مشترك، أما الـ interface فهو مجرد توقيعات.\n\n- Laravel يستخدم الـ Contracts (مثل `Illuminate\\Contracts\\Queue\\Queue`) لفصل الاعتماديات.\n- استدعِ `$user->save()` بعد التحقق.\n\n```php\ninterface Shape { public function area(): float; }\n```' }],
        examples: [{ title: 'مثال من Laravel', body_md: 'Queue driver مثل Redis أو SQS ينفّذ نفس الـ interface.' }], where_it_breaks_md: 'إذا كان الـ interface كبير جداً، الكلاسات بتضطر تنفّذ دوال ما بتحتاجها (Interface Segregation).',
        interview_questions: [{ q: 'متى تختار abstract class بدل interface؟', model_answer_md: 'لما يكون في سلوك مشترك فعلي بين الكلاسات.' }], key_takeaways: ['Interface = عقد بدون تنفيذ', 'Abstract class = كود مشترك + دوال ناقصة'] };
    }
    if (has(schema, 'sections')) return { title: 'Fake lesson', hook_md: 'Why this matters.', sections: [{ heading: 'Mechanism', body_md: 'How it works.\n\n```php\necho 1;\n```' }], examples: [{ title: 'Example', body_md: 'Example body' }], where_it_breaks_md: 'Edge cases.', interview_questions: [{ q: 'Why?', model_answer_md: 'Because.' }], key_takeaways: ['One', 'Two'] };
    if (has(schema, 'questions')) {
      log('QUIZ PROMPT', prompt.replace(/\n/g, ' | '));
      const n = Number((prompt.match(/Exactly (\d+) questions/) || [])[1]) || 5;
      const types = [];
      for (const [t] of [['mcq'], ['tf'], ['short'], ['code']]) { const m = prompt.match(new RegExp(`(\\d+) "${t}"`)); if (m) for (let i = 0; i < Number(m[1]); i++) types.push(t); }
      return { questions: Array.from({ length: n }, (_, i) => ({ id: `q${i + 1}`, type: types[i] || 'mcq', prompt_md: AR ? `Service Container في Laravel شو وظيفته؟ (${i + 1})` : `Question ${i + 1}?`, options: AR ? ['يحل الـ dependencies تلقائياً', 'Routing فقط', 'Blade templates', 'Cache layer'] : ['A (correct)', 'B', 'C', 'D'], answer_index: 0, explanation_md: 'A is right.', rubric: 'mentions A' })) };
    }
    if (has(schema, 'kind')) return { title: 'Fake SQL practice', kind: 'sql', instructions_md: 'Count rows.', starter_code: 'SELECT count(*) FROM t;', setup_sql: 'CREATE TABLE t(a INT); INSERT INTO t VALUES (1),(2);', hints: ['Use count'], reference_solution: 'SELECT count(*) FROM t;' };
    if (has(schema, 'results')) return { results: [], overall_feedback_md: 'ok', weak_points: [] };
    if (has(schema, 'phases')) return { title: 'Fake roadmap', context: 'Fake track', phases: [{ name: 'Basics', summary: 's', sessionCount: 3 }, { name: 'Advanced', summary: 's', sessionCount: 2 }] };
    if (has(schema, 'sessions')) return { sessions: [{ title: 'Topic 1', objectives: ['a', 'b'], type: 'learn' }, { title: 'Topic 2', objectives: ['c'], type: 'practice', practiceKind: 'js' }] };
    return {};
  },
  async chat(_cfg, { messages }) { if (AR) return 'Middleware هي طبقة بتشتغل قبل الـ controller، مثلاً بتتأكد إنك مسجل دخول.'; return `Fake answer to: ${messages[messages.length - 1].content.slice(-60)} (history ${messages.length})`; },
};
