// AI tutor: lesson / quiz / practice generation, chat, grading. Provider-neutral (see ./ai).
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const S = require('./state');
const ai = require('./ai');

const TUTOR_TEMPLATE = fs.readFileSync(path.join(S.ROOT, 'prompts', 'tutor.md'), 'utf8');

const LANGUAGE_RULES = {
  en: 'Write everything in clear, simple English.',
  'ar-en': `Mix Arabic and English naturally, the way Arab software engineers talk at work.
- Explain intuition, "why", analogies and story in Arabic (Modern Standard with a light Levantine feel is fine).
- Keep ALL technical terms, code, SQL, commands, identifiers and interview phrasing in English (e.g. "الـ transaction بتمسك الـ row lock لحد ما يصير commit").
- Each sentence keeps Arabic grammar and reads right-to-left: start sentences and bullet points with Arabic words, and put English terms inside the sentence (write "الـ Interface هي…", not "Interface هي…").
- If the learner writes in one language, you may lean toward that language, but keep the mix.`,
  ar: 'Write in Arabic, keeping technical terms, code and identifiers in English.',
};

function profileText() {
  const p = S.get().profile;
  const lines = [];
  if (p.name) lines.push(`- Name: ${p.name}`);
  if (p.role) lines.push(`- Role / experience: ${p.role}`);
  if (p.stack) lines.push(`- Daily stack: ${p.stack}`);
  if (p.goals) lines.push(`- Goals: ${p.goals}`);
  if (p.weakAreas) lines.push(`- Weak areas (focus here): ${p.weakAreas}`);
  if (p.domain) lines.push(`- Preferred example domain: ${p.domain}`);
  if (p.notes) lines.push(`\nMore about the learner:\n${p.notes}`);
  return lines.length ? `# Learner profile\n${lines.join('\n')}` : '';
}

function languageRule() {
  const p = S.get().profile;
  if (p.language === 'custom' && p.languageCustom) return p.languageCustom;
  return LANGUAGE_RULES[p.language] || LANGUAGE_RULES.en;
}

function systemPrompt() {
  const st = S.get();
  const C = S.getCurriculum();
  return TUTOR_TEMPLATE
    .replaceAll('{{MINUTES}}', String(st.settings.session.durationMin))
    .replace('{{LANGUAGE}}', languageRule())
    .replace('{{TRACK}}', C.context ? `TRACK CONTEXT (${C.title}): ${C.context}` : `TRACK: ${C.title}`)
    + `\n\n${profileText()}`;
}

const langHint = () => {
  const l = S.get().profile.language;
  return l === 'ar-en' ? 'Arabic/English mix' : l === 'ar' ? 'Arabic (technical terms in English)' : l === 'custom' ? 'the learner\'s chosen language' : 'English';
};

// ---------- schemas ----------
const LESSON_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    hook_md: { type: 'string', description: 'Why this matters for the learner, 2-4 sentences' },
    sections: { type: 'array', items: { type: 'object', properties: { heading: { type: 'string' }, body_md: { type: 'string' } }, required: ['heading', 'body_md'] } },
    examples: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, body_md: { type: 'string' } }, required: ['title', 'body_md'] } },
    where_it_breaks_md: { type: 'string' },
    interview_questions: { type: 'array', items: { type: 'object', properties: { q: { type: 'string' }, model_answer_md: { type: 'string' } }, required: ['q', 'model_answer_md'] } },
    key_takeaways: { type: 'array', items: { type: 'string' } },
  },
  required: ['title', 'hook_md', 'sections', 'examples', 'where_it_breaks_md', 'interview_questions', 'key_takeaways'],
};

const QUESTION_TYPES = ['mcq', 'tf', 'short', 'code'];
const QUIZ_SCHEMA = {
  type: 'object',
  properties: {
    questions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          type: { type: 'string', enum: QUESTION_TYPES },
          prompt_md: { type: 'string' },
          options: { type: 'array', items: { type: 'string' } },
          answer_index: { type: 'integer' },
          explanation_md: { type: 'string' },
          rubric: { type: 'string' },
        },
        required: ['id', 'type', 'prompt_md', 'explanation_md'],
      },
    },
  },
  required: ['questions'],
};

const PRACTICE_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    kind: { type: 'string', enum: ['php', 'sql', 'js', 'python', 'design', 'verbal'] },
    instructions_md: { type: 'string' },
    starter_code: { type: 'string', description: 'For php: PHP code WITHOUT the opening <?php tag. For sql: SQL. For js/python: source code. For design/verbal: an answer outline template.' },
    setup_sql: { type: 'string', description: 'sql kind only: CREATE TABLE + INSERT statements (SQLite dialect) run before the learner SQL' },
    test_harness: { type: 'string', description: 'php/js/python kinds: code appended after learner code that calls their functions and prints "PASS: ..." or "FAIL: ... expected X got Y" per case' },
    hints: { type: 'array', items: { type: 'string' } },
    reference_solution: { type: 'string' },
  },
  required: ['title', 'kind', 'instructions_md', 'starter_code', 'hints', 'reference_solution'],
};

