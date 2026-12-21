/* global marked, hljs, ll */
const params = new URLSearchParams(location.search);
const MODE = params.get('mode') || 'lock';
const app = document.getElementById('app');

// ---------------------------------------------------------------- helpers
// DOM append/replaceChildren stringify null -> "null"; drop null/false children instead.
for (const fn of ['append', 'replaceChildren']) {
  const orig = Element.prototype[fn];
  Element.prototype[fn] = function (...kids) { return orig.apply(this, kids.flat().filter((k) => k != null && k !== false && k !== '')); };
}
const inlineMd = (t) => { const s = h('span', { dir: 'auto' }); s.innerHTML = marked.parseInline(t || ''); return s; };
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
}
marked.setOptions({ gfm: true, breaks: false });
function md(text) {
  const div = h('div', { class: 'md' });
  div.innerHTML = marked.parse(text || '');
  div.querySelectorAll('p,li,h1,h2,h3,h4,blockquote,ul,ol,td,th').forEach((e) => e.setAttribute('dir', 'auto'));
  div.querySelectorAll('pre code').forEach((c) => { try { hljs.highlightElement(c); } catch { /* ignore */ } });
  div.querySelectorAll('a').forEach((a) => a.addEventListener('click', (e) => e.preventDefault()));
  return div;
}
const spinner = (txt) => h('div', { class: 'loading' }, h('span', { class: 'spinner' }), ' ', txt);
function modal(content, { dismissable = true } = {}) {
  const bg = h('div', { class: 'modal-bg' }, h('div', { class: 'modal' }, content));
  if (dismissable) bg.addEventListener('click', (e) => { if (e.target === bg) bg.remove(); });
  document.body.append(bg);
  return bg;
}
function editor(value, { minHeight } = {}) {
  const ta = h('textarea', { class: 'editor', spellcheck: 'false', value: value || '' });
  if (minHeight) ta.style.minHeight = minHeight;
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const s = ta.selectionStart;
      ta.value = ta.value.slice(0, s) + '    ' + ta.value.slice(ta.selectionEnd);
      ta.selectionStart = ta.selectionEnd = s + 4;
    }
  });
  return ta;
}
const fmtTime = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const hh = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return hh ? `${hh}:${mm}:${ss}` : `${mm}:${ss}`;
};
// Brand: mark + "LearnLock" wordmark (Learn regular, Lock bold).
const brand = (size = 'md') => h('span', { class: `brand ${size}` }, h('img', { src: 'logo.svg', alt: '' }), h('span', { class: 'wordmark' }, h('span', {}, 'Learn'), h('b', {}, 'Lock')));
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEK = [6, 0, 1, 2, 3, 4, 5];
function debounce(fn, ms) { let t; const d = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; d.flush = (...a) => { clearTimeout(t); return fn(...a); }; return d; }
function alertBox(text) { const m = modal([h('p', {}, text), h('button', { onclick: () => m.remove() }, 'OK')]); }
const status = () => h('span', { class: 'muted status' });
function setStatus(el, r, okText = 'Saved.') { el.className = r && r.ok ? 'success status' : 'error status'; el.textContent = r && r.ok ? okText : ((r && r.error) || 'Failed.'); }
const field = (label, input, hint) => h('label', { class: 'field' }, h('span', {}, label), input, hint ? h('small', { class: 'muted' }, hint) : null);
const num = (value, min, max, width = '90px') => h('input', { type: 'number', min, max, value, style: `width:${width}` });
function select(options, value) {
  return h('select', {}, options.map(([v, l]) => { const o = h('option', { value: v }, l); if (String(v) === String(value)) o.selected = true; return o; }));
}
function checkbox(label, checked) { const cb = h('input', { type: 'checkbox', checked }); return { el: h('label', { class: 'check' }, cb, ' ', label), input: cb }; }

