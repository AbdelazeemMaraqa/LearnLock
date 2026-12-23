/* global marked, hljs, ll, t, setLang, LANG, Bidi */
const params = new URLSearchParams(location.search);
const MODE = params.get('mode') || 'lock';
const app = document.getElementById('app');
let TEXT_DIR = 'auto'; // lesson/chat text direction: auto | rtl | ltr (settings.display.textDir)

// ---------------------------------------------------------------- helpers
// DOM append/replaceChildren stringify null -> "null"; drop null/false children instead.
for (const fn of ['append', 'replaceChildren']) {
  const orig = Element.prototype[fn];
  Element.prototype[fn] = function (...kids) { return orig.apply(this, kids.flat().filter((k) => k != null && k !== false && k !== '')); };
}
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

// ---- bidi: readable mixed Arabic/English (see bidi.js)
const BIDI_BLOCKS = 'p,li,ul,ol,h1,h2,h3,h4,h5,blockquote,td,th,summary,label.opt,.bidi';
function textNoCode(el) {
  let s = '';
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) if (!n.parentElement.closest('code,pre')) s += n.nodeValue;
  return s;
}
// Inside right-to-left lines, wrap English runs so "Laravel Queue (Redis)" stays together and punctuation stays on the Arabic side.
function isolateLatin(block) {
  const w = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  const nodes = [];
  for (let n = w.nextNode(); n; n = w.nextNode()) if (!n.parentElement.closest('code,pre,.ltr-run,input,textarea')) nodes.push(n);
  for (const n of nodes) {
    const text = n.nodeValue;
    const parts = [];
    let last = 0;
    for (const m of text.matchAll(Bidi.LTR_RUN)) {
      const r = Bidi.trimRun(m[0]);
      if (!r || !/[A-Za-z]/.test(r)) continue;
      const start = m.index + m[0].indexOf(r);
      parts.push(text.slice(last, start), h('span', { class: 'ltr-run', dir: 'ltr' }, r));
      last = start + r.length;
    }
    if (!parts.length) continue;
    parts.push(text.slice(last));
    n.replaceWith(...parts.filter((p) => p !== ''));
  }
}
function applyBidi(root) {
  if (!root) return root;
  const els = [...(root.matches && root.matches(BIDI_BLOCKS) ? [root] : []), ...root.querySelectorAll(BIDI_BLOCKS)];
  for (const el of els) {
    if (el.closest('pre')) continue;
    const d = TEXT_DIR === 'auto' ? Bidi.dirFor(textNoCode(el)) : TEXT_DIR;
    if (d) el.setAttribute('dir', d); else el.removeAttribute('dir');
    if (d === 'rtl' && !/^(UL|OL)$/.test(el.tagName)) isolateLatin(el);
  }
  return root;
}
function dirBtn(scope) {
  const b = h('button', { class: 'dir-btn' });
  const label = () => { b.title = t('dir.' + TEXT_DIR); b.textContent = `⇄ ${t('dir.short.' + TEXT_DIR)}`; };
  label();
  b.addEventListener('click', () => {
    TEXT_DIR = { auto: 'rtl', rtl: 'ltr', ltr: 'auto' }[TEXT_DIR];
    ll.saveSettings({ display: { textDir: TEXT_DIR } });
    applyBidi(scope());
    label();
  });
  return b;
}

// Typing areas: pick the direction from what is typed (dir="auto" follows only the first letter).
function liveDir(ta) {
  const set = () => { const d = TEXT_DIR === 'auto' ? Bidi.dirFor(ta.value) : TEXT_DIR; ta.setAttribute('dir', d || (LANG === 'ar' ? 'rtl' : 'ltr')); };
  ta.addEventListener('input', set);
  set();
  return ta;
}

const inlineMd = (text) => { const s = h('span', { class: 'bidi' }); s.innerHTML = marked.parseInline(text || ''); return applyBidi(s); };
marked.setOptions({ gfm: true, breaks: false });
function md(text) {
  const div = h('div', { class: 'md' });
  div.innerHTML = marked.parse(text || '');
  div.querySelectorAll('pre code').forEach((c) => { try { hljs.highlightElement(c); } catch { /* ignore */ } });
  div.querySelectorAll('a').forEach((a) => a.addEventListener('click', (e) => e.preventDefault()));
  return applyBidi(div);
}
// Element holding user/AI text whose direction is detected from its content.
const bt = (tag, attrs, text) => applyBidi(h(tag, { ...attrs, class: `${attrs && attrs.class ? attrs.class + ' ' : ''}bidi` }, text));

const spinner = (txt) => h('div', { class: 'loading' }, h('span', { class: 'spinner' }), ' ', txt);
function modal(content, { dismissable = true } = {}) {
  const bg = h('div', { class: 'modal-bg' }, h('div', { class: 'modal' }, content));
  if (dismissable) bg.addEventListener('click', (e) => { if (e.target === bg) bg.remove(); });
  document.body.append(bg);
  return bg;
}
function confirmBox(title, text, okLabel) {
  return new Promise((resolve) => {
    const done = (v) => { m.remove(); resolve(v); };
    const m = modal([h('h3', {}, title), text ? bt('p', {}, text) : null,
      h('div', { class: 'row', style: 'margin-top:14px' }, h('button', { class: 'primary', onclick: () => done(true) }, okLabel || t('common.ok')), h('button', { onclick: () => done(false) }, t('common.cancel')))], { dismissable: false });
  });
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
// Brand: mark + "LearnLock" wordmark (Learn regular, Lock bold). Always left-to-right.
const brand = (size = 'md') => h('span', { class: `brand ${size}`, dir: 'ltr' }, h('img', { src: 'logo.svg', alt: '' }), h('span', { class: 'wordmark' }, h('span', {}, 'Learn'), h('b', {}, 'Lock')));
const dayName = (i) => t('day.' + i);
const WEEK = [6, 0, 1, 2, 3, 4, 5];
function debounce(fn, ms) { let tm; const d = (...a) => { clearTimeout(tm); tm = setTimeout(() => fn(...a), ms); }; d.flush = (...a) => { clearTimeout(tm); return fn(...a); }; return d; }
function alertBox(text) { const m = modal([bt('p', {}, text), h('button', { onclick: () => m.remove() }, t('common.ok'))]); }
const status = () => h('span', { class: 'muted status' });
function setStatus(el, r, okText) { el.className = r && r.ok ? 'success status' : 'error status'; el.textContent = r && r.ok ? (okText || t('common.saved')) : ((r && r.error) || t('common.failed')); }

// ⓘ hint: hover or click shows a short plain-language explanation.
function info(key) {
  const bubble = h('span', { class: 'info-bubble', role: 'tooltip' }, t('hint.' + key));
  const b = h('span', { class: 'info', tabindex: '0', 'aria-label': t('common.moreInfo') }, 'ⓘ', bubble);
  b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); b.classList.toggle('open'); });
  b.addEventListener('blur', () => b.classList.remove('open'));
  return b;
}
const field = (label, input, hintKey, note) => h('label', { class: 'field' }, h('span', { class: 'flabel' }, label, hintKey ? info(hintKey) : null), input, note ? h('small', { class: 'muted' }, note) : null);
const num = (value, min, max, width = '90px') => h('input', { type: 'number', min, max, value, style: `width:${width}` });
function select(options, value) {
  return h('select', {}, options.map(([v, l]) => { const o = h('option', { value: v }, l); if (String(v) === String(value)) o.selected = true; return o; }));
}
function checkbox(label, checked, hintKey) { const cb = h('input', { type: 'checkbox', checked }); return { el: h('label', { class: 'check' }, cb, ' ', label, hintKey ? info(hintKey) : null), input: cb }; }
const fold = (title, ...kids) => h('details', { class: 'fold' }, h('summary', {}, title), h('div', { class: 'fold-body' }, ...kids));

// English | العربية switch. Saves the choice and re-renders the current screen.
function langSwitch(rerender) {
  const mk = (l, label) => h('button', { class: LANG === l ? 'active' : '', onclick: async () => {
    if (LANG === l) return;
    await ll.saveSettings({ ui: { lang: l } });
    setLang(l); rerender();
  } }, label);
  return h('div', { class: 'seg lang-switch', dir: 'ltr' }, mk('en', 'English'), mk('ar', 'العربية'));
}