const GRADE_SCHEMA = {
  type: 'object',
  properties: {
    results: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, score: { type: 'number', description: '0 to 1' }, feedback_md: { type: 'string' } }, required: ['id', 'score', 'feedback_md'] } },
    overall_feedback_md: { type: 'string' },
    weak_points: { type: 'array', items: { type: 'string' } },
  },
  required: ['results', 'overall_feedback_md', 'weak_points'],
};

function sessionBrief(session, review) {
  let s = `TODAY'S SESSION (${session.id}, phase ${session.phase}: ${session.phaseName})\nTitle: ${session.title}\nType: ${session.type}\nObjectives:\n- ${session.objectives.join('\n- ')}`;
  if (session.type === 'practice') s += `\nPractice kind: ${session.practiceKind}`;
  if (review) s += `\n\nSPACED REVIEW: also include a short no-notes recall of an earlier topic: "${review.title}" (${review.objectives.join('; ')}).`;
  const errs = S.get().progress.errorLog.slice(-8).map((e) => `- ${e.topic}: ${e.mistake}`).join('\n');
  if (errs) s += `\n\nRECENT MISTAKES FROM THE LEARNER'S ERROR LOG (revisit if relevant):\n${errs}`;
  return s;
}

// ---------- content settings -> cache keys ----------
const LESSON_SIZES = {
  short: { minutes: 7, sections: '2-3', examples: '1', interview: '2' },
  standard: { minutes: 12, sections: '3-5', examples: '2', interview: '3' },
  deep: { minutes: 18, sections: '4-6', examples: '2-3', interview: '3-4' },
};
const hash = (o) => crypto.createHash('sha1').update(JSON.stringify(o)).digest('hex').slice(0, 10);
function contentKeys() {
  const st = S.get().settings;
  const p = S.get().profile;
  return {
    lesson: hash({ len: st.session.lessonLength, lang: p.language }),
    quiz: hash({ q: st.quiz.count, t: st.quiz.types, lang: p.language }),
    practice: hash({ on: st.session.includePractice, lang: p.language }),
  };
}

// Splits `count` questions across the enabled types, e.g. 5 over {mcq, short} -> 4 mcq + 1 short.
function quizMix() {
  const q = S.get().settings.quiz;
  const types = QUESTION_TYPES.filter((t) => q.types[t]);
  if (!types.length) types.push('mcq');
  const count = Math.max(1, Math.min(20, Number(q.count) || 5));
  const auto = types.filter((t) => t === 'mcq' || t === 'tf');
  const open = types.filter((t) => t === 'short' || t === 'code');
  const mix = Object.fromEntries(types.map((t) => [t, 0]));
  const spread = (list, n) => { for (let i = 0; i < n; i++) mix[list[i % list.length]]++; };
  if (!open.length) spread(auto, count);
  else if (!auto.length) spread(open, count);
  else {
    // Favor quick, auto-graded questions: open questions take about a third of the quiz.
    const openCount = Math.min(Math.max(1, Math.floor(count / 3)), count - 1);
    spread(open, openCount);
    spread(auto, count - openCount);
  }
  return { count, mix };
}

// ---------- generation ----------
function genLesson(session, review) {
  const size = LESSON_SIZES[S.get().settings.session.lessonLength] || LESSON_SIZES.short;
  const prompt = `${sessionBrief(session, review)}

Write today's lesson. It must be readable in about ${size.minutes} minutes: dense, focused, no filler.
Requirements:
- Language: ${langHint()}. Start from zero and climb quickly to real depth.
- ${size.sections} sections, each explaining the mechanism clearly; small ASCII diagrams in code fences only when they really help.
- ${size.examples} concrete example(s) with code where relevant.
- "where_it_breaks_md": the main failure modes / edge cases and how to recover (short).
- ${size.interview} interview questions with concise model answers.
- 3-5 key takeaways.
- ${session.type === 'practice' ? 'This is a PRACTICE day: keep the lesson very short (a recap + strategy for the exercise).' : session.type === 'mock' ? 'This is a MOCK INTERVIEW session: the lesson is the interviewer brief, the questions, and what a strong answer contains.' : 'Full lesson.'}
Return only the structured output.`;
  return ai.generate({ system: systemPrompt(), prompt, schema: LESSON_SCHEMA });
}

