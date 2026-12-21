// Builds a roadmap (curriculum) for a learner: from their goals (AI), from an uploaded text/Markdown roadmap (AI),
// or from a JSON file in the curriculum format. Generation is chunked (phases first, then sessions per phase).
const ai = require('./ai');
const S = require('./state');
const C = require('./curriculum');

const PLAN_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    context: { type: 'string', description: 'Two or three sentences for the tutor: the track, the stack and the domain to take examples from' },
    phases: {
      type: 'array',
      items: {
        type: 'object',
        properties: { name: { type: 'string' }, summary: { type: 'string' }, sessionCount: { type: 'integer' } },
        required: ['name', 'summary', 'sessionCount'],
      },
    },
  },
  required: ['title', 'context', 'phases'],
};

const SESSIONS_SCHEMA = {
  type: 'object',
  properties: {
    sessions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          objectives: { type: 'array', items: { type: 'string' } },
          type: { type: 'string', enum: ['learn', 'practice', 'mock'] },
          practiceKind: { type: 'string', enum: C.PRACTICE_KINDS },
        },
        required: ['title', 'objectives', 'type'],
      },
    },
  },
  required: ['sessions'],
};

const SYSTEM = 'You are an expert curriculum designer. You turn goals or roadmaps into a sequence of focused, short daily learning sessions. Each session teaches ONE concrete topic with 2-4 specific, testable objectives.';

function profileBrief() {
  const p = S.get().profile;
  return [p.role && `Role/experience: ${p.role}`, p.stack && `Stack: ${p.stack}`, p.goals && `Goals: ${p.goals}`, p.weakAreas && `Weak areas: ${p.weakAreas}`, p.domain && `Domain: ${p.domain}`, p.notes && `Notes: ${p.notes}`].filter(Boolean).join('\n');
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); }
  }));
  return out;
}

// source: { goals } or { text }. opts: { weeks, sessionsPerWeek, onProgress }
async function build(source, { weeks = 12, sessionsPerWeek = 5, onProgress = () => {} } = {}) {
  const minutes = S.get().settings.session.durationMin;
  const total = Math.max(5, Math.min(400, weeks * sessionsPerWeek));
  const sourceText = source.text
    ? `THE LEARNER'S ROADMAP (follow its topics and order; do not invent unrelated topics):\n"""\n${source.text.slice(0, 60000)}\n"""`
    : `THE LEARNER'S GOALS:\n${source.goals || ''}`;
  const brief = `LEARNER PROFILE:\n${profileBrief() || '(not given)'}\n\n${sourceText}`;

  onProgress('Designing phases…');
  const plan = await ai.generate({
    system: SYSTEM,
    prompt: `${brief}\n\nDesign a learning plan of about ${total} sessions of ${minutes} minutes each (${sessionsPerWeek} per week for ~${weeks} weeks), split into 3-12 ordered phases that build on each other. Give each phase a sessionCount; the counts should add up to about ${total}.`,
    schema: PLAN_SCHEMA,
  });
  const phases = (plan.phases || []).filter((p) => p && p.name);
  if (!phases.length) throw new Error('The AI did not return any phases. Try again or add more detail.');

  let done = 0;
  const perPhase = await mapLimit(phases, 3, async (ph, idx) => {
    const n = Math.max(2, Math.min(40, Number(ph.sessionCount) || Math.round(total / phases.length)));
    const r = await ai.generate({
      system: SYSTEM,
      prompt: `${brief}\n\nPLAN: ${plan.title}\nAll phases: ${phases.map((p, i) => `${i + 1}. ${p.name}`).join(' | ')}\n\nNow write the sessions for phase ${idx + 1}: "${ph.name}" — ${ph.summary}\n- Exactly ${n} sessions, in teaching order, each fits ${minutes} minutes.\n- About one in five is type "practice" (hands-on; practiceKind: php/sql/js/python for code, design for architecture or written work, verbal for interview/talk practice). Use "mock" only for mock interviews. The rest are "learn".\n- objectives: 2-4 short, specific items per session.`,
      schema: SESSIONS_SCHEMA,
    });
    onProgress(`Phase ${++done}/${phases.length} ready`);
    return (r.sessions || []).map((s) => ({ ...s, phase: idx + 1, phaseName: ph.name }));
  });

  const cur = C.renumber(C.normalize({
    id: `custom-${Date.now()}`,
    title: plan.title || 'My roadmap',
    context: plan.context || '',
    source: source.text ? 'Uploaded roadmap (converted by AI)' : 'Built by AI from goals',
    generatedAt: new Date().toISOString(),
    phases: phases.map((p, i) => ({ phase: i + 1, name: p.name })),
    sessions: perPhase.flat(),
  }));
  const errs = C.validate(cur);
  if (errs.length) throw new Error(`Generated roadmap has problems:\n${errs.slice(0, 5).join('\n')}`);
  return cur;
}

// JSON in the curriculum format (or just {sessions:[…]}).
function fromJson(text) {
  let raw;
  try { raw = JSON.parse(text); } catch (e) { throw new Error(`Not valid JSON: ${e.message}`); }
  if (Array.isArray(raw)) raw = { sessions: raw };
  const cur = C.normalize({ ...raw, id: raw.id && raw.id !== 'bundled-backend' ? raw.id : `custom-${Date.now()}` });
  const errs = C.validate(cur);
  if (errs.length) throw new Error(`Roadmap JSON has problems:\n${errs.slice(0, 8).join('\n')}`);
  return cur;
}

module.exports = { build, fromJson };