function rescheduleForm({ slotKey, left, perWeek, onDone, submit }) {
  const err = h('div', { class: 'error' });
  const when = select([['today', 'Later today'], ['tomorrow', 'Tomorrow']], 'today');
  const now = new Date(Date.now() + 60 * 60000);
  const time = h('input', { type: 'time', value: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}` });
  const reason = h('textarea', { rows: 3, placeholder: 'What is the urgent reason? (logged)', dir: 'auto' });
  const btn = h('button', { class: 'primary', disabled: left <= 0 }, 'Reschedule');
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    const r = await submit({ slotKey, when: when.value, time: time.value, reason: reason.value });
    if (!r.ok) { err.textContent = r.error; btn.disabled = false; return; }
    onDone && onDone(r);
  });
  return h('div', {},
    h('p', { class: 'muted' }, `Moves the deadline. Only for urgent cases: ${left} of ${perWeek} left this week (Sat–Fri).`),
    h('label', {}, 'When'), when, h('label', {}, 'New deadline'), time, h('label', {}, 'Reason'), reason,
    h('div', { class: 'row', style: 'margin-top:14px' }, btn), err);
}

// ================================================================ LOCK
async function renderLock() {
  const ctx = await ll.lockContext();
  if (!ctx) { app.append(spinner('Starting…')); setTimeout(() => location.reload(), 1500); return; }
  const s = ctx.session;
  const D = ctx.draft || {};
  const TABS = [['learn', '📖 Learn'], ...(ctx.includePractice ? [['practice', '🛠 Practice']] : []), ['quiz', '✅ Quiz']];
  let tab = TABS.some(([k]) => k === D.tab) ? D.tab : (s.type === 'practice' && ctx.includePractice ? 'practice' : 'learn');
  let content = null;
  let quizState = { quiz: null, result: null, answers: D.answers || {} };
  let passed = ctx.passed;
  let ts = ctx.timer;
  let practiceCode = D.practiceCode ?? null;
  let practiceOut = D.practiceOut || '';

  const persist = () => ll.draftSave({ answers: quizState.answers, practiceCode, practiceOut, tab });
  const saveDraft = debounce(persist, 800);

  const timerEl = h('div', { class: 'timer', title: 'Time left in this session' }, '--:--');
  const pauseBtn = h('button', { onclick: doPause, title: 'Pause the session (the lock is released while paused)' }, '⏸ Pause');
  const extendBtn = h('button', { onclick: doExtend }, '+ time');
  const tabsEl = h('div', { class: 'tabs' });
  const contentEl = h('div', { class: 'content-inner' });
  const banner = h('div');
  function drawTabs() {
    tabsEl.replaceChildren(...TABS.map(([k, label]) => h('button', { class: tab === k ? 'active' : '', onclick: () => go(k) }, label)));
  }
  function go(k) { tab = k; saveDraft(); drawTabs(); draw(); }

  const resBtn = h('button', { onclick: openReschedule, title: 'Move this session to later' }, '⏱ Reschedule');
  const masterBtn = h('button', { class: 'danger', onclick: openMaster, title: 'Master code — real emergencies only' }, '🔑');

  app.append(h('div', { class: 'lock' },
    h('div', { class: 'topbar' },
      h('div', { class: 'title' },
        h('h1', { dir: 'auto' }, s.title),
        h('div', { class: 'row' }, h('span', { class: 'pill' }, `Phase ${s.phase} · ${s.phaseName}`), h('span', { class: 'pill' }, s.type), ctx.test ? h('span', { class: 'pill warn' }, 'TEST MODE') : null, D.savedAt ? h('span', { class: 'pill ok' }, 'continuing saved answers') : null)),
      h('div', { class: 'spacer' }), tabsEl, h('div', { class: 'spacer' }), timerEl, extendBtn, pauseBtn, resBtn, masterBtn),
    h('div', { class: 'main' },
      h('div', { class: 'content' }, banner, contentEl),
      chatPanel(s, D.chat || []))));
  drawTabs();

  // ---- timer
  function drawTimer() {
    if (!ts) return;
    const left = ts.status === 'overtime' ? 0 : ts.endsAt - Date.now();
    timerEl.textContent = fmtTime(left);
    timerEl.classList.toggle('low', left < 5 * 60000);
    const extLeft = ts.extensionsLeft;
    extendBtn.textContent = `+${ts.extendStepMin} min`;
    extendBtn.disabled = extLeft === 0;
    extendBtn.title = extLeft < 0 ? 'Add more time' : `Add more time (${extLeft} left)`;
    const pl = Math.round(ts.pauseLeftMs / 60000);
    pauseBtn.disabled = ts.pauseLeftMs <= 0 || ts.status !== 'running';
    pauseBtn.title = ts.pauseLeftMs > 0 ? `Pause (${pl} min of pause left)` : 'No pause time left';
    if (ts.status === 'overtime') showTimeUp(); else closeTimeUp();
  }
  setInterval(drawTimer, 500);
  ll.onTimer((t) => { if (t) { ts = t; drawTimer(); } });
  setInterval(async () => { const t = await ll.timerState(); if (t) { ts = t; } }, 15000);

  async function doExtend() {
    const r = await ll.extend();
    if (!r.ok) { alertBox(r.error); return; }
    ts = r.timer; drawTimer();
  }
  async function doPause() {
    await persist();
    const r = await ll.pause();
    if (!r.ok) alertBox(r.error);
  }

  // ---- time-up popup
  let timeUp = null;
  let timeUpTick = null;
  function showTimeUp() {
    if (timeUp) return;
    persist();
    const countdown = h('strong');
    const extLeft = ts.extensionsLeft;
    const body = h('div', {},
      h('h3', {}, "⏰ Time's up"),
      h('p', {}, passed ? 'You passed the quiz. Finish now, or take more time.' : 'Do you need more time, or should your answers be saved so you continue this topic next session?'),
      h('div', { class: 'col' },
        extLeft !== 0 ? h('button', { class: 'primary', onclick: doExtend }, `➕ Extend +${ts.extendStepMin} min${extLeft > 0 ? ` (${extLeft} left)` : ''}`) : h('p', { class: 'muted' }, 'No extensions left for this session.'),
        passed ? h('button', { class: 'primary', onclick: () => ll.finish() }, '🎉 Finish & unlock') : null,
        h('button', { onclick: async () => { await persist(); ll.saveAndEnd(); } }, '💾 Save answers & continue tomorrow')),
      h('p', { class: 'muted', style: 'margin-top:14px' }, 'If you don\'t choose, your answers are saved automatically in ', countdown, '.'));
    timeUp = modal(body, { dismissable: false });
    const draw = () => { countdown.textContent = `${Math.max(0, Math.ceil((ts.overtimeAt + ts.graceSec * 1000 - Date.now()) / 1000))}s`; };
    draw();
    timeUpTick = setInterval(draw, 500);
  }
  function closeTimeUp() { if (timeUp) { timeUp.remove(); timeUp = null; clearInterval(timeUpTick); } }

  function drawBanner() {
    banner.replaceChildren(passed ? h('div', { class: 'card', style: 'border-color:#1f5a43' },
      h('div', { class: 'row' }, h('strong', { class: 'success' }, '🎉 Quiz passed — you can finish now (or keep learning until the timer ends).'), h('div', { class: 'spacer' }),
        h('button', { class: 'primary', onclick: () => ll.finish() }, 'Finish & unlock'))) : '');
  }
  drawBanner();

  function draw() {
    contentEl.replaceChildren();
    if (tab === 'learn') drawLearn();
    if (tab === 'practice') drawPractice();
    if (tab === 'quiz') drawQuiz();
  }

  async function loadContent() {
    if (content) return content;
    content = await ll.content();
    return content;
  }
  const nextTab = () => { const i = TABS.findIndex(([k]) => k === tab); return TABS[i + 1]; };
  const nextBtn = () => { const n = nextTab(); return n ? h('button', { class: 'primary', onclick: () => go(n[0]) }, `Next: ${n[1].replace(/^\S+\s/, '')} →`) : null; };

  async function drawLearn() {
    contentEl.append(h('div', { class: 'card' }, h('strong', {}, 'Objectives'), h('ul', {}, s.objectives.map((o) => h('li', { dir: 'auto' }, o)))));
    const holder = h('div', {}, spinner('Your tutor is preparing today\'s lesson…'));
    contentEl.append(holder);
    const c = await loadContent();
    if (tab !== 'learn') return;
    const L = c && c.lesson;
    if (!L) {
      holder.replaceChildren(h('div', { class: 'card' }, h('p', { class: 'error' }, 'Lesson could not be generated: ' + ((c && c.errors) || []).join('; ')),
        h('p', {}, 'Use the Ask panel on the right to learn the objectives with the tutor directly.'),
        h('button', { onclick: () => { content = null; draw(); } }, 'Retry')));
      return;
    }
    holder.replaceChildren(
      h('h1', { dir: 'auto' }, L.title),
      md(L.hook_md),
      c.review ? h('div', { class: 'card' }, h('span', { class: 'pill warn' }, 'Spaced review'), ' ', `Also recalled today: ${c.review.title}`) : null,
      ...L.sections.map((sec) => h('div', { class: 'section' }, h('h2', { dir: 'auto' }, sec.heading), md(sec.body_md))),
      L.examples.length ? h('h2', {}, '💡 Examples') : null,
      ...L.examples.map((ex) => h('div', { class: 'section' }, h('h3', { dir: 'auto' }, ex.title), md(ex.body_md))),
      L.where_it_breaks_md ? [h('h2', {}, '💥 Where it breaks'), md(L.where_it_breaks_md)] : null,
      L.interview_questions.length ? h('h2', {}, '🎤 Interview questions') : null,
      ...L.interview_questions.map((q) => h('details', { class: 'qa' }, h('summary', { dir: 'auto' }, q.q), md(q.model_answer_md))),
      h('h2', {}, '🧠 Key takeaways'), h('ul', {}, L.key_takeaways.map((k) => h('li', { dir: 'auto' }, k))),
      h('div', { class: 'row', style: 'margin-top:24px' }, nextBtn()));
  }

  async function drawPractice() {
    const holder = h('div', {}, spinner('Loading practice…'));
    contentEl.append(holder);
    const c = await loadContent();
    if (tab !== 'practice') return;
    const P = c && c.practice;
    if (!P) { holder.replaceChildren(h('p', { class: 'error' }, 'Practice could not be generated. Ask the tutor for an exercise in the chat.'), nextBtn()); return; }
    if (practiceCode == null) practiceCode = P.starter_code || '';
    const ed = editor(practiceCode);
    ed.addEventListener('input', () => { practiceCode = ed.value; saveDraft(); });
    const out = h('div', { class: 'output' }, practiceOut || 'Output will appear here.');
    const review = h('div');
    let hintsShown = 0;
    const hintsEl = h('div');
    const canRun = ['php', 'sql', 'js', 'python'].includes(P.kind);
    const runLabel = { sql: '▶ Run SQL', php: '▶ Run PHP + tests', js: '▶ Run JS + tests', python: '▶ Run Python + tests' }[P.kind];
    const runBtn = canRun ? h('button', { class: 'primary', onclick: async () => {
      runBtn.disabled = true; out.textContent = 'Running…';
      practiceOut = await ll.practiceRun({ kind: P.kind, code: ed.value });
      out.textContent = practiceOut; runBtn.disabled = false; saveDraft();
    } }, runLabel) : null;
    const revBtn = h('button', { onclick: async () => {
      revBtn.disabled = true; review.replaceChildren(spinner('Tutor is reviewing your answer…'));
      try { review.replaceChildren(h('div', { class: 'card' }, md(await ll.practiceReview({ code: ed.value, output: practiceOut })))); } catch (e) { review.replaceChildren(h('p', { class: 'error' }, e.message)); }
      revBtn.disabled = false;
    } }, '🧑‍🏫 Ask tutor to review');
    const hintBtn = h('button', { onclick: () => {
      if (hintsShown < P.hints.length) hintsShown++;
      hintsEl.replaceChildren(...P.hints.slice(0, hintsShown).map((x, i) => h('div', { class: 'card' }, h('strong', {}, `Hint ${i + 1}: `), md(x))));
    } }, '💡 Hint');
    holder.replaceChildren(
      h('h1', { dir: 'auto' }, P.title), h('span', { class: 'pill' }, P.kind), md(P.instructions_md),
      P.kind === 'sql' && P.setup_sql ? h('details', { class: 'qa' }, h('summary', {}, 'Database schema & data'), md('```sql\n' + P.setup_sql + '\n```')) : null,
      ed, h('div', { class: 'row', style: 'margin:10px 0' }, runBtn, revBtn, hintBtn, h('div', { class: 'spacer' }), nextBtn()),
      canRun ? out : null, hintsEl, review);
  }

  async function drawQuiz() {
    const holder = h('div', {}, spinner('Preparing your quiz…'));
    contentEl.append(holder);
    if (!quizState.quiz) {
      try {
        const r = await ll.quizGet();
        quizState.quiz = r.quiz; quizState.result = r.result; quizState.answers = { ...(r.answers || {}), ...quizState.answers };
      } catch (e) { holder.replaceChildren(h('p', { class: 'error' }, 'Quiz failed to load: ' + e.message), h('button', { onclick: () => draw() }, 'Retry')); return; }
    }
    if (tab !== 'quiz') return;
    const Q = quizState.quiz;
    const R = quizState.result;
    const items = Q.questions.map((q, i) => {
      const res = R && R.results.find((x) => x.id === q.id);
      const full = R && R.questions.find((x) => x.id === q.id);
      const cls = res ? (res.score >= 0.99 ? 'correct' : res.score > 0 ? 'partial' : 'wrong') : '';
      let input;
      if (q.type === 'mcq' || q.type === 'tf') {
        input = h('div', { class: q.type === 'tf' ? 'row' : '' }, (q.options || []).map((opt, oi) => {
          const radio = h('input', { type: 'radio', name: q.id, value: oi, disabled: !!R });
          if (String(quizState.answers[q.id]) === String(oi)) radio.checked = true;
          radio.addEventListener('change', () => { quizState.answers[q.id] = oi; saveDraft(); });
          const mark = R && full ? (oi === full.answer_index ? ' ✅' : String(quizState.answers[q.id]) === String(oi) ? ' ❌' : '') : '';
          return h('label', { class: 'opt', dir: 'auto' }, radio, inlineMd(opt), mark);
        }));
      } else {
        input = q.type === 'code' ? editor(quizState.answers[q.id] || '', { minHeight: '140px' }) : h('textarea', { rows: 4, dir: 'auto', value: quizState.answers[q.id] || '', placeholder: 'Your answer…' });
        input.addEventListener('input', () => { quizState.answers[q.id] = input.value; saveDraft(); });
        if (R) input.disabled = true;
      }
      const typeLabel = { mcq: 'multiple choice', tf: 'true / false', short: 'short answer', code: 'code' }[q.type] || q.type;
      return h('div', { class: `q ${cls}` },
        h('div', { class: 'row' }, h('strong', {}, `Q${i + 1}`), h('span', { class: 'pill' }, typeLabel), res ? h('span', { class: `pill ${cls === 'correct' ? 'ok' : cls === 'partial' ? 'warn' : 'bad'}` }, `${Math.round(res.score * 100)}%`) : null),
        md(q.prompt_md), input,
        res ? h('div', { style: 'margin-top:10px' }, md(res.feedback_md), full && full.explanation_md ? h('details', { class: 'qa' }, h('summary', {}, 'Explanation'), md(full.explanation_md)) : null) : null);
    });
    const answered = Q.questions.filter((q) => quizState.answers[q.id] !== undefined && quizState.answers[q.id] !== '').length;
    const submit = h('button', { class: 'primary', onclick: async () => {
      submit.disabled = true; submit.replaceChildren(h('span', { class: 'spinner' }), ' Grading…');
      try {
        quizState.result = await ll.quizSubmit(quizState.answers);
        if (quizState.result.passed) { passed = true; drawBanner(); }
      } catch (e) { alertBox('Grading failed: ' + e.message); }
      draw();
    } }, `Submit quiz (${answered}/${Q.questions.length} answered)`);
    let summary = null;
    if (R) {
      summary = h('div', { class: 'card', style: `border-color:${R.passed ? '#1f5a43' : '#5a2a33'}` },
        h('div', { class: 'row' }, h('div', { class: `score ${R.passed ? 'success' : 'error'}` }, `${R.percent}%`), h('div', {}, R.passed ? `Passed (≥ ${ctx.passPercent}%)` : `Need ${ctx.passPercent}% to pass`)),
        R.overall_feedback_md ? md(R.overall_feedback_md) : null,
        R.weak_points.length ? h('div', {}, h('strong', {}, 'Weak points: '), R.weak_points.join(' · ')) : null,
        h('div', { class: 'row', style: 'margin-top:12px' },
          R.passed ? h('button', { class: 'primary', onclick: () => ll.finish() }, 'Finish & unlock') : null,
          !R.passed ? h('button', { class: 'primary', onclick: () => askTutor(`I failed the quiz (${R.percent}%). My weak points: ${R.weak_points.join('; ')}. Re-explain these simply with examples.`) }, '🧑‍🏫 Explain my weak points') : null,
          h('button', { onclick: async () => { holder.replaceChildren(spinner('Generating a fresh quiz…')); const r = await ll.quizNew(); quizState = { quiz: r.quiz, result: null, answers: {} }; draw(); } }, '🔄 New quiz')));
    }
    holder.replaceChildren(h('h1', {}, 'Quiz'), h('p', { class: 'muted' }, `Pass with ${ctx.passPercent}% to finish. Your answers are saved as you go.`), summary, ...items, R ? null : submit);
  }

  function openReschedule() {
    const m = modal([h('h3', {}, 'Reschedule'), rescheduleForm({ slotKey: ctx.slotKey, left: ctx.reschedulesLeft, perWeek: ctx.reschedulesPerWeek, submit: ll.reschedule, onDone: () => m.remove() })]);
  }
  function openMaster() {
    const inp = h('input', { type: 'password', placeholder: 'Master code' });
    const err = h('div', { class: 'error' });
    const m = modal([h('h3', {}, '🔑 Master unlock'), h('p', { class: 'muted' }, 'For real emergencies or if the app misbehaves. Every use is logged.'), inp,
      h('div', { class: 'row', style: 'margin-top:12px' }, h('button', { class: 'danger', onclick: async () => { await persist(); if (!(await ll.masterUnlock(inp.value))) err.textContent = 'Wrong code.'; } }, 'Unlock'), h('button', { onclick: () => m.remove() }, 'Cancel')), err]);
    inp.focus();
  }

  window.addEventListener('beforeunload', () => saveDraft.flush());
  draw();
  drawTimer();
}

// ---------------- chat panel (always visible during the lock)
let askTutor = () => {};
function chatPanel(session, history) {
  const log = h('div', { class: 'chat' },
    h('div', { class: 'msg' }, h('div', { class: 'who' }, 'Tutor'), md(`👋 Ask me anything about **${session.title}**. If something isn't clear, ask me to explain it differently.`)),
    history.map((m) => h('div', { class: `msg ${m.role === 'user' ? 'me' : ''}` }, h('div', { class: 'who' }, m.role === 'user' ? 'You' : 'Tutor'), md(m.content))));
  const input = h('textarea', { placeholder: 'Ask the tutor… (Enter to send, Shift+Enter for new line)', dir: 'auto' });
  const send = h('button', { class: 'primary' }, 'Ask');
  async function doAsk(text) {
    text = (text || '').trim();
    if (!text) return;
    log.append(h('div', { class: 'msg me' }, h('div', { class: 'who' }, 'You'), md(text)));
    const pending = h('div', { class: 'msg' }, h('div', { class: 'who' }, 'Tutor'), h('span', { class: 'spinner' }), ' thinking…');
    log.append(pending);
    log.scrollTop = log.scrollHeight;
    send.disabled = true;
    try {
      const ans = await ll.ask(text);
      pending.replaceChildren(h('div', { class: 'who' }, 'Tutor'), md(ans));
    } catch (e) {
      pending.replaceChildren(h('div', { class: 'who' }, 'Tutor'), h('span', { class: 'error' }, 'Error: ' + e.message));
    }
    send.disabled = false;
    log.scrollTop = log.scrollHeight;
  }
  askTutor = doAsk;
  send.addEventListener('click', () => { const t = input.value; input.value = ''; doAsk(t); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send.click(); } });
  setTimeout(() => { log.scrollTop = log.scrollHeight; }, 50);
  return h('div', { class: 'side' }, h('h3', {}, '💬 Ask your tutor'), log, h('div', { class: 'chat-input' }, input, h('div', { class: 'row', style: 'margin-top:8px' }, h('div', { class: 'spacer' }), send)));
}