function genQuiz(session, review, previous = []) {
  const { count, mix } = quizMix();
  const parts = [];
  if (mix.mcq) parts.push(`${mix.mcq} "mcq" (4 short options each, answer_index 0-based, plausible distractors)`);
  if (mix.tf) parts.push(`${mix.tf} "tf" (true/false: options exactly ["True","False"], answer_index 0 for True, 1 for False)`);
  if (mix.short) parts.push(`${mix.short} "short" (explain why / trade-off / failure in 2-4 sentences; include a rubric)`);
  if (mix.code) parts.push(`${mix.code} "code" (write or fix a SHORT snippet / query, or predict behavior; include a rubric)`);
  const avoid = previous.length ? `\nDo NOT repeat these earlier questions:\n- ${previous.join('\n- ')}` : '';
  const prompt = `${sessionBrief(session, review)}

Create a SHORT quiz that checks real understanding of today's topic (not trivia). The learner has little time: keep every question brief and quick to read.
- Exactly ${count} questions: ${parts.join(', ')}.
- Language: ${langHint()}. explanation_md: one or two sentences on why the correct answer is correct.
- ids: q1..q${count}.${avoid}
Return only the structured output.`;
  return ai.generate({ system: systemPrompt(), prompt, schema: QUIZ_SCHEMA }).then((q) => normalizeQuiz(q, count));
}

function normalizeQuiz(q, count) {
  const questions = (q.questions || []).slice(0, count).map((x, i) => {
    const r = { ...x, id: `q${i + 1}`, type: QUESTION_TYPES.includes(x.type) ? x.type : 'mcq' };
    if (r.type === 'tf') { r.options = ['True', 'False']; r.answer_index = r.answer_index === 1 ? 1 : 0; }
    return r;
  });
  if (!questions.length) throw new Error('The AI returned an empty quiz');
  return { questions };
}

function genPractice(session, review) {
  const kindHint = session.practiceKind || 'design';
  const C = S.getCurriculum();
  const prompt = `${sessionBrief(session, review)}

Create ONE small hands-on practice exercise that fits in ~${session.type === 'practice' ? 15 : 7} minutes.
- Preferred kind: ${session.type === 'practice' ? kindHint : `choose the best of php / sql / js / python / design for this topic${C.context ? ' and track' : ''}`}.
- php: plain PHP 8 CLI (no framework, no Composer, no network). starter_code defines function/class stubs; test_harness calls them with 3-5 cases and echoes PASS/FAIL lines.
- js: plain Node.js (no npm packages). starter_code defines function stubs; test_harness calls them and console.logs PASS/FAIL lines.
- python: plain Python 3 (stdlib only). starter_code defines function stubs; test_harness calls them and prints PASS/FAIL lines.
- sql: SQLite dialect. setup_sql creates small tables + realistic data. The learner writes queries; describe the expected result clearly.
- design/verbal: a scenario and an outline template in starter_code; the tutor will review the written answer.
- Language: ${langHint()}. 2-3 progressive hints. A correct reference_solution.
Return only the structured output.`;
  return ai.generate({ system: systemPrompt(), prompt, schema: PRACTICE_SCHEMA });
}

const inflight = new Map();
const cachePath = (sessionId) => path.join(S.cacheDir(), `${sessionId}.json`);
function readCache(sessionId) { try { return JSON.parse(fs.readFileSync(cachePath(sessionId), 'utf8')); } catch { return null; } }
function writeCache(sessionId, c) { fs.writeFileSync(cachePath(sessionId), JSON.stringify(c, null, 2)); }

// Generates (or loads cached) lesson + quiz + practice for a session. Parts whose settings changed are regenerated.
function prepare(session) {
  const keys = contentKeys();
  const wantPractice = S.get().settings.session.includePractice;
  const c = readCache(session.id) || { sessionId: session.id, createdAt: new Date().toISOString(), keys: {} };
  c.keys = c.keys || {};
  // Legacy cache (no keys): keep the lesson and practice, regenerate the quiz with the new settings.
  if (!c.keys.lesson && c.lesson) { c.keys.lesson = keys.lesson; c.keys.practice = keys.practice; }
  const need = {
    lesson: !c.lesson || c.keys.lesson !== keys.lesson,
    quiz: !c.quiz || c.keys.quiz !== keys.quiz,
    practice: wantPractice && (!c.practice || c.keys.practice !== keys.practice),
  };
  if (!need.lesson && !need.quiz && !need.practice) return Promise.resolve({ ...c, practice: wantPractice ? c.practice : null, errors: [] });
  const k = `${session.id}:${JSON.stringify(need)}`;
  if (inflight.has(k)) return inflight.get(k);
  const review = session.spacedReview ? S.pickReviewTopic(session) : null;
  const job = async (flag, fn) => (flag ? fn() : null);
  const p = Promise.allSettled([job(need.lesson, () => genLesson(session, review)), job(need.quiz, () => genQuiz(session, review)), job(need.practice, () => genPractice(session, review))])
    .then(([l, q, pr]) => {
      const errors = [];
      for (const [name, r] of [['lesson', l], ['quiz', q], ['practice', pr]]) {
        if (r.status === 'rejected') errors.push(`${name}: ${r.reason && r.reason.message}`);
        else if (r.value) { c[name] = r.value; c.keys[name] = keys[name]; }
      }
      if (review && !c.review) c.review = { id: review.id, title: review.title };
      writeCache(session.id, c);
      return { ...c, practice: wantPractice ? c.practice : null, errors };
    })
    .finally(() => inflight.delete(k));
  inflight.set(k, p);
  return p;
}