function rescheduleForm({ slotKey, left, perWeek, onDone, submit }) {
  const err = h('div', { class: 'error' });
  const when = select([['today', t('res.laterToday')], ['tomorrow', t('res.tomorrow')]], 'today');
  const now = new Date(Date.now() + 60 * 60000);
  const time = h('input', { type: 'time', value: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}` });
  const reason = h('textarea', { rows: 3, placeholder: t('res.reasonPh'), dir: 'auto' });
  const btn = h('button', { class: 'primary', disabled: left <= 0 }, t('res.button'));
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    const r = await submit({ slotKey, when: when.value, time: time.value, reason: reason.value });
    if (!r.ok) { err.textContent = r.error; btn.disabled = false; return; }
    onDone && onDone(r);
  });
  return h('div', {},
    h('p', { class: 'muted' }, t('res.note', { left, perWeek })),
    h('label', {}, t('res.when')), when, h('label', {}, t('res.newDeadline')), time, h('label', {}, t('res.reason')), reason,
    h('div', { class: 'row', style: 'margin-top:14px' }, btn), err);
}

// ================================================================ LOCK
async function renderLock() {
  const ctx = await ll.lockContext();
  if (!ctx) { app.append(spinner(t('common.starting'))); setTimeout(() => location.reload(), 1500); return; }
  const s = ctx.session;
  const D = ctx.draft || {};
  const TABS = [['learn', t('lock.tab.learn')], ...(ctx.includePractice ? [['practice', t('lock.tab.practice')]] : []), ['quiz', t('lock.tab.quiz')]];
  let tab = TABS.some(([k]) => k === D.tab) ? D.tab : (s.type === 'practice' && ctx.includePractice ? 'practice' : 'learn');
  let content = null;
  let quizState = { quiz: null, result: null, answers: D.answers || {} };
  let passed = ctx.passed;
  let ts = ctx.timer;
  let practiceCode = D.practiceCode ?? null;
  let practiceOut = D.practiceOut || '';

  const persist = () => ll.draftSave({ answers: quizState.answers, practiceCode, practiceOut, tab });
  const saveDraft = debounce(persist, 800);

  const timerEl = h('div', { class: 'timer', title: t('lock.timerTitle'), dir: 'ltr' }, '--:--');
  const pauseBtn = h('button', { onclick: doPause }, t('lock.pause'));
  const extendBtn = h('button', { onclick: doExtend }, '+');
  const tabsEl = h('div', { class: 'tabs' });
  const contentEl = h('div', { class: 'content-inner' });
  const banner = h('div');
  function drawTabs() {
    tabsEl.replaceChildren(...TABS.map(([k, label]) => h('button', { class: tab === k ? 'active' : '', onclick: () => go(k) }, label)));
  }
  function go(k) { tab = k; saveDraft(); drawTabs(); draw(); }

  const resBtn = h('button', { onclick: openReschedule, title: t('lock.rescheduleTitle') }, t('lock.reschedule'));
  const masterBtn = h('button', { class: 'danger', onclick: openMaster, title: t('lock.masterTitle') }, '🔑');
  const mainEl = h('div', { class: 'main' }, h('div', { class: 'content' }, banner, contentEl), chatPanel(s, D.chat || []));

  app.append(h('div', { class: 'lock' },
    h('div', { class: 'topbar' },
      h('div', { class: 'title' },
        bt('h1', {}, s.title),
        h('div', { class: 'row' }, h('span', { class: 'pill' }, t('common.phase', { n: s.phase, name: s.phaseName })), h('span', { class: 'pill' }, t('type.' + s.type)), ctx.test ? h('span', { class: 'pill warn' }, t('lock.testMode')) : null, D.savedAt ? h('span', { class: 'pill ok' }, t('lock.continuing')) : null)),
      h('div', { class: 'spacer' }), tabsEl, h('div', { class: 'spacer' }), dirBtn(() => mainEl), timerEl, extendBtn, pauseBtn, resBtn, masterBtn),
    mainEl));
  drawTabs();

  // ---- timer
  function drawTimer() {
    if (!ts) return;
    const left = ts.status === 'overtime' ? 0 : ts.endsAt - Date.now();
    timerEl.textContent = fmtTime(left);
    timerEl.classList.toggle('low', left < 5 * 60000);
    const extLeft = ts.extensionsLeft;
    extendBtn.textContent = t('lock.extendBtn', { n: ts.extendStepMin });
    extendBtn.disabled = extLeft === 0;
    extendBtn.title = extLeft < 0 ? t('lock.extendTitle') : t('lock.extendTitleLeft', { n: extLeft });
    const pl = Math.round(ts.pauseLeftMs / 60000);
    pauseBtn.disabled = ts.pauseLeftMs <= 0 || ts.status !== 'running';
    pauseBtn.title = ts.pauseLeftMs > 0 ? t('lock.pauseTitle', { n: pl }) : t('lock.noPause');
    if (ts.status === 'overtime') showTimeUp(); else closeTimeUp();
  }
  setInterval(drawTimer, 500);
  ll.onTimer((x) => { if (x) { ts = x; drawTimer(); } });
  setInterval(async () => { const x = await ll.timerState(); if (x) { ts = x; } }, 15000);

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
    const countdown = h('strong', { dir: 'ltr' });
    const extLeft = ts.extensionsLeft;
    const body = h('div', {},
      h('h3', {}, t('up.title')),
      h('p', {}, passed ? t('up.passed') : t('up.question')),
      h('div', { class: 'col' },
        extLeft !== 0 ? h('button', { class: 'primary', onclick: doExtend }, t('up.extend', { n: ts.extendStepMin }) + (extLeft > 0 ? ` ${t('up.left', { n: extLeft })}` : '')) : h('p', { class: 'muted' }, t('up.noExt')),
        passed ? h('button', { class: 'primary', onclick: () => ll.finish() }, t('lock.finish')) : null,
        h('button', { onclick: async () => { await persist(); ll.saveAndEnd(); } }, t('up.save'))),
      h('p', { class: 'muted', style: 'margin-top:14px' }, t('up.auto'), ' ', countdown));
    timeUp = modal(body, { dismissable: false });
    const draw = () => { countdown.textContent = `${Math.max(0, Math.ceil((ts.overtimeAt + ts.graceSec * 1000 - Date.now()) / 1000))}s`; };
    draw();
    timeUpTick = setInterval(draw, 500);
  }
  function closeTimeUp() { if (timeUp) { timeUp.remove(); timeUp = null; clearInterval(timeUpTick); } }

  function drawBanner() {
    banner.replaceChildren(passed ? h('div', { class: 'card', style: 'border-color:#1f5a43' },
      h('div', { class: 'row' }, h('strong', { class: 'success' }, t('lock.passedBanner')), h('div', { class: 'spacer' }),
        h('button', { class: 'primary', onclick: () => ll.finish() }, t('lock.finish')))) : '');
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
  const nextBtn = () => { const n = nextTab(); return n ? h('button', { class: 'primary', onclick: () => go(n[0]) }, t('lock.next', { tab: n[1].replace(/^\S+\s/, '') })) : null; };

  async function drawLearn() {
    contentEl.append(h('div', { class: 'card' }, h('strong', {}, t('lock.objectives')), applyBidi(h('ul', {}, s.objectives.map((o) => h('li', {}, o))))));
    const holder = h('div', {}, spinner(t('lock.preparingLesson')));
    contentEl.append(holder);
    const c = await loadContent();
    if (tab !== 'learn') return;
    const L = c && c.lesson;
    if (!L) {
      holder.replaceChildren(h('div', { class: 'card' }, h('p', { class: 'error' }, t('lock.lessonFailed') + ' ' + ((c && c.errors) || []).join('; ')),
        h('p', {}, t('lock.useChat')),
        h('button', { onclick: () => { content = null; draw(); } }, t('common.retry'))));
      return;
    }
    holder.replaceChildren(
      bt('h1', {}, L.title),
      md(L.hook_md),
      c.review ? h('div', { class: 'card' }, h('span', { class: 'pill warn' }, t('lock.review')), ' ', bt('span', {}, t('lock.alsoRecalled', { title: c.review.title }))) : null,
      ...L.sections.map((sec) => h('div', { class: 'section' }, bt('h2', {}, sec.heading), md(sec.body_md))),
      (L.examples || []).length ? h('h2', {}, t('lock.examples')) : null,
      ...(L.examples || []).map((ex) => h('div', { class: 'section' }, bt('h3', {}, ex.title), md(ex.body_md))),
      L.where_it_breaks_md ? [h('h2', {}, t('lock.breaks')), md(L.where_it_breaks_md)] : null,
      (L.interview_questions || []).length ? h('h2', {}, t('lock.interview')) : null,
      ...(L.interview_questions || []).map((q) => h('details', { class: 'qa' }, bt('summary', {}, q.q), md(q.model_answer_md))),
      h('h2', {}, t('lock.takeaways')), applyBidi(h('ul', {}, (L.key_takeaways || []).map((k) => h('li', {}, k)))),
      h('div', { class: 'row', style: 'margin-top:24px' }, nextBtn()));
  }

  async function drawPractice() {
    const holder = h('div', {}, spinner(t('lock.loadingPractice')));
    contentEl.append(holder);
    const c = await loadContent();
    if (tab !== 'practice') return;
    const P = c && c.practice;
    if (!P) { holder.replaceChildren(h('p', { class: 'error' }, t('lock.practiceFailed')), nextBtn()); return; }
    if (practiceCode == null) practiceCode = P.starter_code || '';
    const ed = editor(practiceCode);
    if (['design', 'verbal'].includes(P.kind)) liveDir(ed); // written answers, not code
    ed.addEventListener('input', () => { practiceCode = ed.value; saveDraft(); });
    const out = h('div', { class: 'output' }, practiceOut || t('lock.outputHere'));
    const review = h('div');
    let hintsShown = 0;
    const hintsEl = h('div');
    const canRun = ['php', 'sql', 'js', 'python'].includes(P.kind);
    const runBtn = canRun ? h('button', { class: 'primary', onclick: async () => {
      runBtn.disabled = true; out.textContent = t('lock.running');
      practiceOut = await ll.practiceRun({ kind: P.kind, code: ed.value });
      out.textContent = practiceOut; runBtn.disabled = false; saveDraft();
    } }, t('lock.run.' + P.kind)) : null;
    const revBtn = h('button', { onclick: async () => {
      revBtn.disabled = true; review.replaceChildren(spinner(t('lock.reviewing')));
      try { review.replaceChildren(h('div', { class: 'card' }, md(await ll.practiceReview({ code: ed.value, output: practiceOut })))); } catch (e) { review.replaceChildren(h('p', { class: 'error' }, e.message)); }
      revBtn.disabled = false;
    } }, t('lock.askReview'));
    const hintBtn = h('button', { onclick: () => {
      if (hintsShown < P.hints.length) hintsShown++;
      hintsEl.replaceChildren(...P.hints.slice(0, hintsShown).map((x, i) => h('div', { class: 'card' }, h('strong', {}, t('lock.hintN', { n: i + 1 })), md(x))));
    } }, t('lock.hint'));
    holder.replaceChildren(
      bt('h1', {}, P.title), h('span', { class: 'pill' }, P.kind), md(P.instructions_md),
      P.kind === 'sql' && P.setup_sql ? h('details', { class: 'qa' }, h('summary', {}, t('lock.schema')), md('```sql\n' + P.setup_sql + '\n```')) : null,
      ed, h('div', { class: 'row', style: 'margin:10px 0' }, runBtn, revBtn, hintBtn, h('div', { class: 'spacer' }), nextBtn()),
      canRun ? out : null, hintsEl, review);
  }

  async function drawQuiz() {
    const holder = h('div', {}, spinner(t('lock.preparingQuiz')));
    contentEl.append(holder);
    if (!quizState.quiz) {
      try {
        const r = await ll.quizGet();
        quizState.quiz = r.quiz; quizState.result = r.result; quizState.answers = { ...(r.answers || {}), ...quizState.answers };
      } catch (e) { holder.replaceChildren(h('p', { class: 'error' }, t('lock.quizFailed') + ' ' + e.message), h('button', { onclick: () => draw() }, t('common.retry'))); return; }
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
          const label = q.type === 'tf' && LANG === 'ar' ? ({ True: 'صح', False: 'خطأ' }[opt] || opt) : opt;
          return applyBidi(h('label', { class: 'opt' }, radio, inlineMd(label), mark));
        }));
        // All options of a question share the question's direction, so the radio buttons line up on one side.
        const qd = TEXT_DIR === 'auto' ? Bidi.dirFor([q.prompt_md, ...(q.options || [])].join(' ')) : TEXT_DIR;
        if (qd) input.querySelectorAll('label.opt').forEach((l) => l.setAttribute('dir', qd));
      } else {
        input = q.type === 'code' ? editor(quizState.answers[q.id] || '', { minHeight: '80px' }) : liveDir(h('textarea', { rows: 2, value: quizState.answers[q.id] || '', placeholder: t('lock.yourAnswer') }));
        input.addEventListener('input', () => { quizState.answers[q.id] = input.value; saveDraft(); });
        if (R) input.disabled = true;
      }
      return h('div', { class: `q ${cls}` },
        h('div', { class: 'row' }, h('strong', {}, t('lock.qN', { n: i + 1 })), h('span', { class: 'pill' }, t('qtype.' + q.type)), res ? h('span', { class: `pill ${cls === 'correct' ? 'ok' : cls === 'partial' ? 'warn' : 'bad'}`, dir: 'ltr' }, `${Math.round(res.score * 100)}%`) : null),
        md(q.prompt_md), input,
        res ? h('div', { style: 'margin-top:10px' }, md(res.feedback_md), full && full.explanation_md ? h('details', { class: 'qa' }, h('summary', {}, t('lock.explanation')), md(full.explanation_md)) : null) : null);
    });
    const answered = Q.questions.filter((q) => quizState.answers[q.id] !== undefined && quizState.answers[q.id] !== '').length;
    const submit = h('button', { class: 'primary', onclick: async () => {
      submit.disabled = true; submit.replaceChildren(h('span', { class: 'spinner' }), ' ', t('lock.grading'));
      try {
        quizState.result = await ll.quizSubmit(quizState.answers);
        if (quizState.result.passed) { passed = true; drawBanner(); }
      } catch (e) { alertBox(t('lock.gradingFailed') + ' ' + e.message); }
      draw();
    } }, t('lock.submit', { a: answered, n: Q.questions.length }));
    let summary = null;
    if (R) {
      summary = h('div', { class: 'card', style: `border-color:${R.passed ? '#1f5a43' : '#5a2a33'}` },
        h('div', { class: 'row' }, h('div', { class: `score ${R.passed ? 'success' : 'error'}`, dir: 'ltr' }, `${R.percent}%`), h('div', {}, R.passed ? t('lock.passedPct', { n: ctx.passPercent }) : t('lock.needPct', { n: ctx.passPercent }))),
        R.overall_feedback_md ? md(R.overall_feedback_md) : null,
        R.weak_points.length ? bt('div', {}, `${t('lock.weakPoints')} ${R.weak_points.join(' · ')}`) : null,
        h('div', { class: 'row', style: 'margin-top:12px' },
          R.passed ? h('button', { class: 'primary', onclick: () => ll.finish() }, t('lock.finish')) : null,
          !R.passed ? h('button', { class: 'primary', onclick: () => askTutor(t('lock.explainWeakMsg', { p: R.percent, w: R.weak_points.join('; ') })) }, t('lock.explainWeak')) : null,
          h('button', { onclick: async () => { holder.replaceChildren(spinner(t('lock.newQuizLoading'))); const r = await ll.quizNew(); quizState = { quiz: r.quiz, result: null, answers: {} }; draw(); } }, t('lock.newQuiz'))));
    }
    holder.replaceChildren(h('h1', {}, t('lock.quizTitle')), h('p', { class: 'muted' }, t('lock.quizIntro', { n: ctx.passPercent })), summary, ...items, R ? null : submit);
  }

  function openReschedule() {
    const m = modal([h('h3', {}, t('res.title')), rescheduleForm({ slotKey: ctx.slotKey, left: ctx.reschedulesLeft, perWeek: ctx.reschedulesPerWeek, submit: ll.reschedule, onDone: () => m.remove() })]);
  }
  function openMaster() {
    const inp = h('input', { type: 'password', placeholder: t('master.placeholder') });
    const err = h('div', { class: 'error' });
    const m = modal([h('h3', {}, t('master.unlockTitle')), h('p', { class: 'muted' }, t('master.unlockNote')), inp,
      h('div', { class: 'row', style: 'margin-top:12px' }, h('button', { class: 'danger', onclick: async () => { await persist(); if (!(await ll.masterUnlock(inp.value))) err.textContent = t('master.wrong'); } }, t('master.unlock')), h('button', { onclick: () => m.remove() }, t('common.cancel'))), err]);
    inp.focus();
  }

  window.addEventListener('beforeunload', () => saveDraft.flush());
  draw();
  drawTimer();
}

// ---------------- chat panel (always visible during the lock)
let askTutor = () => {};
function chatPanel(session, history) {
  const who = (me) => h('div', { class: 'who' }, me ? t('chat.you') : t('chat.tutor'));
  const log = h('div', { class: 'chat' },
    h('div', { class: 'msg' }, who(false), md(t('chat.welcome', { title: session.title }))),
    history.map((m) => h('div', { class: `msg ${m.role === 'user' ? 'me' : ''}` }, who(m.role === 'user'), md(m.content))));
  const input = liveDir(h('textarea', { placeholder: t('chat.placeholder') }));
  const send = h('button', { class: 'primary' }, t('chat.ask'));
  async function doAsk(text) {
    text = (text || '').trim();
    if (!text) return;
    log.append(h('div', { class: 'msg me' }, who(true), md(text)));
    const pending = h('div', { class: 'msg' }, who(false), h('span', { class: 'spinner' }), ' ', t('chat.thinking'));
    log.append(pending);
    log.scrollTop = log.scrollHeight;
    send.disabled = true;
    try {
      const ans = await ll.ask(text);
      pending.replaceChildren(who(false), md(ans));
    } catch (e) {
      pending.replaceChildren(who(false), h('span', { class: 'error' }, t('common.error') + ' ' + e.message));
    }
    send.disabled = false;
    log.scrollTop = log.scrollHeight;
  }
  askTutor = doAsk;
  send.addEventListener('click', () => { const v = input.value; input.value = ''; doAsk(v); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send.click(); } });
  setTimeout(() => { log.scrollTop = log.scrollHeight; }, 50);
  return h('div', { class: 'side' }, h('div', { class: 'side-head row' }, h('h3', {}, t('chat.title')), h('div', { class: 'spacer' }), dirBtn(() => log)), log,
    h('div', { class: 'chat-input' }, input, h('div', { class: 'row', style: 'margin-top:8px' }, h('div', { class: 'spacer' }), send)));
}

// ================================================================ PAUSED (small floating window)
async function renderPaused() {
  let ts = await ll.timerState();
  const left = h('div', { class: 'timer', dir: 'ltr' });
  const pauseLeft = h('strong', { dir: 'ltr' });
  const resume = h('button', { class: 'primary', onclick: async () => { resume.disabled = true; await ll.resume(); } }, t('paused.resume'));
  app.append(h('div', { class: 'reminder paused' },
    h('div', { class: 'row', style: 'margin-bottom:6px' }, brand('sm'), h('strong', {}, t('paused.title'))),
    h('div', { class: 'row' }, h('span', { class: 'muted' }, t('paused.left')), left),
    h('p', { class: 'muted', style: 'margin:8px 0' }, t('paused.auto'), ' ', pauseLeft),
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
    h('p', {}, bt('strong', {}, ctx.session ? ctx.session.title : t('rem.nextTopic')), h('br'), h('span', { class: 'muted' }, ctx.session ? `${t('common.phaseN', { n: ctx.session.phase })} · ${t('type.' + ctx.session.type)}` : '')),
    h('p', { class: 'muted' }, t('rem.body', { n: ctx.durationMin })),
    h('div', { class: 'row' }, h('button', { class: 'primary', onclick: () => ll.reminderStartNow() }, t('rem.startNow')), h('button', { onclick: () => ll.reminderClose() }, t('rem.gotIt')),
      h('button', { class: 'danger', onclick: () => body.replaceChildren(rescheduleForm({ slotKey: ctx.slot && ctx.slot.key, left: ctx.reschedulesLeft, perWeek: ctx.reschedulesPerWeek, submit: ll.reschedule, onDone: () => ll.reminderClose() })) }, t('res.button'))));
  app.append(h('div', { class: 'reminder' }, h('div', { class: 'row', style: 'margin-bottom:6px' }, brand('sm')), h('h3', { style: 'margin-top:0' }, ctx.slot ? t('rem.locksAt', { t: ctx.slot.deadline }) : t('rem.locksSoon')), body));
  showMain();
}

// ================================================================ FORMS (shared by setup wizard and settings)
// Each returns { el, save: async () => {ok, error} }.

function profileForm(p, { wizard = false } = {}) {
  const name = h('input', { value: p.name, placeholder: t('pf.namePh'), dir: 'auto' });
  const role = h('input', { value: p.role, placeholder: t('pf.rolePh'), dir: 'auto' });
  const stack = h('textarea', { rows: 2, value: p.stack, placeholder: t('pf.stackPh'), dir: 'auto' });
  const goals = h('textarea', { rows: 3, value: p.goals, placeholder: t('pf.goalsPh'), dir: 'auto' });
  const weak = h('textarea', { rows: 2, value: p.weakAreas, placeholder: t('pf.weakPh'), dir: 'auto' });
  const domain = h('input', { value: p.domain, placeholder: t('pf.domainPh'), dir: 'auto' });
  const language = select([['en', t('pf.lang.en')], ['ar-en', t('pf.lang.ar-en')], ['ar', t('pf.lang.ar')], ['custom', t('pf.lang.custom')]], p.language);
  const custom = h('input', { value: p.languageCustom, placeholder: t('pf.customPh'), style: p.language === 'custom' ? '' : 'display:none', dir: 'auto' });
  language.addEventListener('change', () => { custom.style.display = language.value === 'custom' ? '' : 'none'; });
  const notes = h('textarea', { rows: 3, value: p.notes, placeholder: t('pf.notesPh'), dir: 'auto' });
  const goalsErr = h('small', { class: 'error' });
  const extra = [field(t('pf.stack'), stack, 'stack'), field(t('pf.weak'), weak, 'weak'), field(t('pf.domain'), domain, 'domain'), field(t('pf.notes'), notes, 'notes')];
  const el = h('div', { class: 'form' },
    h('div', { class: 'grid2' }, field(t('pf.name'), name), field(t('pf.role'), role, 'role')),
    field(t('pf.goals') + (wizard ? ' *' : ''), goals, 'goals'), goalsErr,
    field(t('pf.tutorLang'), h('div', {}, language, custom), 'tutorLang'),
    wizard ? fold(t('common.moreOptional'), ...extra) : extra);
  return {
    el,
    save: () => {
      if (wizard && !goals.value.trim()) { goalsErr.textContent = t('pf.goalsRequired'); goals.focus(); return { ok: false, error: t('pf.goalsRequired') }; }
      goalsErr.textContent = '';
      return ll.saveProfile({ name: name.value, role: role.value, stack: stack.value, goals: goals.value, weakAreas: weak.value, domain: domain.value, language: language.value, languageCustom: custom.value, notes: notes.value });
    },
    goals: () => goals.value,
  };
}

function aiForm(settings, providers) {
  const a = settings.ai;
  let provider = a.provider;
  const model = h('input', { value: a.model, placeholder: '', dir: 'ltr' });
  const key = h('input', { type: 'password', placeholder: '', dir: 'ltr' });
  const baseUrl = h('input', { value: a.baseUrl, placeholder: 'https://openrouter.ai/api/v1', dir: 'ltr' });
  const claudePath = h('input', { value: a.claudePath, placeholder: t('ai.autoDetect'), dir: 'ltr' });
  const res = status();
  const keyName = () => (providers.find((p) => p.id === provider) || {}).needsKey ? provider : null;
  const cards = h('div', { class: 'opt-cards' });
  const rows = { key: field(t('ai.key'), key, 'apiKey'), baseUrl: field(t('ai.baseUrl'), baseUrl, 'baseUrl'), claudePath: field(t('ai.claudePath'), claudePath, 'claudePath') };
  function sync() {
    cards.replaceChildren(...providers.map((p) => h('button', { type: 'button', class: `opt-card ${p.id === provider ? 'selected' : ''}`, onclick: () => { provider = p.id; res.textContent = ''; sync(); } },
      h('span', { class: 'radio' }), h('span', { class: 'col', style: 'gap:2px' }, h('strong', {}, p.label), h('span', { class: 'muted small' }, t('ai.desc.' + p.id))))));
    const p = providers.find((x) => x.id === provider) || {};
    const k = keyName();
    rows.key.style.display = k ? '' : 'none';
    key.placeholder = k && a.keys[k] ? t('ai.keySaved') : t('ai.keyPh');
    rows.baseUrl.style.display = provider === 'compatible' ? '' : 'none';
    rows.claudePath.style.display = provider === 'claude-cli' ? '' : 'none';
    model.placeholder = p.defaultModel ? t('ai.defaultModel', { m: p.defaultModel }) : (provider === 'claude-cli' ? t('ai.claudeModelPh') : t('ai.modelPh'));
  }
  sync();
  const values = () => ({ provider, model: model.value.trim(), baseUrl: baseUrl.value.trim(), claudePath: claudePath.value.trim() });
  async function test() {
    res.className = 'muted status'; res.textContent = t('ai.testing');
    const r = await ll.testAi({ ...values(), apiKey: key.value || '__keep__' });
    setStatus(res, r, t('ai.connected', { d: r.detail || 'ok' }));
    return r;
  }
  const testBtn = h('button', { onclick: async () => { testBtn.disabled = true; await test(); testBtn.disabled = false; } }, t('ai.test'));
  const save = () => { const k = keyName(); return ll.saveSettings({ ai: values(), ...(k && key.value ? { keys: { [k]: key.value } } : {}) }); };
  const el = h('div', { class: 'form' }, h('div', { class: 'flabel' }, t('ai.provider'), info('provider')), cards,
    h('div', { class: 'grid2' }, field(t('ai.model'), model, 'model'), rows.key), rows.baseUrl, rows.claudePath, h('div', { class: 'row' }, testBtn, res));
  return { el, save, test };
}

function scheduleForm(settings, { wizard = false } = {}) {
  const sch = settings.schedule;
  const dayBoxes = WEEK.map((i) => { const cb = h('input', { type: 'checkbox', checked: sch.days.includes(i) }); cb.dataset.d = i; return h('label', { class: 'check day' }, cb, ' ', dayName(i)); });
  const windowStart = h('input', { type: 'time', value: sch.windowStart });
  const deadline = h('input', { type: 'time', value: sch.deadline });
  const reminder = num(sch.reminderMin, 0, 120);
  const practiceDay = select([[-1, t('sch.noPractice')], ...WEEK.map((i) => [i, dayName(i)])], sch.practiceDay);
  // In the wizard the less common fields are shown by the caller inside an "Advanced" fold.
  const adv = [h('div', { class: 'row' }, field(t('sch.reminder'), reminder, 'reminder'), field(t('sch.practiceDay'), practiceDay, 'practiceDay'))];
  const el = h('div', { class: 'form' },
    h('div', { class: 'days' }, h('span', { class: 'flabel' }, t('sch.days'), info('days')), h('div', { class: 'row' }, dayBoxes)),
    h('div', { class: 'row', style: 'margin-top:10px' }, field(t('sch.from'), windowStart, 'windowStart'), field(t('sch.deadline'), deadline, 'deadline')),
    wizard ? null : adv);
  return {
    el, adv,
    save: () => ll.saveSettings({ schedule: {
      days: dayBoxes.map((l) => l.querySelector('input')).filter((c) => c.checked).map((c) => Number(c.dataset.d)),
      windowStart: windowStart.value, deadline: deadline.value, reminderMin: Number(reminder.value), practiceDay: Number(practiceDay.value),
    } }),
  };
}

const QUIZ_PRESETS = {
  quick: { count: 5, types: { mcq: true, tf: false, short: false, code: false } },
  balanced: { count: 6, types: { mcq: true, tf: true, short: false, code: false } },
  thorough: { count: 8, types: { mcq: true, tf: false, short: true, code: false } },
};
function sessionForm(settings) {
  const se = settings.session;
  const q = settings.quiz;
  const tm = settings.timer;
  const duration = num(se.durationMin, 5, 240);
  const lessonLength = select([['short', t('ss.len.short')], ['standard', t('ss.len.standard')], ['deep', t('ss.len.deep')]], se.lessonLength);
  const practice = checkbox(t('ss.practice'), se.includePractice, 'practice');
  const count = num(q.count, 1, 20);
  const types = Object.fromEntries(['mcq', 'tf', 'short', 'code'].map((k) => [k, checkbox(t('qtype.' + k), q.types[k])]));
  const pass = num(q.passPercent, 0, 100);
  const extStep = num(tm.extendStepMin, 1, 120);
  const maxExt = num(tm.maxExtensions, 0, 50);
  const maxPause = num(tm.maxPauseMin, 0, 600);
  const grace = num(tm.graceSec, 15, 600);
  // Presets fill the detailed fields under "Advanced"; editing a detail un-highlights the preset.
  const presetOf = () => Object.entries(QUIZ_PRESETS).find(([, p]) => Number(count.value) === p.count && Object.entries(p.types).every(([k, v]) => types[k].input.checked === v));
  const chips = h('div', { class: 'seg presets' });
  function drawChips() {
    const cur = presetOf();
    chips.replaceChildren(...Object.keys(QUIZ_PRESETS).map((k) => h('button', { type: 'button', class: cur && cur[0] === k ? 'active' : '', onclick: () => { count.value = QUIZ_PRESETS[k].count; for (const [tk, v] of Object.entries(QUIZ_PRESETS[k].types)) types[tk].input.checked = v; drawChips(); } },
      h('strong', {}, t('ss.preset.' + k)), h('span', { class: 'muted small' }, t('ss.preset.' + k + '.d')))));
  }
  drawChips();
  let difficulty = ['easy', 'medium', 'hard'].includes(q.difficulty) ? q.difficulty : 'medium';
  const diffSeg = h('div', { class: 'seg presets' });
  const drawDiff = () => diffSeg.replaceChildren(...['easy', 'medium', 'hard'].map((k) => h('button', { type: 'button', class: difficulty === k ? 'active' : '', onclick: () => { difficulty = k; drawDiff(); } },
    h('strong', {}, t('ss.diff.' + k)), h('span', { class: 'muted small' }, t('ss.diff.' + k + '.d')))));
  drawDiff();
  [count, ...Object.values(types).map((x) => x.input)].forEach((x) => x.addEventListener('input', drawChips));
  const el = h('div', { class: 'form' },
    h('div', { class: 'row' }, field(t('ss.duration'), duration, 'duration')),
    h('div', { class: 'flabel', style: 'margin-top:8px' }, t('ss.quizStyle'), info('quizStyle')), chips,
    h('div', { class: 'flabel', style: 'margin-top:8px' }, t('ss.difficulty'), info('difficulty')), diffSeg,
    fold(t('common.advanced'),
      h('h4', {}, t('ss.session')),
      h('div', { class: 'row' }, field(t('ss.lessonLength'), lessonLength, 'lessonLength')), practice.el,
      h('h4', {}, t('ss.quiz')),
      h('div', { class: 'row' }, field(t('ss.questions'), count, 'questions'), field(t('ss.pass'), pass, 'pass')),
      h('div', { class: 'row' }, h('span', { class: 'flabel' }, t('ss.types'), info('types')), Object.values(types).map((x) => x.el)),
      h('h4', {}, t('ss.flex')),
      h('div', { class: 'row' }, field(t('ss.extStep'), extStep, 'extStep'), field(t('ss.maxExt'), maxExt, 'maxExt'), field(t('ss.pause'), maxPause, 'pause'), field(t('ss.grace'), grace, 'grace'))));
  return {
    el,
    save: () => ll.saveSettings({
      session: { durationMin: Number(duration.value), lessonLength: lessonLength.value, includePractice: practice.input.checked },
      quiz: { count: Number(count.value), passPercent: Number(pass.value), difficulty, types: Object.fromEntries(Object.entries(types).map(([k, v]) => [k, v.input.checked])) },
      timer: { extendStepMin: Number(extStep.value), maxExtensions: Number(maxExt.value), maxPauseMin: Number(maxPause.value), graceSec: Number(grace.value) },
    }),
  };
}

function systemForm(d, { wizard = false } = {}) {
  const st = d.settings;
  const lockMode = select([['strict', t('sys.strict')], ['soft', t('sys.soft')]], st.lockMode);
  const auto = checkbox(t('sys.autostart'), st.autostart, 'autostart');
  const resPerWeek = num(st.reschedulesPerWeek, 0, 14);
  const focusOn = checkbox(t('sys.focus'), st.focus.enabled, 'focus');
  const autoEl = d.autostart.supported ? auto.el : h('p', { class: 'muted small' }, t('sys.autostartDev'));
  const adv = [
    h('div', { class: 'row' }, field(t('sys.lockMode'), lockMode, 'lockMode', d.platform === 'linux' ? t('sys.softLinux') : ''), field(t('sys.resPerWeek'), resPerWeek, 'resPerWeek')),
    d.focusSupported ? h('div', {}, focusOn.el, h('p', { class: 'muted small' }, t('sys.focusNote'))) : null,
  ];
  const el = h('div', { class: 'form' }, autoEl, wizard ? fold(t('common.advanced'), ...adv) : adv);
  return {
    el,
    save: () => ll.saveSettings({ lockMode: lockMode.value, reschedulesPerWeek: Number(resPerWeek.value), ...(d.autostart.supported ? { autostart: auto.input.checked } : {}), ...(d.focusSupported ? { focus: { enabled: focusOn.input.checked } } : {}) }),
  };
}

// Roadmap chooser. Three option cards; the chosen roadmap is applied only by commit() (wizard "Next" / dashboard bar).
// Returns { el, label(), ready(), dirty(), commit() }.
function roadmapPanel({ current, goals, onChange }) {
  const st = { choice: current && !current.bundled ? null : 'builtin', pending: { builtin: null, ai: null, upload: null } };
  const msg = status();
  const progress = h('div', { class: 'muted' });
  ll.onRoadmapProgress((m) => { progress.textContent = m; });
  const out = h('div');
  const cardsEl = h('div', { class: 'grid3 roadmap-opts' });
  let busy = false;
  const changed = () => { drawCards(); drawOut(); onChange && onChange(); };

  const goalsTa = h('textarea', { rows: 3, value: goals ? goals() : '', placeholder: t('rm.goalsPh'), dir: 'auto' });
  const weeks = num(12, 1, 104, '70px');
  const perWeek = num(5, 1, 7, '60px');
  const buildBtn = h('button', { class: 'primary', onclick: async (e) => {
    e.stopPropagation();
    if (!goalsTa.value.trim()) { setStatus(msg, { ok: false, error: t('rm.goalsFirst') }); return; }
    st.choice = 'ai'; busy = true; buildBtn.disabled = true; changed();
    out.replaceChildren(spinner(t('rm.building')), progress);
    const r = await ll.roadmapBuild({ goals: goalsTa.value, weeks: Number(weeks.value), sessionsPerWeek: Number(perWeek.value) });
    busy = false; buildBtn.disabled = false;
    if (!r.ok) { changed(); out.replaceChildren(h('p', { class: 'error' }, r.error)); return; }
    st.pending.ai = r.curriculum; changed();
  } }, t('rm.build'));

  const file = h('input', { type: 'file', accept: '.json,.md,.markdown,.txt' });
  const paste = h('textarea', { rows: 4, placeholder: t('rm.pastePh'), dir: 'auto' });
  file.addEventListener('change', async () => { const f = file.files[0]; if (f) paste.value = await f.text(); });
  const convertBtn = h('button', { class: 'primary', onclick: async (e) => {
    e.stopPropagation();
    const text = paste.value.trim();
    if (!text) { setStatus(msg, { ok: false, error: t('rm.fileFirst') }); return; }
    st.choice = 'upload'; busy = true; convertBtn.disabled = true; changed();
    let r;
    if (/^[[{]/.test(text)) r = await ll.roadmapFromJson(text);
    else { out.replaceChildren(spinner(t('rm.converting')), progress); r = await ll.roadmapBuild({ text, weeks: Number(weeks.value), sessionsPerWeek: Number(perWeek.value) }); }
    busy = false; convertBtn.disabled = false;
    if (!r.ok) { changed(); out.replaceChildren(h('pre', { class: 'error', style: 'white-space:pre-wrap' }, r.error)); return; }
    st.pending.upload = r.curriculum; changed();
  } }, t('rm.read'));
  const previewBuiltin = h('button', { onclick: async (e) => { e.stopPropagation(); st.choice = 'builtin'; st.pending.builtin = await ll.roadmapBundled(); changed(); } }, t('rm.previewSessions'));

  const bodies = {
    builtin: [h('p', { class: 'muted small' }, t('rm.builtinDesc')), previewBuiltin],
    ai: [h('p', { class: 'muted small' }, t('rm.aiDesc')), goalsTa, h('div', { class: 'row' }, t('rm.weeks'), weeks, t('rm.perWeek'), perWeek), buildBtn],
    upload: [h('p', { class: 'muted small' }, t('rm.uploadDesc')), file, paste, convertBtn],
  };
  // Typing inside a card must not re-render (and so must not change the selection).
  [goalsTa, weeks, perWeek, file, paste].forEach((x) => x.addEventListener('click', (e) => e.stopPropagation()));
  const cards = Object.fromEntries(Object.keys(bodies).map((k) => [k, h('div', { class: 'card inner opt-card', onclick: () => { if (st.choice !== k) { st.choice = k; changed(); } } },
    h('div', { class: 'row' }, h('span', { class: 'radio' }), h('h4', {}, t('rm.opt.' + k)), info('rm.' + k)), ...bodies[k], h('span', { class: 'ready-pill' }))]));
  function drawCards() {
    for (const [k, el] of Object.entries(cards)) {
      el.classList.toggle('selected', st.choice === k);
      const pill = el.querySelector('.ready-pill');
      pill.replaceChildren(st.pending[k] && k !== 'builtin' ? h('span', { class: 'pill ok' }, t('rm.readyPill', { n: st.pending[k].sessions.length })) : '');
    }
  }
  cardsEl.append(...Object.values(cards));

  const chosen = () => (st.choice ? st.pending[st.choice] : null);
  function drawOut() {
    if (busy) return;
    const c = chosen();
    out.replaceChildren(c ? editPreview(c) : null, msg);
  }
  function editPreview(c) {
    const list = h('div', { class: 'roadmap-edit' });
    const title = h('input', { value: c.title, style: 'width:100%', dir: 'auto' });
    title.addEventListener('input', () => { c.title = title.value; });
    function drawList() {
      list.replaceChildren(...c.phases.map((p) => {
        const ss = c.sessions.filter((s) => s.phase === p.phase);
        return h('details', { class: 'qa', open: p.phase === c.phases[0].phase },
          bt('summary', {}, `${p.phase}. ${p.name} (${ss.length})`),
          h('table', { class: 'list' }, ss.map((s) => {
            const i = c.sessions.indexOf(s);
            const ti = h('input', { value: s.title, style: 'width:100%', dir: 'auto' });
            ti.addEventListener('input', () => { s.title = ti.value; });
            const type = select([['learn', t('type.learn')], ['practice', t('type.practice')], ['mock', t('type.mock')]], s.type);
            type.addEventListener('change', () => { s.type = type.value; if (s.type === 'practice' && !s.practiceKind) s.practiceKind = 'design'; });
            return h('tr', {},
              h('td', { style: 'width:60%' }, ti, bt('div', { class: 'muted small' }, s.objectives.join(' · '))),
              h('td', {}, type),
              h('td', { style: 'white-space:nowrap' },
                h('button', { title: t('rm.moveUp'), disabled: i === 0 || c.sessions[i - 1].phase !== s.phase, onclick: () => { [c.sessions[i - 1], c.sessions[i]] = [c.sessions[i], c.sessions[i - 1]]; drawList(); } }, '↑'),
                h('button', { title: t('rm.remove'), onclick: () => { c.sessions.splice(i, 1); drawList(); onChange && onChange(); } }, '✕')));
          })));
      }));
    }
    drawList();
    return h('div', { class: 'card inner' },
      h('div', { class: 'row' }, h('strong', {}, t('rm.preview')), h('span', { class: 'muted' }, t('rm.count', { s: c.sessions.length, p: c.phases.length })), h('span', { class: 'pill warn' }, t('rm.notSaved'))),
      h('p', { class: 'muted small' }, t('rm.editHint')),
      field(t('rm.title'), title), list);
  }

  const api = {
    // What applying the current choice would do, for the button label.
    label() {
      if (!st.choice) return t('rm.keep');
      if (st.choice === 'builtin') return current && current.bundled && !st.pending.builtin ? t('rm.keepBuiltin') : t('rm.useBuiltin');
      const c = st.pending[st.choice];
      if (!c) return st.choice === 'ai' ? t('rm.buildFirst') : t('rm.uploadFirst');
      return t(st.choice === 'ai' ? 'rm.useAi' : 'rm.useUpload', { n: c.sessions.length });
    },
    ready: () => !busy && (!st.choice || st.choice === 'builtin' || !!st.pending[st.choice]),
    dirty: () => !!chosen() || (st.choice === 'builtin' && !!current && !current.bundled),
    async commit() {
      if (!api.dirty()) return { ok: true, unchanged: true };
      const c = chosen() || await ll.roadmapBundled();
      const ok = await confirmBox(t('rm.confirmTitle'), t('rm.confirmText', { title: c.title, n: c.sessions.length }), t('rm.confirmOk'));
      if (!ok) return { ok: false, cancelled: true };
      const cur = { ...c, sessions: c.sessions.map((s, i) => ({ ...s, id: `S${String(i + 1).padStart(3, '0')}` })) };
      const r = await ll.roadmapSave(cur);
      if (r.ok) {
        current = { title: cur.title, count: cur.sessions.length, bundled: cur.id === 'bundled-backend' };
        st.pending = { builtin: null, ai: null, upload: null };
        st.choice = current.bundled ? 'builtin' : null;
        changed();
      }
      return r;
    },
  };
  drawCards();
  drawOut();
  api.el = h('div', { class: 'form' },
    current ? h('p', {}, t('rm.current'), ' ', bt('strong', {}, current.title), h('span', { class: 'muted' }, ` · ${t('rm.sessions', { n: current.count })}`), ' ', h('button', { class: 'link', onclick: () => ll.roadmapExport() }, t('rm.export'))) : null,
    cardsEl, out);
  return api;
}

// ================================================================ SETUP WIZARD
let setupStep = 0;
async function renderSetup() {
  const d = await ll.dashData();
  const S0 = await ll.setupState();
  app.replaceChildren();
  const STEPS = ['about', 'ai', 'roadmap', 'routine', 'finish'];
  const i = Math.min(setupStep, STEPS.length - 1);
  const key = STEPS[i];
  const body = h('div');
  const msg = status();
  const nextBtn = h('button', { class: 'primary big' });
  const backBtn = i > 0 ? h('button', { onclick: () => { setupStep--; renderSetup(); } }, t('setup.back')) : null;
  const advance = () => { setupStep++; renderSetup(); };
  const setNext = (label, disabled = false) => { nextBtn.textContent = label; nextBtn.disabled = disabled; };
  let onNext = async () => advance();

  if (key === 'about') {
    const f = profileForm(d.profile, { wizard: true });
    body.append(f.el);
    setNext(t('setup.next'));
    onNext = async () => {
      const r = await f.save(); if (!r.ok) return r;
      // Until the user picks an app language explicitly, it follows the tutor language.
      const prefs = await ll.uiPrefs();
      if (prefs.lang !== LANG) setLang(prefs.lang);
      advance();
    };
  } else if (key === 'ai') {
    const f = aiForm(d.settings, d.providers);
    let failedOnce = false;
    body.append(f.el);
    setNext(t('setup.testContinue'));
    onNext = async () => {
      const r = await f.save(); if (!r.ok) return r;
      if (failedOnce) { advance(); return; }
      nextBtn.disabled = true;
      const x = await f.test();
      nextBtn.disabled = false;
      if (x.ok) { setTimeout(advance, 700); return; }
      failedOnce = true;
      setNext(t('setup.continueAnyway'));
      return { ok: false, error: t('setup.aiFailed') };
    };
  } else if (key === 'roadmap') {
    const panel = roadmapPanel({ current: d.curriculum, goals: () => d.profile.goals, onChange: () => setNext(`${panel.label()} ${t('common.nextArrow')}`, !panel.ready()) });
    body.append(panel.el);
    setNext(`${panel.label()} ${t('common.nextArrow')}`, !panel.ready());
    onNext = async () => { const r = await panel.commit(); if (r.cancelled) return; if (!r.ok) return r; advance(); };
  } else if (key === 'routine') {
    const sch = scheduleForm(d.settings, { wizard: true });
    const ses = sessionForm(d.settings);
    body.append(
      h('div', { class: 'card inner' }, h('h4', {}, t('setup.when')), sch.el, fold(t('setup.moreSchedule'), ...sch.adv)),
      h('div', { class: 'card inner' }, h('h4', {}, t('setup.how')), ses.el));
    setNext(t('setup.next'));
    onNext = async () => { let r = await sch.save(); if (!r.ok) return r; r = await ses.save(); if (!r.ok) return r; advance(); };
  } else {
    const a = h('input', { type: 'password', placeholder: t('master.newPh') });
    const b = h('input', { type: 'password', placeholder: t('master.repeatPh') });
    const check = h('small', { class: 'muted' });
    const eye = h('button', { type: 'button', title: t('master.show'), onclick: () => { const ty = a.type === 'password' ? 'text' : 'password'; a.type = ty; b.type = ty; } }, '👁');
    const live = () => {
      if (!a.value && S0.hasMaster) { check.className = 'muted'; check.textContent = t('master.keep'); return; }
      const okLen = a.value.length >= 6;
      const same = okLen && a.value === b.value;
      check.className = same ? 'success' : 'muted';
      check.textContent = !okLen ? t('master.min6') : same ? t('master.match') : t('master.noMatch');
    };
    a.addEventListener('input', live); b.addEventListener('input', live); live();
    const sys = systemForm(d, { wizard: true });
    const open = d.today && d.today.open;
    body.append(
      h('div', { class: 'card inner' }, h('h4', {}, t('master.title'), info('master')),
        h('p', { class: 'muted' }, t('master.why')),
        h('div', { class: 'row' }, a, b, eye), check),
      h('div', { class: 'card inner' }, h('h4', {}, t('setup.system')), sys.el),
      d.focusSupported ? fold(t('setup.focusTitle'),
        md(t('setup.focusSteps')),
        (() => { const r = h('span', { class: 'muted' }); return h('div', { class: 'row' }, h('button', { onclick: async () => { r.textContent = t('setup.testing'); const x = await ll.testFocus(); r.textContent = x.on && x.off ? t('setup.focusOk') : t('setup.focusMissing'); } }, t('setup.testFocus')), r); })()) : null,
      d.next ? h('div', { class: 'card today' }, h('div', { class: 'muted' }, t('setup.firstTopic')), bt('h3', { style: 'margin:4px 0' }, d.next.title),
        h('p', { class: 'muted' }, open ? t('setup.availableToday', { from: open.windowStart, to: open.deadline }) : t('setup.nextDay'))) : null);
    setNext(t('setup.finish'));
    onNext = async () => {
      if (!S0.hasMaster || a.value) { if (a.value !== b.value) return { ok: false, error: t('master.noMatch') }; if (a.value.length < 6) return { ok: false, error: t('master.min6') }; }
      const r = await sys.save(); if (!r.ok) return r;
      return ll.setupFinish({ code: a.value });
    };
  }

  nextBtn.addEventListener('click', async () => {
    msg.textContent = '';
    const r = await onNext();
    if (r && !r.ok) setStatus(msg, r);
  });

  const pct = Math.round(((i + 1) / STEPS.length) * 100);
  app.append(h('div', { class: 'dash setup' },
    h('div', { class: 'row' }, h('h1', { class: 'row' }, t('setup.welcome'), ' ', brand('lg')), h('div', { class: 'spacer' }), langSwitch(renderSetup)),
    h('p', { class: 'muted' }, t('setup.intro')),
    h('div', { class: 'stepper' },
      h('div', { class: 'row' }, h('strong', {}, t('setup.stepOf', { n: i + 1, total: STEPS.length })), h('span', { class: 'muted' }, '·'), h('strong', {}, t('setup.step.' + key)), h('div', { class: 'spacer' }),
        STEPS.map((s, k) => h('span', { class: `dot ${k < i ? 'done' : k === i ? 'cur' : ''}`, title: t('setup.step.' + s) }))),
      h('div', { class: 'bar' }, h('i', { style: `width:${pct}%` }))),
    h('div', { class: 'card' },
      h('p', { class: 'step-hint' }, t('setup.hint.' + key)),
      body,
      h('div', { class: 'row wizard-nav' }, backBtn, h('div', { class: 'spacer' }), msg, nextBtn))));
}

// ================================================================ DASHBOARD
let dashGuard = null; // returns true when leaving the current tab would lose unsaved work
async function renderDashboard(tabArg) {
  const d = await ll.dashData();
  app.replaceChildren();
  dashGuard = null;
  let tab = tabArg || params.get('tab') || 'home';
  const st = d.settings;
  const pct = d.progress.total ? Math.round((d.progress.doneCount / d.progress.total) * 100) : 0;
  const nextOpen = d.upcoming.find((u) => !u.status);
  const TABS = [['home', t('dash.tab.home')], ['roadmap', t('dash.tab.roadmap')], ['settings', t('dash.tab.settings')], ['history', t('dash.tab.history')]];
  const tabsEl = h('div', { class: 'tabs' });
  const body = h('div');
  const switchTab = async (k) => {
    if (k === tab) return;
    if (dashGuard && dashGuard() && !(await confirmBox(t('rm.leaveTitle'), t('rm.leaveText'), t('rm.leaveOk')))) return;
    dashGuard = null; tab = k; drawTabs(); draw();
  };
  const drawTabs = () => tabsEl.replaceChildren(...TABS.map(([k, l]) => h('button', { class: tab === k ? 'active' : '', onclick: () => switchTab(k) }, l)));

  function todayCard() {
    const td = d.today;
    let line;
    let btn;
    if (d.active) { line = t('dash.inProgress'); btn = null; }
    else if (td.open) { line = td.open.windowStart !== '00:00' ? t('dash.openFrom', { from: td.open.windowStart, to: td.open.deadline }) : t('dash.open', { to: td.open.deadline }); btn = h('button', { class: 'primary big', onclick: () => ll.startNow() }, t('dash.startNow')); }
    else if (td.done) { line = t('dash.done', { s: t('status.' + (td.status || 'passed')) }); btn = h('button', { onclick: () => ll.startNow() }, t('dash.learnAhead')); }
    else { line = t('dash.noSession'); btn = h('button', { onclick: () => ll.startNow() }, t('dash.startAnyway')); }
    return h('div', { class: 'card today' },
      h('div', { class: 'muted' }, t('dash.today')),
      bt('h2', { style: 'margin:4px 0' }, d.next ? d.next.title : t('dash.allDone')),
      d.next ? h('div', { class: 'row' }, h('span', { class: 'pill' }, `${d.next.id} · ${t('common.phaseN', { n: d.next.phase })}`), h('span', { class: 'pill' }, t('type.' + d.next.type)), d.sessions.find((s) => s.id === d.next.id && s.hasDraft) ? h('span', { class: 'pill ok' }, t('dash.savedWaiting')) : null) : null,
      h('p', { class: 'muted' }, line, ' · ', t('dash.limits', { d: st.session.durationMin, p: st.timer.maxPauseMin, e: st.timer.extendStepMin })),
      h('div', { class: 'row' }, btn, !d.active && d.next ? h('button', { onclick: () => switchTab('roadmap') }, t('dash.pickTopic')) : null));
  }

  function home() {
    return [
      !d.focusShortcutsOk ? h('div', { class: 'card', style: 'border-color:#5c4520' }, h('strong', { class: 'pill warn' }, t('dash.focusMissing')), ' ', t('dash.focusMissingText')) : null,
      todayCard(),
      h('div', { class: 'grid' },
        h('div', { class: 'card stat' }, h('div', { class: 'muted' }, t('dash.progress')), h('div', { class: 'v', dir: 'ltr' }, `${d.progress.doneCount}/${d.progress.total}`), h('div', { class: 'bar' }, h('i', { style: `width:${pct}%` }))),
        h('div', { class: 'card stat' }, h('div', { class: 'muted' }, t('dash.streak')), h('div', { class: 'v' }, `${d.progress.streak} 🔥`)),
        h('div', { class: 'card stat' }, h('div', { class: 'muted' }, t('dash.resLeft')), h('div', { class: 'v', dir: 'ltr' }, `${d.reschedulesLeft}/${st.reschedulesPerWeek}`)),
        h('div', { class: 'card stat' }, h('div', { class: 'muted' }, t('dash.roadmap')), bt('div', {}, d.curriculum.title))),
      h('div', { class: 'card' }, h('h3', {}, t('dash.upcoming')),
        h('table', { class: 'list' }, d.upcoming.map((u) => h('tr', {},
          h('td', {}, `${dayName(new Date(u.date + 'T00:00').getDay())} ${u.date}`),
          h('td', { dir: 'ltr' }, u.makeup ? t('dash.by', { t: u.deadline }) : `${u.windowStart}–${u.deadline}`),
          h('td', {}, u.makeup ? h('span', { class: 'pill warn' }, t('dash.rescheduled')) : ''),
          h('td', {}, u.status ? h('span', { class: `pill ${u.status === 'passed' || u.status === 'saved' ? 'ok' : 'warn'}` }, t('status.' + u.status)) : ''),
          h('td', {}, u === nextOpen ? h('button', { onclick: () => { const m = modal([h('h3', {}, t('res.titleDate', { d: u.date })), rescheduleForm({ slotKey: u.key, left: d.reschedulesLeft, perWeek: st.reschedulesPerWeek, submit: ll.dashReschedule, onDone: () => { m.remove(); renderDashboard(tab); } })]); } }, t('res.button')) : ''))))),
      h('div', { class: 'card' }, h('h3', {}, t('dash.mistakes')),
        d.progress.errorLog.length ? applyBidi(h('ul', {}, d.progress.errorLog.slice(-10).reverse().map((e) => h('li', {}, `${e.date} · ${e.topic}: ${e.mistake}`)))) : h('p', { class: 'muted' }, t('dash.noneYet'))),
    ];
  }

  async function startSession(s) {
    const ok = await confirmBox(t('dash.startTitle', { title: s.title }), d.today.open ? t('dash.startToday') : t('dash.startExtra'), t('dash.startOk'));
    if (ok) ll.startSession(s.id);
  }

  function roadmapTab() {
    const saveMsg = status();
    const useBtn = h('button', { class: 'primary' });
    const bar = h('div', { class: 'sticky-bar' }, h('span', { class: 'pill warn' }, t('rm.unsaved')), h('div', { class: 'spacer' }), saveMsg, useBtn);
    const panel = roadmapPanel({ current: d.curriculum, goals: () => d.profile.goals, onChange: () => sync() });
    function sync() { useBtn.textContent = panel.label(); useBtn.disabled = !panel.ready(); bar.style.display = panel.dirty() || !panel.ready() ? '' : 'none'; }
    useBtn.addEventListener('click', async () => { const r = await panel.commit(); if (r.cancelled) return; setStatus(saveMsg, r, t('rm.saved')); if (r.ok) setTimeout(() => renderDashboard('roadmap'), 800); });
    dashGuard = () => panel.dirty();
    sync();
    return [
      h('div', { class: 'card' }, bt('h3', {}, d.curriculum.title),
        d.phases.map((p) => h('div', { style: 'margin:8px 0' }, h('div', { class: 'row' }, bt('span', {}, `${p.phase}. ${p.name}`), h('div', { class: 'spacer' }), h('span', { class: 'muted', dir: 'ltr' }, `${p.done}/${p.total}`)), h('div', { class: 'bar' }, h('i', { style: `width:${p.total ? Math.round((p.done / p.total) * 100) : 0}%` })))),
        h('h4', {}, t('dash.allSessions')),
        h('div', { class: 'session-list' }, h('table', { class: 'list' }, d.sessions.map((s) => h('tr', { class: d.next && d.next.id === s.id ? 'next' : '' },
          h('td', { dir: 'ltr' }, s.id), bt('td', {}, s.title), h('td', {}, t('type.' + s.type)),
          h('td', {}, s.done ? '✅' : d.next && d.next.id === s.id ? h('span', { class: 'pill ok' }, t('dash.nextPill')) : s.incomplete ? t('dash.continue') : ''),
          h('td', {}, s.done || d.active ? '' : h('button', { onclick: () => startSession(s) }, t('dash.start')))))))),
      h('div', { class: 'card' }, h('h3', {}, t('dash.changeRoadmap')),
        h('p', { class: 'muted small' }, t('dash.progressKept')),
        panel.el),
      bar,
    ];
  }

  function section(title, form, note) {
    const msg = status();
    return h('div', { class: 'card' }, h('h3', {}, title), note ? h('p', { class: 'muted small' }, note) : null, form.el,
      h('div', { class: 'row', style: 'margin-top:12px' }, h('button', { class: 'primary', onclick: async () => { const r = await form.save(); setStatus(msg, r); } }, t('common.save')), msg));
  }

  function settingsTab() {
    const master = (() => {
      const o = h('input', { type: 'password', placeholder: t('master.currentPh') }); const n = h('input', { type: 'password', placeholder: t('master.newPh') }); const m2 = status();
      return h('div', { class: 'card' }, h('h3', {}, t('master.title'), info('master')), h('div', { class: 'row' }, o, n, h('button', { onclick: async () => { const r = await ll.changeMaster({ oldCode: o.value, newCode: n.value }); setStatus(m2, r, t('master.changed')); } }, t('master.change')), m2));
    })();
    return [
      h('div', { class: 'card' }, h('h3', {}, t('set.language'), info('appLang')), langSwitch(() => renderDashboard('settings'))),
      section(t('set.schedule'), scheduleForm(st), t('set.scheduleNote')),
      section(t('set.session'), sessionForm(st), t('set.sessionNote')),
      section(t('set.ai'), aiForm(st, d.providers)),
      section(t('set.profile'), profileForm(d.profile)),
      section(t('set.system'), systemForm(d)),
      master,
      h('div', { class: 'card' }, h('h3', {}, t('set.try')), h('p', { class: 'muted' }, t('set.tryNote')), h('button', { onclick: () => ll.startTest() }, t('set.tryBtn'))),
    ];
  }

  function historyTab() {
    const when = (x) => new Date(x).toLocaleString(LANG === 'ar' ? 'ar' : undefined);
    return [
      h('div', { class: 'card' }, h('h3', {}, t('hist.reschedules')),
        d.reschedules.length ? h('table', { class: 'list' }, d.reschedules.map((r) => h('tr', {}, h('td', {}, when(r.at)), h('td', { dir: 'ltr' }, `→ ${r.toDate} ${r.toTime}`), bt('td', {}, r.reason)))) : h('p', { class: 'muted' }, t('hist.noRes'))),
      h('div', { class: 'card' }, h('h3', {}, t('hist.quizzes')),
        d.progress.quizHistory.length ? h('table', { class: 'list' }, d.progress.quizHistory.slice(-20).reverse().map((q) => h('tr', {}, h('td', {}, when(q.date)), h('td', {}, q.sessionId), h('td', { dir: 'ltr' }, `${q.score}%`), h('td', {}, q.passed ? '✅' : '❌')))) : h('p', { class: 'muted' }, t('hist.noQuiz'))),
      h('div', { class: 'card' }, h('h3', {}, t('hist.time')),
        h('p', {}, t('hist.extensions', { n: d.extensionsCount })),
        d.masterUses.length ? h('p', { class: 'error' }, t('hist.masterUsed', { n: d.masterUses.length, last: when(d.masterUses[0].at) })) : h('p', { class: 'muted' }, t('hist.masterNever'))),
    ];
  }

  function draw() {
    body.replaceChildren(...({ home, roadmap: roadmapTab, settings: settingsTab, history: historyTab }[tab] || home)());
  }

  app.append(h('div', { class: 'dash' },
    h('div', { class: 'row' }, h('h1', {}, brand('lg')), h('div', { class: 'spacer' }), tabsEl, langSwitch(() => renderDashboard(tab))),
    body));
  drawTabs();
  draw();
}

// ================================================================ boot
(async () => {
  try {
    const prefs = await ll.uiPrefs();
    setLang(prefs.lang);
    TEXT_DIR = prefs.textDir || 'auto';
  } catch { setLang('en'); }
  if (MODE === 'lock') renderLock();
  else if (MODE === 'blackout') { document.body.classList.add('blackout'); app.append(h('div', { style: 'height:100vh;display:flex;align-items:center;justify-content:center;gap:14px;color:#555;font-size:22px;opacity:.6' }, h('img', { src: 'logo.svg', alt: '', style: 'height:40px' }), t('blackout'))); }
  else if (MODE === 'reminder') renderReminder();
  else if (MODE === 'paused') renderPaused();
  else if (MODE === 'setup') renderSetup();
  else if (MODE === 'dashboard') { renderDashboard(); ll.onDashTab((x) => renderDashboard(x)); }
})();