// ================================================================ PAUSED (small floating window)
async function renderPaused() {
  let ts = await ll.timerState();
  const left = h('div', { class: 'timer' });
  const pauseLeft = h('strong');
  const resume = h('button', { class: 'primary', onclick: async () => { resume.disabled = true; await ll.resume(); } }, '▶ Resume session');
  app.append(h('div', { class: 'reminder paused' },
    h('div', { class: 'row', style: 'margin-bottom:6px' }, brand('sm'), h('strong', {}, '⏸ paused')),
    h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Session time left'), left),
    h('p', { class: 'muted', style: 'margin:8px 0' }, 'Auto-resumes in ', pauseLeft, '.'),
    resume));
  const draw = () => {
    if (!ts) return;
    left.textContent = fmtTime(ts.remaining);
    pauseLeft.textContent = fmtTime(ts.pauseLeftMs - (Date.now() - ts.now));
  };
  setInterval(draw, 500);
  setInterval(async () => { ts = await ll.timerState(); }, 10000);
  draw();
}

// ================================================================ REMINDER
async function renderReminder() {
  const ctx = await ll.reminderContext(params.get('slot'));
  const body = h('div');
  const showMain = () => body.replaceChildren(
    h('p', { dir: 'auto' }, h('strong', {}, ctx.session ? ctx.session.title : 'Next topic'), h('br'), h('span', { class: 'muted' }, ctx.session ? `Phase ${ctx.session.phase} · ${ctx.session.type}` : '')),
    h('p', { class: 'muted' }, `Save your work. The session (${ctx.durationMin} min) starts automatically at the deadline. You can pause or extend it.`),
    h('div', { class: 'row' }, h('button', { class: 'primary', onclick: () => ll.reminderStartNow() }, '▶ Start now'), h('button', { onclick: () => ll.reminderClose() }, 'Got it'),
      h('button', { class: 'danger', onclick: () => body.replaceChildren(rescheduleForm({ slotKey: ctx.slot && ctx.slot.key, left: ctx.reschedulesLeft, perWeek: ctx.reschedulesPerWeek, submit: ll.reschedule, onDone: () => ll.reminderClose() })) }, 'Reschedule')));
  app.append(h('div', { class: 'reminder' }, h('div', { class: 'row', style: 'margin-bottom:6px' }, brand('sm')), h('h3', { style: 'margin-top:0' }, `Learning locks at ${ctx.slot ? ctx.slot.deadline : 'soon'}`), body));
  showMain();
}