// ---------- chat ----------
async function ask(session, content, history, question) {
  const lessonSummary = content && content.lesson ? `Lesson already shown to the learner (headings): ${content.lesson.sections.map((s) => s.heading).join(' | ')}` : '';
  const context = `${sessionBrief(session, null)}\n${lessonSummary}\n\nThe learner is asking questions during the session. Answer in Markdown (${langHint()}), concise but complete, with a small example if useful.`;
  const messages = [...(history || []).slice(-12), { role: 'user', content: question }];
  messages[0] = { ...messages[0], content: `${context}\n\nQUESTION:\n${messages[0].content}` };
  return ai.chat({ system: systemPrompt(), messages });
}

// ---------- grading ----------
async function gradeQuiz(session, quiz, answers) {
  const results = [];
  const toAI = [];
  for (const q of quiz.questions) {
    const a = answers[q.id];
    if (q.type === 'mcq' || q.type === 'tf') {
      const ok = a !== undefined && a !== '' && Number(a) === q.answer_index;
      results.push({ id: q.id, score: ok ? 1 : 0, feedback_md: ok ? '✅ Correct.' : `❌ Correct answer: **${(q.options || [])[q.answer_index]}**`, explanation_md: q.explanation_md });
    } else {
      toAI.push({ id: q.id, type: q.type, question: q.prompt_md, rubric: q.rubric || '', learner_answer: (a || '').toString().slice(0, 6000) });
    }
  }
  let overall = '';
  let weak = [];
  if (toAI.length) {
    const unanswered = toAI.filter((x) => !x.learner_answer.trim());
    unanswered.forEach((x) => results.push({ id: x.id, score: 0, feedback_md: 'No answer given.' }));
    const graded = toAI.filter((x) => x.learner_answer.trim());
    if (graded.length) {
      const prompt = `${sessionBrief(session, null)}\n\nGrade these open quiz answers strictly but fairly against the rubric (score 0..1, partial credit allowed). Feedback (${langHint()}): what was right, what was missing, the correct idea. Also list the learner's weak points (short phrases) and an overall feedback paragraph.\n\n${JSON.stringify(graded, null, 2)}`;
      const g = await ai.generate({ system: systemPrompt(), prompt, schema: GRADE_SCHEMA });
      for (const x of graded) {
        const r = (g.results || []).find((y) => y.id === x.id) || { score: 0, feedback_md: 'Not graded.' };
        const q = quiz.questions.find((y) => y.id === x.id);
        results.push({ id: x.id, score: Math.max(0, Math.min(1, Number(r.score) || 0)), feedback_md: r.feedback_md, explanation_md: q.explanation_md });
      }
      overall = g.overall_feedback_md || '';
      weak = g.weak_points || [];
    }
  }
  results.sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
  const total = results.reduce((s, r) => s + r.score, 0);
  const percent = Math.round((total / quiz.questions.length) * 100);
  for (const q of quiz.questions) {
    const r = results.find((x) => x.id === q.id);
    if ((q.type === 'mcq' || q.type === 'tf') && r && r.score === 0) weak.push(q.prompt_md.replace(/\s+/g, ' ').slice(0, 120));
  }
  return { percent, results, overall_feedback_md: overall, weak_points: weak };
}

async function reviewPractice(session, practice, code, output) {
  const prompt = `${sessionBrief(session, null)}\n\nReview the learner's practice attempt. Exercise:\n${practice.instructions_md}\n\nReference solution (do not just paste it unless they are completely stuck; guide them):\n${practice.reference_solution}\n\nLearner's answer/code:\n\`\`\`\n${code}\n\`\`\`\n${output ? `Run output:\n\`\`\`\n${output.slice(0, 4000)}\n\`\`\`` : ''}\n\nGive: verdict (correct / partially / incorrect), what is good, bugs or missing parts, trade-offs if relevant, and the next step. ${langHint()}, Markdown.`;
  return ai.chat({ system: systemPrompt(), messages: [{ role: 'user', content: prompt }] });
}

module.exports = { prepare, genQuiz, ask, gradeQuiz, reviewPractice, quizMix, systemPrompt, contentKeys };
