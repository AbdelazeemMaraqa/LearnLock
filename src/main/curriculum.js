// Curriculum (roadmap) format, validation and normalization.
// { id, title, context, phases: [{phase, name}], sessions: [{id, phase, phaseName, title, objectives[], type, practiceKind?, spacedReview?}] }
const TYPES = ['learn', 'practice', 'review', 'mock'];
const PRACTICE_KINDS = ['php', 'sql', 'js', 'python', 'design', 'verbal'];

const pad = (x) => String(x).padStart(3, '0');

function normalize(c) {
  const out = { ...c };
  out.id = String(c.id || 'custom').replace(/[^a-zA-Z0-9_-]/g, '-');
  out.title = c.title || 'My roadmap';
  out.context = c.context || '';
  out.phases = Array.isArray(c.phases) ? c.phases.map((p, i) => ({ phase: Number(p.phase) || i + 1, name: String(p.name || `Phase ${i + 1}`) })) : [];
  const phaseName = (n) => (out.phases.find((p) => p.phase === n) || {}).name || `Phase ${n}`;
  out.sessions = (Array.isArray(c.sessions) ? c.sessions : []).map((s, i) => {
    const phase = Number(s.phase) || 1;
    const type = TYPES.includes(s.type) ? s.type : 'learn';
    const objectives = Array.isArray(s.objectives) ? s.objectives.map(String).filter(Boolean)
      : String(s.objectives || '').split(/[;\n]/).map((x) => x.trim()).filter(Boolean);
    const r = { id: String(s.id || `S${pad(i + 1)}`), phase, phaseName: s.phaseName || phaseName(phase), title: String(s.title || '').trim(), objectives, type };
    if (type === 'practice') r.practiceKind = PRACTICE_KINDS.includes(s.practiceKind) ? s.practiceKind : 'design';
    if (s.spacedReview) r.spacedReview = true;
    return r;
  });
  if (!out.phases.length) {
    for (const p of [...new Set(out.sessions.map((s) => s.phase))]) out.phases.push({ phase: p, name: phaseName(p) });
  }
  return out;
}

// Returns a list of human-readable problems (empty = valid).
function validate(c) {
  const errs = [];
  if (!c || typeof c !== 'object') return ['Roadmap is not a JSON object.'];
  if (!Array.isArray(c.sessions) || !c.sessions.length) errs.push('Roadmap has no sessions.');
  const ids = new Set();
  for (const s of c.sessions || []) {
    const name = s.id || '(no id)';
    if (ids.has(s.id)) errs.push(`Duplicate session id ${s.id}`);
    ids.add(s.id);
    if (!s.title) errs.push(`${name}: missing title`);
    if (!TYPES.includes(s.type)) errs.push(`${name}: type must be one of ${TYPES.join(', ')}`);
    if (!Array.isArray(s.objectives) || !s.objectives.length) errs.push(`${name}: needs at least one objective`);
    if (s.type === 'practice' && !PRACTICE_KINDS.includes(s.practiceKind)) errs.push(`${name}: practiceKind must be one of ${PRACTICE_KINDS.join(', ')}`);
  }
  return errs;
}

// Renumbers session ids S001.. in order (used after AI generation / editing).
function renumber(c) {
  c.sessions = c.sessions.map((s, i) => ({ ...s, id: `S${pad(i + 1)}` }));
  return c;
}

module.exports = { TYPES, PRACTICE_KINDS, normalize, validate, renumber };