// ================================================================ FORMS (shared by setup wizard and settings)
// Each returns { el, save: async () => {ok, error} }.

function profileForm(p) {
  const name = h('input', { value: p.name, placeholder: 'Your name' });
  const role = h('input', { value: p.role, placeholder: 'e.g. Backend engineer, 5 years' });
  const stack = h('textarea', { rows: 2, value: p.stack, placeholder: 'e.g. PHP/Laravel, MySQL, Redis, Docker' });
  const goals = h('textarea', { rows: 3, value: p.goals, placeholder: 'What do you want to be able to do? e.g. pass senior backend interviews in 3 months' });
  const weak = h('textarea', { rows: 2, value: p.weakAreas, placeholder: 'Topics you find hard' });
  const domain = h('input', { value: p.domain, placeholder: 'e.g. e-commerce, LMS, fintech' });
  const language = select([['en', 'English'], ['ar-en', 'Arabic / English mix'], ['ar', 'Arabic'], ['custom', 'Other (describe)']], p.language);
  const custom = h('input', { value: p.languageCustom, placeholder: 'e.g. Write in French, keep code in English', style: p.language === 'custom' ? '' : 'display:none' });
  language.addEventListener('change', () => { custom.style.display = language.value === 'custom' ? '' : 'none'; });
  const notes = h('textarea', { rows: 4, value: p.notes, placeholder: 'Anything else the tutor should know (optional)', dir: 'auto' });
  const el = h('div', { class: 'form' },
    h('div', { class: 'grid2' }, field('Name', name), field('Role / experience', role)),
    field('Stack you use', stack), field('Goals', goals), field('Weak areas', weak),
    h('div', { class: 'grid2' }, field('Example domain', domain), field('Tutor language', h('div', {}, language, custom))),
    field('Notes for the tutor', notes));
  return { el, save: () => ll.saveProfile({ name: name.value, role: role.value, stack: stack.value, goals: goals.value, weakAreas: weak.value, domain: domain.value, language: language.value, languageCustom: custom.value, notes: notes.value }), goals: () => goals.value };
}

function aiForm(settings, providers) {
  const a = settings.ai;
  const provider = select(providers.map((p) => [p.id, p.label]), a.provider);
  const model = h('input', { value: a.model, placeholder: 'default' });
  const key = h('input', { type: 'password', placeholder: '' });
  const baseUrl = h('input', { value: a.baseUrl, placeholder: 'https://openrouter.ai/api/v1' });
  const claudePath = h('input', { value: a.claudePath, placeholder: 'auto-detect' });
  const res = status();
  const keyName = () => (providers.find((p) => p.id === provider.value) || {}).needsKey ? provider.value : null;
  const help = h('div', { class: 'muted small' });
  const rows = { key: field('API key', key), baseUrl: field('Base URL', baseUrl, 'For OpenAI-compatible servers. Ollama: http://localhost:11434/v1'), claudePath: field('Claude CLI path', claudePath, 'Leave empty to auto-detect `claude`.') };
  function sync() {
    const p = providers.find((x) => x.id === provider.value) || {};
    const k = keyName();
    rows.key.style.display = k ? '' : 'none';
    key.placeholder = k && a.keys[k] ? '•••••• saved (leave empty to keep)' : 'paste your API key';
    rows.baseUrl.style.display = provider.value === 'compatible' ? '' : 'none';
    rows.claudePath.style.display = provider.value === 'claude-cli' ? '' : 'none';
    model.placeholder = p.defaultModel ? `default: ${p.defaultModel}` : (provider.value === 'claude-cli' ? 'default: your Claude Code model (e.g. sonnet, opus)' : 'model name');
    help.replaceChildren(md({
      'claude-cli': 'Uses the **Claude Code** CLI and your Claude subscription. Install Claude Code and run `claude` once to log in.',
      anthropic: 'Uses the Anthropic API. Create a key at **console.anthropic.com → API keys**.',
      openai: 'Uses the OpenAI API. Create a key at **platform.openai.com → API keys**.',
      gemini: 'Uses the Gemini API. Create a key at **aistudio.google.com → Get API key**.',
      compatible: 'Any server that speaks the OpenAI Chat Completions API: OpenRouter, Groq, Together, DeepSeek, Mistral, Ollama, LM Studio… Set the base URL and model.',
    }[provider.value] || ''));
  }
  provider.addEventListener('change', sync);
  sync();
  const values = () => ({ provider: provider.value, model: model.value.trim(), baseUrl: baseUrl.value.trim(), claudePath: claudePath.value.trim() });
  const testBtn = h('button', { onclick: async () => {
    testBtn.disabled = true; res.className = 'muted status'; res.textContent = 'Testing… (can take ~30s)';
    const r = await ll.testAi({ ...values(), apiKey: key.value || '__keep__' });
    setStatus(res, r, `✅ Connected (${r.detail || 'ok'})`);
    testBtn.disabled = false;
  } }, 'Test connection');
  const el = h('div', { class: 'form' }, field('Provider', provider), help, h('div', { class: 'grid2' }, field('Model', model), rows.key), rows.baseUrl, rows.claudePath, h('div', { class: 'row' }, testBtn, res));
  return {
    el,
    save: () => {
      const k = keyName();
      return ll.saveSettings({ ai: values(), ...(k && key.value ? { keys: { [k]: key.value } } : {}) });
    },
  };
}

function scheduleForm(settings) {
  const sch = settings.schedule;
  const dayBoxes = WEEK.map((i) => { const cb = h('input', { type: 'checkbox', checked: sch.days.includes(i) }); cb.dataset.d = i; return h('label', { class: 'check' }, cb, ' ', DAY_NAMES[i]); });
  const windowStart = h('input', { type: 'time', value: sch.windowStart });
  const deadline = h('input', { type: 'time', value: sch.deadline });
  const reminder = num(sch.reminderMin, 0, 120);
  const practiceDay = select(WEEK.map((i) => [i, DAY_NAMES[i]]), sch.practiceDay);
  const el = h('div', { class: 'form' },
    h('div', { class: 'days' }, h('strong', {}, 'Learning days: '), dayBoxes),
    h('div', { class: 'row', style: 'margin-top:10px' },
      field('Available from', windowStart, 'Start today\'s session any time after this'),
      field('Deadline', deadline, 'If not started by now, it starts automatically'),
      field('Reminder (min before)', reminder), field('Practice day', practiceDay)));
  return {
    el,
    save: () => ll.saveSettings({ schedule: {
      days: dayBoxes.map((l) => l.querySelector('input')).filter((c) => c.checked).map((c) => Number(c.dataset.d)),
      windowStart: windowStart.value, deadline: deadline.value, reminderMin: Number(reminder.value), practiceDay: Number(practiceDay.value),
    } }),
  };
}

function sessionForm(settings) {
  const se = settings.session;
  const q = settings.quiz;
  const t = settings.timer;
  const duration = num(se.durationMin, 5, 240);
  const lessonLength = select([['short', 'Short (~7 min read)'], ['standard', 'Standard (~12 min)'], ['deep', 'Deep (~18 min)']], se.lessonLength);
  const practice = checkbox('Include a hands-on practice exercise', se.includePractice);
  const count = num(q.count, 1, 20);
  const types = Object.fromEntries([['mcq', 'Multiple choice'], ['tf', 'True / false'], ['short', 'Short written answer'], ['code', 'Code']].map(([k, l]) => [k, checkbox(l, q.types[k])]));
  const pass = num(q.passPercent, 0, 100);
  const extStep = num(t.extendStepMin, 1, 120);
  const maxExt = num(t.maxExtensions, 0, 50);
  const maxPause = num(t.maxPauseMin, 0, 600);
  const grace = num(t.graceSec, 15, 600);
  const el = h('div', { class: 'form' },
    h('h4', {}, 'Session'),
    h('div', { class: 'row' }, field('Duration (min)', duration), field('Lesson length', lessonLength)), practice.el,
    h('h4', {}, 'Quiz'),
    h('div', { class: 'row' }, field('Questions', count), field('Pass %', pass)),
    h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Question types:'), Object.values(types).map((x) => x.el)),
    h('p', { class: 'muted small' }, 'Multiple choice and true/false are graded instantly. Written and code answers are graded by the AI (slower).'),
    h('h4', {}, 'Time flexibility'),
    h('div', { class: 'row' }, field('Extend step (min)', extStep), field('Max extensions', maxExt, '0 = unlimited'), field('Pause budget (min)', maxPause, 'per session · 0 = no pause'), field('Time-up answer window (s)', grace, 'then answers are saved automatically')));
  return {
    el,
    save: () => ll.saveSettings({
      session: { durationMin: Number(duration.value), lessonLength: lessonLength.value, includePractice: practice.input.checked },
      quiz: { count: Number(count.value), passPercent: Number(pass.value), types: Object.fromEntries(Object.entries(types).map(([k, v]) => [k, v.input.checked])) },
      timer: { extendStepMin: Number(extStep.value), maxExtensions: Number(maxExt.value), maxPauseMin: Number(maxPause.value), graceSec: Number(grace.value) },
    }),
  };
}

function systemForm(d) {
  const st = d.settings;
  const lockMode = select([['strict', 'Strict: kiosk lock, blocks app switching'], ['soft', 'Soft: full-screen window only']], st.lockMode);
  const auto = checkbox('Start LearnLock when I log in', st.autostart);
  const resPerWeek = num(st.reschedulesPerWeek, 0, 14);
  const focusOn = checkbox('Turn on a macOS Focus during sessions (silences notifications)', st.focus.enabled);
  const el = h('div', { class: 'form' },
    h('div', { class: 'row' }, field('Lock strength', lockMode, d.platform === 'linux' ? 'Soft is recommended on Linux.' : ''), field('Reschedules per week', resPerWeek)),
    d.autostart.supported ? auto.el : h('p', { class: 'muted small' }, 'Start at login is available in the installed app (not in development mode).'),
    d.focusSupported ? h('div', {}, focusOn.el, h('p', { class: 'muted small' }, 'Needs two Shortcuts: "LearnLock Focus On" and "LearnLock Focus Off" (see the README).')) : null);
  return {
    el,
    save: () => ll.saveSettings({ lockMode: lockMode.value, reschedulesPerWeek: Number(resPerWeek.value), ...(d.autostart.supported ? { autostart: auto.input.checked } : {}), ...(d.focusSupported ? { focus: { enabled: focusOn.input.checked } } : {}) }),
  };
}

// Roadmap chooser: bundled / AI from goals / upload. Calls onSaved() after a roadmap is saved.
function roadmapPanel({ current, goals, onSaved }) {
  const out = h('div');
  const msg = status();
  const progress = h('div', { class: 'muted' });
  const off = ll.onRoadmapProgress((m) => { progress.textContent = m; });
  void off;

  const useBundled = h('button', { onclick: async () => { preview(await ll.roadmapBundled()); } }, 'Preview');

  const goalsTa = h('textarea', { rows: 3, value: goals ? goals() : '', placeholder: 'e.g. Become a senior React developer: hooks internals, performance, testing, system design for frontend' });
  const weeks = num(12, 1, 104, '70px');
  const perWeek = num(5, 1, 7, '60px');
  const buildBtn = h('button', { class: 'primary', onclick: async () => {
    if (!goalsTa.value.trim()) { setStatus(msg, { ok: false, error: 'Describe your goals first.' }); return; }
    buildBtn.disabled = true; out.replaceChildren(spinner('Building your roadmap with AI… (1–3 minutes)'), progress);
    const r = await ll.roadmapBuild({ goals: goalsTa.value, weeks: Number(weeks.value), sessionsPerWeek: Number(perWeek.value) });
    buildBtn.disabled = false;
    if (!r.ok) { out.replaceChildren(h('p', { class: 'error' }, r.error)); return; }
    preview(r.curriculum);
  } }, '✨ Build with AI');

  const file = h('input', { type: 'file', accept: '.json,.md,.markdown,.txt' });
  const paste = h('textarea', { rows: 5, placeholder: 'Or paste your roadmap here (Markdown / plain text / JSON)', dir: 'auto' });
  file.addEventListener('change', async () => { const f = file.files[0]; if (f) paste.value = await f.text(); });
  const convertBtn = h('button', { class: 'primary', onclick: async () => {
    const text = paste.value.trim();
    if (!text) { setStatus(msg, { ok: false, error: 'Choose a file or paste a roadmap first.' }); return; }
    convertBtn.disabled = true;
    let r;
    if (/^[[{]/.test(text)) r = await ll.roadmapFromJson(text);
    else { out.replaceChildren(spinner('Converting your roadmap into daily sessions… (1–3 minutes)'), progress); r = await ll.roadmapBuild({ text, weeks: Number(weeks.value), sessionsPerWeek: Number(perWeek.value) }); }
    convertBtn.disabled = false;
    if (!r.ok) { out.replaceChildren(h('pre', { class: 'error', style: 'white-space:pre-wrap' }, r.error)); return; }
    preview(r.curriculum);
  } }, 'Use this roadmap');

  function preview(cur) {
    const c = JSON.parse(JSON.stringify(cur));
    const list = h('div', { class: 'roadmap-edit' });
    const title = h('input', { value: c.title, style: 'width:100%' });
    function drawList() {
      list.replaceChildren(...c.phases.map((p) => {
        const ss = c.sessions.filter((s) => s.phase === p.phase);
        return h('details', { class: 'qa', open: p.phase === c.phases[0].phase },
          h('summary', {}, `${p.phase}. ${p.name} (${ss.length})`),
          h('table', { class: 'list' }, ss.map((s) => {
            const i = c.sessions.indexOf(s);
            const t = h('input', { value: s.title, style: 'width:100%' });
            t.addEventListener('input', () => { s.title = t.value; });
            const type = select([['learn', 'learn'], ['practice', 'practice'], ['mock', 'mock']], s.type);
            type.addEventListener('change', () => { s.type = type.value; if (s.type === 'practice' && !s.practiceKind) s.practiceKind = 'design'; });
            return h('tr', {},
              h('td', { style: 'width:60%' }, t, h('div', { class: 'muted small', dir: 'auto' }, s.objectives.join(' · '))),
              h('td', {}, type),
              h('td', { style: 'white-space:nowrap' },
                h('button', { title: 'Move up', disabled: i === 0 || c.sessions[i - 1].phase !== s.phase, onclick: () => { [c.sessions[i - 1], c.sessions[i]] = [c.sessions[i], c.sessions[i - 1]]; drawList(); } }, '↑'),
                h('button', { title: 'Remove', onclick: () => { c.sessions.splice(i, 1); drawList(); } }, '✕')));
          })));
      }));
    }
    drawList();
    const save = h('button', { class: 'primary', onclick: async () => {
      c.title = title.value || c.title;
      c.sessions = c.sessions.map((s, i) => ({ ...s, id: `S${String(i + 1).padStart(3, '0')}` }));
      save.disabled = true;
      const r = await ll.roadmapSave(c);
      save.disabled = false;
      setStatus(msg, r, '✅ Roadmap saved.');
      if (r.ok) { out.replaceChildren(h('p', { class: 'success' }, `✅ Saved "${c.title}" (${c.sessions.length} sessions).`)); onSaved && onSaved(); }
    } }, 'Save this roadmap');
    out.replaceChildren(h('div', { class: 'card inner' },
      h('div', { class: 'row' }, h('strong', {}, 'Preview'), h('span', { class: 'muted' }, `${c.sessions.length} sessions · ${c.phases.length} phases`), h('div', { class: 'spacer' }), save, msg),
      field('Title', title), list));
  }

  return h('div', { class: 'form' },
    current ? h('p', {}, 'Current: ', h('strong', {}, current.title), h('span', { class: 'muted' }, ` · ${current.count} sessions${current.source ? ` · ${current.source}` : ''}`), ' ', h('button', { class: 'link', onclick: () => ll.roadmapExport() }, 'Export JSON')) : null,
    h('div', { class: 'grid3' },
      h('div', { class: 'card inner' }, h('h4', {}, '📦 Built-in'), h('p', { class: 'muted small' }, 'Senior Backend / Team Lead track: PHP/Laravel, SQL, Redis, search, distributed systems, leadership (213 sessions).'), useBundled),
      h('div', { class: 'card inner' }, h('h4', {}, '✨ Build from my goals'), h('p', { class: 'muted small' }, 'The AI designs phases and daily sessions for you. Uses your profile.'), goalsTa,
        h('div', { class: 'row' }, 'Weeks', weeks, 'Sessions/week', perWeek), buildBtn),
      h('div', { class: 'card inner' }, h('h4', {}, '📄 Upload my roadmap'), h('p', { class: 'muted small' }, 'A .md / .txt roadmap is split into daily sessions by the AI. A .json in LearnLock format is used as-is.'), file, paste, convertBtn)),
    msg, out);
}

// ================================================================ SETUP WIZARD
async function renderSetup() {
  const d = await ll.dashData();
  const S0 = await ll.setupState();
  const steps = [
    { title: 'About you', make: () => profileForm(d.profile), hint: 'The tutor adapts explanations, examples and the roadmap to you.' },
    { title: 'AI provider', make: () => aiForm(d.settings, d.providers), hint: 'Pick the AI that writes your lessons, quizzes and answers. Test the connection before continuing.' },
    { title: 'Roadmap', make: null, hint: 'What will you learn? Use the built-in track, let the AI build one from your goals, or upload your own.' },
    { title: 'Schedule', make: () => scheduleForm(d.settings), hint: 'Start each day\'s session whenever it suits you inside the window. If you haven\'t started by the deadline, it starts automatically.' },
    { title: 'Session & quiz', make: () => sessionForm(d.settings), hint: 'Shorter sessions and multiple-choice quizzes keep it quick. You can change this any time.' },
    { title: 'Finish', make: null, hint: '' },
  ];
  let i = 0;
  let profile = null;
  const body = h('div');
  const nav = h('div', { class: 'row', style: 'margin-top:18px' });
  const msg = status();
  const crumbs = h('div', { class: 'row crumbs' });

  async function show() {
    crumbs.replaceChildren(...steps.map((s, k) => h('span', { class: `pill ${k === i ? 'ok' : ''}` }, `${k + 1}. ${s.title}`)));
    const step = steps[i];
    msg.textContent = '';
    let form = null;
    if (i === 2) {
      const cur = (await ll.dashData()).curriculum;
      body.replaceChildren(h('p', { class: 'muted' }, step.hint), roadmapPanel({ current: cur, goals: profile && profile.goals, onSaved: () => {} }));
    } else if (i === steps.length - 1) {
      const a = h('input', { type: 'password', placeholder: 'Master code (min 6 characters)' });
      const b = h('input', { type: 'password', placeholder: 'Repeat master code' });
      const sys = systemForm(d);
      form = { save: async () => {
        if (!S0.hasMaster || a.value) { if (a.value !== b.value) return { ok: false, error: 'Codes do not match.' }; if (a.value.length < 6) return { ok: false, error: 'Master code must be at least 6 characters.' }; }
        const r = await sys.save();
        if (!r.ok) return r;
        return ll.setupFinish({ code: a.value });
      } };
      body.replaceChildren(
        h('div', { class: 'card inner' }, h('h4', {}, '🔑 Master code'),
          h('p', { class: 'muted' }, 'The only way to leave a session early without passing the quiz. Choose something you won\'t type casually.'),
          S0.hasMaster ? h('p', { class: 'muted' }, 'A master code is already set. Leave empty to keep it.') : null,
          h('div', { class: 'row' }, a, b)),
        h('div', { class: 'card inner' }, h('h4', {}, '⚙️ System'), sys.el),
        d.focusSupported ? h('div', { class: 'card inner' }, h('h4', {}, '🔕 Focus (optional, macOS)'),
          md('1. **System Settings → Focus → +** → Custom → name it **Learning**. Turn on **Share Across Devices** to silence your iPhone too.\n2. In **Shortcuts**, create **LearnLock Focus On** (*Set Focus → Learning On*) and **LearnLock Focus Off** (*Set Focus → Learning Off*).'),
          (() => { const r = h('span', { class: 'muted' }); return h('div', { class: 'row' }, h('button', { onclick: async () => { r.textContent = 'Testing…'; const x = await ll.testFocus(); r.textContent = x.on && x.off ? '✅ Focus shortcuts work' : '❌ Shortcuts not found — you can fix this later'; } }, 'Test Focus'), r); })()) : null);
    } else {
      form = step.make();
      if (i === 0) profile = form;
      body.replaceChildren(h('p', { class: 'muted' }, step.hint), form.el);
    }
    const last = i === steps.length - 1;
    nav.replaceChildren(
      i > 0 ? h('button', { onclick: () => { i--; show(); } }, '← Back') : null,
      h('div', { class: 'spacer' }), msg,
      h('button', { class: 'primary', onclick: async () => {
        if (form) { const r = await form.save(); if (!r.ok) { setStatus(msg, r); return; } }
        if (!last) { i++; show(); }
      } }, last ? 'Finish setup' : 'Next →'));
  }

  app.append(h('div', { class: 'dash' }, h('h1', { class: 'row' }, 'Welcome to ', brand('lg')), h('p', { class: 'muted' }, 'A daily, focused learning session with an AI tutor. Setup takes about 3 minutes.'), crumbs, h('div', { class: 'card' }, body, nav)));
  show();
}

// ================================================================ DASHBOARD
async function renderDashboard(tabArg) {
  const d = await ll.dashData();
  app.replaceChildren();
  let tab = tabArg || params.get('tab') || 'home';
  const st = d.settings;
  const pct = d.progress.total ? Math.round((d.progress.doneCount / d.progress.total) * 100) : 0;
  const nextOpen = d.upcoming.find((u) => !u.status);
  const TABS = [['home', '🏠 Today'], ['roadmap', '🗺 Roadmap'], ['settings', '⚙️ Settings'], ['history', '📜 History']];
  const tabsEl = h('div', { class: 'tabs' });
  const body = h('div');
  const drawTabs = () => tabsEl.replaceChildren(...TABS.map(([k, l]) => h('button', { class: tab === k ? 'active' : '', onclick: () => { tab = k; drawTabs(); draw(); } }, l)));

  function todayCard() {
    const t = d.today;
    let line;
    let btn;
    if (d.active) { line = 'A session is in progress (maybe paused).'; btn = null; }
    else if (t.open) { line = `Start any time${t.open.windowStart !== '00:00' ? ` from ${t.open.windowStart}` : ''} · it starts automatically at ${t.open.deadline}`; btn = h('button', { class: 'primary big', onclick: () => ll.startNow() }, '▶ Start today\'s session now'); }
    else if (t.done) { line = `Today's session is done (${t.status || 'done'}). Want more?`; btn = h('button', { onclick: () => ll.startNow() }, '▶ Learn ahead (extra session)'); }
    else { line = 'No session scheduled today.'; btn = h('button', { onclick: () => ll.startNow() }, '▶ Start a session anyway'); }
    return h('div', { class: 'card today' },
      h('div', { class: 'muted' }, 'Today'),
      h('h2', { dir: 'auto', style: 'margin:4px 0' }, d.next ? d.next.title : 'All done 🎓'),
      d.next ? h('div', { class: 'row' }, h('span', { class: 'pill' }, `${d.next.id} · Phase ${d.next.phase}`), h('span', { class: 'pill' }, d.next.type), d.sessions.find((s) => s.id === d.next.id && s.hasDraft) ? h('span', { class: 'pill ok' }, 'saved answers waiting') : null) : null,
      h('p', { class: 'muted' }, line, ` · ${st.session.durationMin} min, pause up to ${st.timer.maxPauseMin} min, extend +${st.timer.extendStepMin} min`),
      btn);
  }

  function home() {
    return [
      !d.focusShortcutsOk ? h('div', { class: 'card', style: 'border-color:#5c4520' }, h('strong', { class: 'pill warn' }, 'Focus not configured'), ' Create the Shortcuts "LearnLock Focus On" and "LearnLock Focus Off", or turn Focus off in Settings.') : null,
      todayCard(),
      h('div', { class: 'grid' },
        h('div', { class: 'card stat' }, h('div', { class: 'muted' }, 'Progress'), h('div', { class: 'v' }, `${d.progress.doneCount}/${d.progress.total}`), h('div', { class: 'bar' }, h('i', { style: `width:${pct}%` }))),
        h('div', { class: 'card stat' }, h('div', { class: 'muted' }, 'Streak'), h('div', { class: 'v' }, `${d.progress.streak} 🔥`)),
        h('div', { class: 'card stat' }, h('div', { class: 'muted' }, 'Reschedules left this week'), h('div', { class: 'v' }, `${d.reschedulesLeft}/${st.reschedulesPerWeek}`)),
        h('div', { class: 'card stat' }, h('div', { class: 'muted' }, 'Roadmap'), h('div', { dir: 'auto' }, d.curriculum.title))),
      h('div', { class: 'card' }, h('h3', {}, 'Upcoming'),
        h('table', { class: 'list' }, d.upcoming.map((u) => h('tr', {},
          h('td', {}, `${DAY_NAMES[new Date(u.date + 'T00:00').getDay()]} ${u.date}`),
          h('td', {}, u.makeup ? `by ${u.deadline}` : `${u.windowStart}–${u.deadline}`),
          h('td', {}, u.makeup ? h('span', { class: 'pill warn' }, 'rescheduled') : ''),
          h('td', {}, u.status ? h('span', { class: `pill ${u.status === 'passed' || u.status === 'saved' ? 'ok' : 'warn'}` }, u.status) : ''),
          h('td', {}, u === nextOpen ? h('button', { onclick: () => { const m = modal([h('h3', {}, `Reschedule ${u.date}`), rescheduleForm({ slotKey: u.key, left: d.reschedulesLeft, perWeek: st.reschedulesPerWeek, submit: ll.dashReschedule, onDone: () => { m.remove(); renderDashboard(tab); } })]); } }, 'Reschedule') : ''))))),
      h('div', { class: 'card' }, h('h3', {}, 'Recent mistakes (error log)'),
        d.progress.errorLog.length ? h('ul', {}, d.progress.errorLog.slice(-10).reverse().map((e) => h('li', { dir: 'auto' }, `${e.date} · ${e.topic}: ${e.mistake}`))) : h('p', { class: 'muted' }, 'None yet.')),
    ];
  }

  function roadmapTab() {
    return [
      h('div', { class: 'card' }, h('h3', {}, `${d.curriculum.title}`),
        d.phases.map((p) => h('div', { style: 'margin:8px 0' }, h('div', { class: 'row' }, h('span', {}, `${p.phase}. ${p.name}`), h('div', { class: 'spacer' }), h('span', { class: 'muted' }, `${p.done}/${p.total}`)), h('div', { class: 'bar' }, h('i', { style: `width:${p.total ? Math.round((p.done / p.total) * 100) : 0}%` })))),
        h('details', { class: 'qa' }, h('summary', {}, 'All sessions'), h('table', { class: 'list' }, d.sessions.map((s) => h('tr', {}, h('td', {}, s.id), h('td', {}, s.phase), h('td', { dir: 'auto' }, s.title), h('td', {}, s.type), h('td', {}, s.done ? '✅' : s.incomplete ? '⏳ continue' : '')))))),
      h('div', { class: 'card' }, h('h3', {}, 'Change roadmap'),
        h('p', { class: 'muted small' }, 'Progress is kept per roadmap: switching back restores it.'),
        roadmapPanel({ current: d.curriculum, goals: () => d.profile.goals, onSaved: () => setTimeout(() => renderDashboard('roadmap'), 800) })),
    ];
  }

  function section(title, form, note) {
    const msg = status();
    return h('div', { class: 'card' }, h('h3', {}, title), note ? h('p', { class: 'muted small' }, note) : null, form.el,
      h('div', { class: 'row', style: 'margin-top:12px' }, h('button', { class: 'primary', onclick: async () => { const r = await form.save(); setStatus(msg, r); } }, 'Save'), msg));
  }

  function settingsTab() {
    const master = (() => {
      const o = h('input', { type: 'password', placeholder: 'Current code' }); const n = h('input', { type: 'password', placeholder: 'New code' }); const m2 = status();
      return h('div', { class: 'card' }, h('h3', {}, '🔑 Master code'), h('div', { class: 'row' }, o, n, h('button', { onclick: async () => { const r = await ll.changeMaster({ oldCode: o.value, newCode: n.value }); setStatus(m2, r, 'Changed.'); } }, 'Change'), m2));
    })();
    return [
      section('🗓 Schedule', scheduleForm(st), 'Schedule changes are blocked in the hour before your deadline.'),
      section('⏱ Session, quiz & time', sessionForm(st), 'Changing quiz or lesson settings regenerates content for upcoming sessions.'),
      section('🤖 AI provider', aiForm(st, d.providers)),
      section('👤 Profile', profileForm(d.profile)),
      section('🖥 System', systemForm(d)),
      master,
      h('div', { class: 'card' }, h('h3', {}, '🧪 Try it'), h('p', { class: 'muted' }, 'Run a 3-minute test session. Progress is not recorded.'), h('button', { onclick: () => ll.startTest() }, 'Start a test session')),
    ];
  }

  function historyTab() {
    return [
      h('div', { class: 'card' }, h('h3', {}, 'Reschedules'),
        d.reschedules.length ? h('table', { class: 'list' }, d.reschedules.map((r) => h('tr', {}, h('td', {}, new Date(r.at).toLocaleString()), h('td', {}, `→ ${r.toDate} ${r.toTime}`), h('td', { dir: 'auto' }, r.reason)))) : h('p', { class: 'muted' }, 'No reschedules.')),
      h('div', { class: 'card' }, h('h3', {}, 'Quiz history'),
        d.progress.quizHistory.length ? h('table', { class: 'list' }, d.progress.quizHistory.slice(-20).reverse().map((q) => h('tr', {}, h('td', {}, new Date(q.date).toLocaleString()), h('td', {}, q.sessionId), h('td', {}, `${q.score}%`), h('td', {}, q.passed ? '✅' : '❌')))) : h('p', { class: 'muted' }, 'No quizzes yet.')),
      h('div', { class: 'card' }, h('h3', {}, 'Time & master code'),
        h('p', {}, `Extensions used overall: ${d.extensionsCount}`),
        d.masterUses.length ? h('p', { class: 'error' }, `Master code used ${d.masterUses.length}× — last ${new Date(d.masterUses[0].at).toLocaleString()}`) : h('p', { class: 'muted' }, 'Master code never used.')),
    ];
  }

  function draw() {
    body.replaceChildren(...({ home, roadmap: roadmapTab, settings: settingsTab, history: historyTab }[tab] || home)());
  }

  app.append(h('div', { class: 'dash' },
    h('div', { class: 'row' }, h('h1', {}, brand('lg')), h('div', { class: 'spacer' }), tabsEl),
    body));
  drawTabs();
  draw();
}

// ================================================================ boot
if (MODE === 'lock') renderLock();
else if (MODE === 'blackout') { document.body.classList.add('blackout'); app.append(h('div', { style: 'height:100vh;display:flex;align-items:center;justify-content:center;gap:14px;color:#555;font-size:22px;opacity:.6' }, h('img', { src: 'logo.svg', alt: '', style: 'height:40px' }), 'Learning time')); }
else if (MODE === 'reminder') renderReminder();
else if (MODE === 'paused') renderPaused();
else if (MODE === 'setup') renderSetup();
else if (MODE === 'dashboard') { renderDashboard(); ll.onDashTab((t) => renderDashboard(t)); }
