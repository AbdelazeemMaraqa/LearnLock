// LearnLock main process: scheduler, reminders, session lifecycle (pause / extend / time-up), IPC.
const { app, BrowserWindow, ipcMain, Notification, Tray, Menu, nativeImage, screen, powerMonitor, dialog } = require('electron');
const fs = require('fs');
const path = require('path');
const S = require('./state');
const T = require('./session-timer');
const Sch = require('./schedule');
const lock = require('./lock');
const focus = require('./focus');
const tutor = require('./tutor');
const runner = require('./runner');
const ai = require('./ai');
const roadmap = require('./roadmap');
const autostart = require('./autostart');

app.setName('LearnLock');
app.setPath('userData', S.DATA_DIR);
if (process.platform === 'win32') app.setAppUserModelId('com.learnlock.app'); // notifications show "LearnLock"
app.setAboutPanelOptions({ applicationName: 'LearnLock', applicationVersion: app.getVersion(), copyright: 'Daily focused learning with an AI tutor' });

const PRELOAD = path.join(__dirname, 'preload.js');
const PAGE = path.join(__dirname, '..', 'renderer', 'index.html');
const BUILD = path.join(__dirname, '..', '..', 'build');
const ICON = path.join(BUILD, 'icon.png'); // window icon (Windows/Linux)
const LOG = path.join(S.DATA_DIR, 'log.txt');
const isMac = process.platform === 'darwin';

const argv = process.argv;
const TEST_NOW = argv.includes('--test-now');
const TEST_MIN = Number((argv.find((a) => a.startsWith('--minutes=')) || '').split('=')[1]) || 3;

function log(...a) {
  const line = `[${new Date().toISOString()}] ${a.join(' ')}\n`;
  process.stdout.write(line);
  try { fs.appendFileSync(LOG, line); } catch { /* ignore */ }
}

// ---------------------------------------------------------------- single instance
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
app.on('second-instance', (_e, cmd) => {
  if (S.get().activeLock) return;
  if (cmd.includes('--test-now')) {
    if (!S.get().setupDone) { openSetup(); return; }
    const m = Number((cmd.find((a) => a.startsWith('--minutes=')) || '').split('=')[1]) || 3;
    startTest(m);
  } else openDashboard();
});

const schedCtx = () => { const st = S.get(); return { schedule: st.settings.schedule, days: st.days, makeups: st.makeups, installedAt: st.installedAt }; };
const timerCfg = () => S.get().settings.timer;

function reschedulesThisWeek() {
  const ws = S.weekStart(new Date()).getTime();
  return S.get().reschedules.filter((r) => new Date(r.at).getTime() >= ws);
}
const reschedulesLeft = () => Math.max(0, S.get().settings.reschedulesPerWeek - reschedulesThisWeek().length);

// ---------------------------------------------------------------- drafts (answers saved so far)
const draftKey = () => { const L = S.get().activeLock; return L && (L.test ? `test:${L.sessionId}` : L.sessionId); };
function draft() {
  const st = S.get();
  const k = draftKey();
  if (!k) return {};
  st.drafts[k] = st.drafts[k] || {};
  return st.drafts[k];
}

// ---------------------------------------------------------------- active session
let session = null; // curriculum session of the active lock
let timer = null;
let pauseWin = null;

function broadcast(channel, payload) {
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send(channel, payload);
}

function timerState() {
  const L = S.get().activeLock;
  if (!L) return null;
  const cfg = timerCfg();
  const now = Date.now();
  return {
    status: L.status, endsAt: T.endsAt(L, now), remaining: T.remaining(L, now), now,
    extensionsLeft: T.extensionsLeft(L, cfg) === Infinity ? -1 : T.extensionsLeft(L, cfg),
    extendStepMin: cfg.extendStepMin, pauseLeftMs: T.pauseLeftMs(L, cfg, now),
    overtimeAt: L.overtimeAt, graceSec: cfg.graceSec, passed: L.passed,
  };
}

function armTimer() {
  clearTimeout(timer);
  const L = S.get().activeLock;
  if (!L) return;
  const ms = T.nextEventIn(L, timerCfg());
  if (ms == null) return;
  timer = setTimeout(onTimer, Math.min(ms + 50, 60 * 60000));
}

function onTimer() {
  const st = S.get();
  const L = st.activeLock;
  if (!L) return;
  const ev = T.step(L, timerCfg());
  S.save();
  if (ev === 'auto-resume') { log('PAUSE auto-resume (pause budget used)'); showLockAgain(); }
  if (ev === 'expired') { log(`TIME UP ${L.slotKey}`); notify('LearnLock', M('timeUp')); }
  if (ev === 'grace-over') { log('TIME UP no answer -> save & continue next session'); endLock('saved'); return; }
  broadcast('timer:update', timerState());
  armTimer();
}

function startTest(minutes) { startLock(`test@${Date.now()}`, { test: true, minutes }); }

async function startLock(slotKey, { test = false, minutes, sessionId } = {}) {
  const st = S.get();
  if (lock.isActive()) return;
  if (st.activeLock && st.activeLock.slotKey !== slotKey) return; // another session is running (maybe paused)
  let L = st.activeLock;
  if (!L) {
    const chosen = sessionId && S.sessionById(sessionId);
    const s = chosen && !st.progress.completed[chosen.id] ? chosen : S.pickSession(new Date());
    if (!s) { log('No sessions left in the roadmap.'); notify('LearnLock', M('roadmapDone')); return; }
    L = T.create({ slotKey, sessionId: s.id, test, durationMs: (minutes || st.settings.session.durationMin) * 60000 });
    st.activeLock = L;
    if (!test) st.days[slotKey] = { status: 'started', sessionId: s.id, at: new Date().toISOString() };
    S.save();
  }
  session = S.sessionById(L.sessionId) || S.pickSession(new Date());
  closeReminder();
  log(`LOCK start ${slotKey} ${session.id} "${session.title}" status=${L.status} remaining=${Math.round(T.remaining(L) / 1000)}s`);
  tutor.prepare(session).catch((e) => log('prepare failed', e.message));
  if (L.status === 'paused') { showPauseWindow(); } else { focus.on(); lock.show({ lockMode: st.settings.lockMode }); }
  armTimer();
  refreshTray();
}

function prevScheduledDay(fromDate) {
  const days = S.get().settings.schedule.days;
  const d = new Date(fromDate);
  for (let i = 0; i < 7; i++) { d.setDate(d.getDate() - 1); if (days.includes(d.getDay())) return S.ymd(d); }
  return null;
}

// reason: passed | saved | master | rescheduled
function endLock(reason) {
  const st = S.get();
  const L = st.activeLock;
  closePauseWindow();
  if (!L) { lock.hide(); return; }
  const today = S.ymd(new Date());
  const sid = L.sessionId;
  const passed = L.passed;
  const status = passed && reason !== 'rescheduled' ? 'passed' : reason;
  log(`LOCK end ${L.slotKey} reason=${reason} passed=${passed}`);
  if (!L.test) {
    st.days[L.slotKey] = { status, sessionId: sid, at: new Date().toISOString(), score: L.bestScore, extensions: L.extensions, pausedMin: Math.round(L.pausedTotalMs / 60000) };
    if (passed) {
      st.progress.completed[sid] = { date: today, score: L.bestScore };
      st.progress.incomplete = st.progress.incomplete.filter((x) => x !== sid);
      delete st.drafts[sid];
    } else if (!st.progress.incomplete.includes(sid)) {
      st.progress.incomplete.push(sid); // repeats first next time, with the saved answers
    }
    if (status === 'passed' || status === 'saved') {
      const pd = st.progress.lastDoneDate;
      if (pd !== today) {
        st.progress.streak = (pd && pd === prevScheduledDay(new Date())) ? st.progress.streak + 1 : 1;
        st.progress.lastDoneDate = today;
      }
    }
  } else delete st.drafts[`test:${sid}`];
  if (st.drafts[sid]) st.drafts[sid].savedAt = new Date().toISOString();
  st.activeLock = null;
  S.save();
  clearTimeout(timer);
  session = null;
  lock.hide();
  focus.off();
  refreshTray();
  if (status === 'passed') notify('LearnLock', M('passed', { n: st.progress.streak }));
  if (status === 'saved') notify('LearnLock', M('saved'));
}

// ---------------------------------------------------------------- pause
function showPauseWindow() {
  closePauseWindow();
  const wa = screen.getPrimaryDisplay().workArea;
  pauseWin = new BrowserWindow({
    width: 360, height: 190, x: wa.x + wa.width - 380, y: wa.y + 20, frame: false, resizable: false,
    alwaysOnTop: true, skipTaskbar: false, closable: false, minimizable: true, show: false, backgroundColor: '#0b1020',
    title: 'LearnLock — paused', webPreferences: { preload: PRELOAD, contextIsolation: true },
  });
  pauseWin.setAlwaysOnTop(true, 'floating');
  pauseWin.loadFile(PAGE, { query: { mode: 'paused' } });
  pauseWin.once('ready-to-show', () => pauseWin && pauseWin.showInactive());
}
function closePauseWindow() {
  if (pauseWin && !pauseWin.isDestroyed()) { pauseWin.setClosable(true); pauseWin.destroy(); }
  pauseWin = null;
}
function showLockAgain() {
  closePauseWindow();
  focus.on();
  lock.show({ lockMode: S.get().settings.lockMode });
}

// ---------------------------------------------------------------- reminder / notifications
let reminderWin = null;
const seen = { prepared: new Set(), ready: new Set(), reminded: new Set() };

function closeReminder() { if (reminderWin && !reminderWin.isDestroyed()) reminderWin.destroy(); reminderWin = null; }

// Tray + notification strings (the renderer has its own dictionary in src/renderer/i18n.js).
function uiLang() {
  const st = S.get();
  if (st.settings.ui && st.settings.ui.lang) return st.settings.ui.lang;
  return ['ar', 'ar-en'].includes(st.profile.language) ? 'ar' : 'en';
}
const MSG = {
  en: {
    timeUp: 'Time is up. Extend, or save your answers and continue tomorrow.',
    roadmapDone: 'You finished the whole roadmap 🎓',
    passed: 'Well done! Session complete — streak {n} 🔥',
    saved: 'Your answers are saved. This topic continues next session.',
    locksAt: 'LearnLock — session locks at {t}',
    locksAtBody: '{title} · start now or it starts automatically',
    ready: "LearnLock — today's topic is ready",
    readyBody: '{title}\nStart any time before {t}.',
    resume: 'Resume session', startToday: "Start today's session — {title}", learnAhead: 'Learn ahead — {title}',
    todayOpen: 'Today: start any time before {t}', todayDone: 'Today: done or no session',
    dashboard: 'Open dashboard', settings: 'Settings', quit: 'Quit LearnLock',
  },
  ar: {
    timeUp: 'انتهى الوقت. مدّد الوقت، أو احفظ إجاباتك وأكمل غداً.',
    roadmapDone: 'أنهيت الخطة التعليمية كاملة 🎓',
    passed: 'أحسنت! اكتملت الجلسة — سلسلة الأيام {n} 🔥',
    saved: 'تم حفظ إجاباتك. يكمل هذا الموضوع في الجلسة القادمة.',
    locksAt: 'LearnLock — تبدأ الجلسة الساعة {t}',
    locksAtBody: '{title} · ابدأ الآن أو ستبدأ تلقائياً',
    ready: 'LearnLock — موضوع اليوم جاهز',
    readyBody: '{title}\nابدأ في أي وقت قبل {t}.',
    resume: 'استئناف الجلسة', startToday: 'ابدأ جلسة اليوم — {title}', learnAhead: 'تعلّم مسبقاً — {title}',
    todayOpen: 'اليوم: ابدأ في أي وقت قبل {t}', todayDone: 'اليوم: انتهت الجلسة أو لا توجد جلسة',
    dashboard: 'فتح لوحة التحكم', settings: 'الإعدادات', quit: 'إنهاء LearnLock',
  },
};
function M(key, vars = {}) {
  const str = (MSG[uiLang()] || MSG.en)[key] || MSG.en[key] || key;
  return str.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
}

function notify(title, body, onClick) {
  try {
    if (!Notification.isSupported()) return;
    const n = new Notification({ title, body, silent: false });
    if (onClick) n.on('click', onClick);
    n.show();
  } catch { /* ignore */ }
}

function showReminder(slot) {
  const s = S.pickSession(slot.start);
  notify(M('locksAt', { t: slot.deadline }), M('locksAtBody', { title: s ? s.title : '' }));
  closeReminder();
  const wa = screen.getPrimaryDisplay().workArea;
  reminderWin = new BrowserWindow({
    width: 460, height: 320, x: wa.x + wa.width - 480, y: wa.y + 20, frame: false, resizable: false,
    alwaysOnTop: true, skipTaskbar: true, show: false, backgroundColor: '#0b1020',
    webPreferences: { preload: PRELOAD, contextIsolation: true },
  });
  reminderWin.setAlwaysOnTop(true, 'floating');
  reminderWin.loadFile(PAGE, { query: { mode: 'reminder', slot: slot.key } });
  reminderWin.once('ready-to-show', () => reminderWin && reminderWin.showInactive());
}

// ---------------------------------------------------------------- scheduler tick
function tick() {
  const st = S.get();
  if (st.activeLock || lock.isActive() || !st.setupDone) return;
  const now = new Date();
  for (const a of Sch.actions(now, schedCtx(), seen)) {
    const { slot } = a;
    if (a.type === 'prepare') {
      seen.prepared.add(slot.key);
      const s = S.pickSession(slot.start);
      if (s) tutor.prepare(s).then((c) => log(`prepared ${s.id} errors=${c.errors.length}`)).catch((e) => log('prepare', e.message));
    } else if (a.type === 'ready') {
      seen.ready.add(slot.key);
      const s = S.pickSession(now);
      notify(M('ready'), M('readyBody', { title: s ? s.title : '', t: slot.deadline }), openDashboard);
    } else if (a.type === 'remind') {
      seen.reminded.add(slot.key);
      showReminder(slot);
    } else if (a.type === 'lock') {
      startLock(slot.key);
      return;
    }
  }
  refreshTray();
}

// Start today's session now (any time), or an extra session if today's is done.
// sessionId: start that roadmap session instead of the next one (learn ahead / pick a topic).
function startNow(sessionId) {
  if (S.get().activeLock) return false;
  if (sessionId) { const s = S.sessionById(sessionId); if (!s || S.get().progress.completed[s.id]) return false; }
  const open = Sch.openSlotToday(new Date(), schedCtx());
  const today = S.ymd(new Date());
  startLock(open ? open.key : `${today}@extra${Date.now()}`, { sessionId });
  return true;
}

// ---------------------------------------------------------------- reschedule
function reschedule({ slotKey, when, time, reason }) {
  const st = S.get();
  const max = st.settings.reschedulesPerWeek;
  const used = reschedulesThisWeek().length;
  if (used >= max) return { ok: false, error: `You already used ${used}/${max} reschedules this week.` };
  if (!reason || reason.trim().length < 15) return { ok: false, error: 'Please write a real reason (at least 15 characters).' };
  if (!/^\d{2}:\d{2}$/.test(time || '')) return { ok: false, error: 'Pick a time.' };
  const now = new Date();
  const target = when === 'tomorrow' ? new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) : now;
  const date = S.ymd(target);
  const start = S.atTime(date, time);
  if (start.getTime() < Date.now() + 10 * 60000) return { ok: false, error: 'The new time must be at least 10 minutes from now.' };
  const id = `mk${Date.now()}`;
  (st.makeups[date] = st.makeups[date] || []).push({ id, time });
  if (slotKey) st.days[slotKey] = { status: 'rescheduled', to: `${date} ${time}`, at: now.toISOString() };
  st.reschedules.push({ at: now.toISOString(), from: slotKey, toDate: date, toTime: time, reason: reason.trim() });
  S.save();
  log(`RESCHEDULE ${slotKey} -> ${date} ${time}: ${reason}`);
  if (st.activeLock && st.activeLock.slotKey === slotKey) endLock('rescheduled');
  closeReminder();
  return { ok: true, date, time, remaining: max - used - 1 };
}

// ---------------------------------------------------------------- windows
let dashWin = null;
let setupWin = null;

function openDashboard(tab) {
  if (!S.get().setupDone) { openSetup(); return; }
  if (dashWin && !dashWin.isDestroyed()) { dashWin.show(); dashWin.focus(); if (tab) dashWin.webContents.send('dash:tab', tab); return; }
  lock.dock('show');
  dashWin = new BrowserWindow({ width: 1120, height: 820, title: 'LearnLock', icon: ICON, backgroundColor: '#0b1020', webPreferences: { preload: PRELOAD, contextIsolation: true } });
  dashWin.loadFile(PAGE, { query: { mode: 'dashboard', tab: typeof tab === 'string' ? tab : '' } });
  dashWin.on('closed', () => { dashWin = null; if (!lock.isActive()) lock.dock('hide'); });
}

function openSetup() {
  if (setupWin && !setupWin.isDestroyed()) { setupWin.show(); setupWin.focus(); return; }
  lock.dock('show');
  setupWin = new BrowserWindow({ width: 900, height: 820, title: 'LearnLock setup', icon: ICON, backgroundColor: '#0b1020', webPreferences: { preload: PRELOAD, contextIsolation: true } });
  setupWin.loadFile(PAGE, { query: { mode: 'setup' } });
  setupWin.on('closed', () => { setupWin = null; });
}

// ---------------------------------------------------------------- IPC: session
const sanitizeQuiz = (q) => q && ({ questions: q.questions.map(({ id, type, prompt_md, options }) => ({ id, type, prompt_md, options })) });

ipcMain.handle('lock:context', () => {
  const st = S.get();
  const L = st.activeLock;
  if (!L || !session) return null;
  return {
    session, slotKey: L.slotKey, test: L.test, passPercent: st.settings.quiz.passPercent, passed: L.passed,
    reschedulesLeft: reschedulesLeft(), reschedulesPerWeek: st.settings.reschedulesPerWeek,
    includePractice: st.settings.session.includePractice, timer: timerState(), draft: { ...draft(), quiz: undefined, result: undefined },
  };
});
ipcMain.handle('timer:state', () => timerState());

ipcMain.handle('lock:content', async () => {
  if (!session) return null;
  const c = await tutor.prepare(session);
  return { lesson: c.lesson, practice: c.practice && { ...c.practice, reference_solution: undefined }, review: c.review, errors: c.errors };
});

ipcMain.handle('quiz:get', async () => {
  if (!session) return null;
  const d = draft();
  if (!d.quiz) {
    const c = await tutor.prepare(session);
    d.quiz = c.quiz || (await tutor.genQuiz(session, null));
    S.save();
  }
  return { quiz: sanitizeQuiz(d.quiz), answers: d.answers || {}, result: d.result || null };
});

ipcMain.handle('quiz:new', async () => {
  if (!session) return null;
  const d = draft();
  const prev = d.quiz ? d.quiz.questions.map((q) => q.prompt_md.slice(0, 140)) : [];
  d.quiz = await tutor.genQuiz(session, null, prev);
  d.answers = {};
  d.result = null;
  S.save();
  return { quiz: sanitizeQuiz(d.quiz), answers: {}, result: null };
});

ipcMain.handle('quiz:submit', async (_e, answers) => {
  const st = S.get();
  const L = st.activeLock;
  const d = draft();
  if (!L || !session || !d.quiz) return null;
  d.answers = answers;
  const res = await tutor.gradeQuiz(session, d.quiz, answers);
  L.bestScore = Math.max(L.bestScore, res.percent);
  res.passed = res.percent >= st.settings.quiz.passPercent;
  if (res.passed) L.passed = true;
  if (!L.test) {
    st.progress.quizHistory.push({ sessionId: session.id, date: new Date().toISOString(), score: res.percent, passed: res.passed });
    for (const w of res.weak_points.slice(0, 5)) st.progress.errorLog.push({ date: S.ymd(new Date()), sessionId: session.id, topic: session.title, mistake: w });
    st.progress.errorLog = st.progress.errorLog.slice(-200);
  }
  res.questions = d.quiz.questions; // answers revealed only after submit
  d.result = res;
  S.save();
  broadcast('timer:update', timerState());
  return res;
});

ipcMain.handle('draft:save', (_e, patch) => {
  if (!S.get().activeLock) return false;
  const d = draft();
  for (const k of ['answers', 'practiceCode', 'practiceOut', 'tab', 'practiceReview']) if (k in patch) d[k] = patch[k];
  S.save();
  return true;
});

ipcMain.handle('session:finish', () => { const L = S.get().activeLock; if (L && L.passed) { endLock('passed'); return true; } return false; });
ipcMain.handle('session:saveAndEnd', () => { if (S.get().activeLock) endLock('saved'); return true; });

ipcMain.handle('timer:extend', () => {
  const st = S.get();
  const L = st.activeLock;
  if (!L || !T.extend(L, timerCfg())) return { ok: false, error: 'No extensions left for this session.' };
  st.extensions.push({ at: new Date().toISOString(), sessionId: L.sessionId, minutes: timerCfg().extendStepMin });
  S.save();
  log(`EXTEND +${timerCfg().extendStepMin}min (${L.extensions} used)`);
  armTimer();
  broadcast('timer:update', timerState());
  return { ok: true, timer: timerState() };
});

ipcMain.handle('timer:pause', () => {
  const st = S.get();
  const L = st.activeLock;
  if (!L || !T.pause(L, timerCfg())) return { ok: false, error: 'No pause time left for this session.' };
  S.save();
  log(`PAUSE (${Math.round(T.pauseLeftMs(L, timerCfg()) / 60000)} min of pause left)`);
  lock.hide();
  focus.off();
  showPauseWindow();
  armTimer();
  return { ok: true };
});

ipcMain.handle('timer:resume', () => {
  const st = S.get();
  const L = st.activeLock;
  if (!L || L.status !== 'paused') return false;
  const ms = T.resume(L);
  st.pauses.push({ at: new Date().toISOString(), sessionId: L.sessionId, ms });
  S.save();
  log(`RESUME after ${Math.round(ms / 1000)}s`);
  showLockAgain();
  armTimer();
  return true;
});

ipcMain.handle('tutor:ask', async (_e, question) => {
  if (!session) return 'No active session.';
  const d = draft();
  const c = await tutor.prepare(session).catch(() => null);
  const answer = await tutor.ask(session, c, d.chat || [], question);
  d.chat = [...(d.chat || []), { role: 'user', content: question }, { role: 'assistant', content: answer }].slice(-40);
  S.save();
  return answer;
});
ipcMain.handle('practice:run', async (_e, { kind, code }) => {
  if (!session) return '';
  const c = await tutor.prepare(session);
  return runner.run(kind, code, c.practice || {});
});
ipcMain.handle('practice:review', async (_e, { code, output }) => {
  if (!session) return '';
  const c = await tutor.prepare(session);
  return tutor.reviewPractice(session, c.practice, code, output);
});
ipcMain.handle('master:unlock', (_e, code) => {
  if (!S.checkMasterCode(code)) return false;
  const L = S.get().activeLock;
  S.get().masterUses.push({ at: new Date().toISOString(), slotKey: L && L.slotKey });
  S.save();
  endLock(L && L.passed ? 'passed' : 'master');
  return true;
});
ipcMain.handle('reschedule', (_e, args) => reschedule({ ...args, slotKey: args.slotKey || (S.get().activeLock && S.get().activeLock.slotKey) }));

ipcMain.handle('reminder:context', (_e, slotKey) => {
  const slot = Sch.slotsFor(S.ymd(new Date()), schedCtx()).find((s) => s.key === slotKey);
  return { slot: slot && { key: slot.key, deadline: slot.deadline }, session: S.pickSession(new Date()), reschedulesLeft: reschedulesLeft(), reschedulesPerWeek: S.get().settings.reschedulesPerWeek, durationMin: S.get().settings.session.durationMin };
});
ipcMain.handle('reminder:close', () => closeReminder());
ipcMain.handle('reminder:startNow', () => { closeReminder(); return startNow(); });

// ---------------------------------------------------------------- IPC: dashboard & settings
function publicSettings() {
  const s = S.get().settings;
  const keys = Object.fromEntries(Object.keys(s.ai.keys || {}).map((k) => [k, true]));
  return { ...s, masterHash: undefined, hasMaster: !!s.masterHash, ai: { ...s.ai, keys } };
}

ipcMain.handle('dash:data', async () => {
  const st = S.get();
  const C = S.getCurriculum();
  const now = new Date();
  const open = Sch.openSlotToday(now, schedCtx());
  const todaySlots = Sch.slotsFor(S.ymd(now), schedCtx());
  const shortcuts = focus.supported && st.settings.focus.enabled ? await focus.listShortcuts() : null;
  return {
    platform: process.platform,
    settings: publicSettings(),
    profile: st.profile,
    providers: ai.providers(),
    autostart: { supported: autostart.canRegister(), on: autostart.canRegister() ? autostart.get() : false },
    focusSupported: focus.supported,
    curriculum: { id: C.id, title: C.title, source: C.source || '', count: C.sessions.length, bundled: C.id === 'bundled-backend' },
    today: {
      learningDay: todaySlots.length > 0,
      open: open && { key: open.key, windowStart: open.windowStart, deadline: open.deadline, makeup: !!open.makeup },
      done: todaySlots.length > 0 && !open,
      status: todaySlots.map((s) => s.status).filter(Boolean).pop() || null,
    },
    active: !!st.activeLock,
    next: S.pickSession(now),
    upcoming: Sch.upcoming(now, schedCtx(), 8).map((s) => ({ key: s.key, date: s.date, windowStart: s.windowStart, deadline: s.deadline, status: s.status, makeup: !!s.makeup })),
    progress: { ...st.progress, total: C.sessions.length, doneCount: Object.keys(st.progress.completed).length },
    phases: C.phases.map((p) => {
      const ss = C.sessions.filter((s) => s.phase === p.phase);
      return { ...p, total: ss.length, done: ss.filter((s) => st.progress.completed[s.id]).length };
    }),
    sessions: C.sessions.map((s) => ({ id: s.id, phase: s.phase, title: s.title, type: s.type, done: !!st.progress.completed[s.id], incomplete: st.progress.incomplete.includes(s.id), hasDraft: !!st.drafts[s.id] })),
    reschedules: st.reschedules.slice(-20).reverse(),
    reschedulesLeft: reschedulesLeft(),
    extensionsCount: st.extensions.length,
    masterUses: st.masterUses.slice(-10).reverse(),
    focusShortcutsOk: shortcuts === null ? true : [st.settings.focus.onShortcut, st.settings.focus.offShortcut].every((n) => shortcuts.includes(n)),
  };
});

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const clampInt = (v, lo, hi, def) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def; };

// patch: any of { schedule, session, quiz, timer, reschedulesPerWeek, lockMode, autostart, focus, ai, keys }
function saveSettings(patch, { force = false } = {}) {
  const st = S.get();
  const s = st.settings;
  if (patch.schedule) {
    if (!force && JSON.stringify({ ...s.schedule, ...patch.schedule }) !== JSON.stringify(s.schedule) && Sch.nearDeadline(new Date(), schedCtx())) {
      return { ok: false, error: 'Schedule changes are blocked in the hour before your deadline. Use Reschedule instead.' };
    }
    const n = { ...s.schedule, ...patch.schedule };
    if (!Array.isArray(n.days) || !n.days.length) return { ok: false, error: 'Pick at least one learning day.' };
    if (!HHMM.test(n.windowStart) || !HHMM.test(n.deadline)) return { ok: false, error: 'Times must be HH:MM.' };
    if (n.windowStart >= n.deadline) return { ok: false, error: 'The window start must be before the deadline.' };
    n.reminderMin = clampInt(n.reminderMin, 0, 120, 15);
    n.practiceDay = clampInt(n.practiceDay, -1, 6, -1); // -1 = no practice day
    s.schedule = n;
  }
  if (patch.session) {
    const n = { ...s.session, ...patch.session };
    n.durationMin = clampInt(n.durationMin, 5, 240, 30);
    if (!['short', 'standard', 'deep'].includes(n.lessonLength)) n.lessonLength = 'short';
    n.includePractice = !!n.includePractice;
    s.session = n;
  }
  if (patch.quiz) {
    const n = { ...s.quiz, ...patch.quiz, types: { ...s.quiz.types, ...(patch.quiz.types || {}) } };
    n.count = clampInt(n.count, 1, 20, 5);
    n.passPercent = clampInt(n.passPercent, 0, 100, 70);
    if (!['easy', 'medium', 'hard'].includes(n.difficulty)) n.difficulty = 'medium';
    if (!Object.values(n.types).some(Boolean)) return { ok: false, error: 'Choose at least one question type.' };
    s.quiz = n;
  }
  if (patch.timer) {
    const n = { ...s.timer, ...patch.timer };
    n.extendStepMin = clampInt(n.extendStepMin, 1, 120, 10);
    n.maxExtensions = clampInt(n.maxExtensions, 0, 50, 3);
    n.maxPauseMin = clampInt(n.maxPauseMin, 0, 600, 15);
    n.graceSec = clampInt(n.graceSec, 15, 600, 60);
    s.timer = n;
  }
  if ('reschedulesPerWeek' in patch) s.reschedulesPerWeek = clampInt(patch.reschedulesPerWeek, 0, 14, 2);
  if (patch.lockMode) s.lockMode = patch.lockMode === 'soft' ? 'soft' : 'strict';
  if (patch.focus) s.focus = { ...s.focus, ...patch.focus };
  if ('autostart' in patch) { s.autostart = !!patch.autostart; autostart.set(s.autostart); }
  if (patch.ui) { s.ui = { lang: ['en', 'ar'].includes(patch.ui.lang) ? patch.ui.lang : '' }; refreshTray(); }
  if (patch.display) s.display = { textDir: ['auto', 'rtl', 'ltr'].includes(patch.display.textDir) ? patch.display.textDir : 'auto' };
  if (patch.ai) {
    const { provider, model, baseUrl, claudePath } = patch.ai;
    if (provider && !(provider in ai.PROVIDERS)) return { ok: false, error: 'Unknown AI provider.' };
    s.ai = { ...s.ai, ...(provider ? { provider } : {}), model: model ?? s.ai.model, baseUrl: baseUrl ?? s.ai.baseUrl, claudePath: claudePath ?? s.ai.claudePath };
  }
  if (patch.keys) {
    try { for (const [k, v] of Object.entries(patch.keys)) if (v !== undefined && v !== '__keep__') S.setSecret(k, v); } catch (e) { return { ok: false, error: e.message }; }
  }
  S.save();
  refreshTray();
  return { ok: true, settings: publicSettings() };
}

ipcMain.handle('ui:prefs', () => ({ lang: uiLang(), textDir: S.get().settings.display.textDir }));
ipcMain.handle('settings:save', (_e, patch) => saveSettings(patch, { force: !S.get().setupDone }));
ipcMain.handle('ai:test', async (_e, override) => {
  try {
    const o = { ...override };
    const p = ai.PROVIDERS[o.provider];
    if (p && p.key && (!o.apiKey || o.apiKey === '__keep__')) o.apiKey = S.getSecret(p.key);
    const r = await ai.test(o);
    return { ok: true, detail: r.model || 'connected' };
  } catch (e) { return { ok: false, error: e.message }; }
});
ipcMain.handle('profile:save', (_e, p) => {
  const st = S.get();
  const allowed = ['name', 'role', 'stack', 'goals', 'weakAreas', 'language', 'languageCustom', 'domain', 'notes'];
  for (const k of allowed) if (k in p) st.profile[k] = String(p[k] || '').slice(0, 4000);
  S.save();
  return { ok: true };
});

// Roadmaps: build/convert returns a preview; nothing changes until roadmap:save.
ipcMain.handle('roadmap:build', async (e, args) => {
  try {
    const cur = await roadmap.build(args.text ? { text: args.text } : { goals: args.goals }, {
      weeks: clampInt(args.weeks, 1, 104, 12), sessionsPerWeek: clampInt(args.sessionsPerWeek, 1, 7, 5),
      onProgress: (m) => { if (!e.sender.isDestroyed()) e.sender.send('roadmap:progress', m); },
    });
    return { ok: true, curriculum: cur };
  } catch (err) { log('roadmap build failed', err.message); return { ok: false, error: err.message }; }
});
ipcMain.handle('roadmap:fromJson', (_e, text) => { try { return { ok: true, curriculum: roadmap.fromJson(text) }; } catch (err) { return { ok: false, error: err.message }; } });
ipcMain.handle('roadmap:save', (_e, cur) => {
  if (S.get().activeLock) return { ok: false, error: 'Finish the current session first.' };
  try { const c = S.setCurriculum(cur); refreshTray(); return { ok: true, id: c.id }; } catch (err) { return { ok: false, error: err.message }; }
});
ipcMain.handle('roadmap:bundled', () => S.bundledCurriculum());
ipcMain.handle('roadmap:current', () => S.getCurriculum());
ipcMain.handle('roadmap:export', async (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const r = await dialog.showSaveDialog(win, { defaultPath: 'learnlock-roadmap.json', filters: [{ name: 'JSON', extensions: ['json'] }] });
  if (r.canceled || !r.filePath) return false;
  fs.writeFileSync(r.filePath, JSON.stringify(S.getCurriculum(), null, 2));
  return true;
});

ipcMain.handle('dash:changeMaster', (_e, { oldCode, newCode }) => {
  if (!S.checkMasterCode(oldCode)) return { ok: false, error: 'Current master code is wrong.' };
  if (!newCode || newCode.length < 6) return { ok: false, error: 'New code must be at least 6 characters.' };
  S.setMasterCode(newCode);
  return { ok: true };
});
ipcMain.handle('dash:reschedule', (_e, args) => reschedule(args));
ipcMain.handle('dash:startNow', () => { if (dashWin) dashWin.close(); return startNow(); });
ipcMain.handle('dash:startSession', (_e, id) => {
  if (S.get().activeLock) return false;
  if (dashWin) dashWin.close();
  return startNow(String(id || ''));
});
ipcMain.handle('dash:test', () => { if (S.get().activeLock) return false; if (dashWin) dashWin.close(); startTest(3); return true; });

ipcMain.handle('setup:finish', (_e, { code }) => {
  const st = S.get();
  if (!st.settings.masterHash || code) {
    if (!code || code.length < 6) return { ok: false, error: 'Master code must be at least 6 characters.' };
    S.setMasterCode(code);
  }
  st.setupDone = true;
  st.installedAt = Date.now();
  S.save();
  autostart.set(st.settings.autostart);
  if (setupWin) setupWin.close();
  openDashboard();
  refreshTray();
  return { ok: true };
});
ipcMain.handle('setup:state', () => ({ setupDone: S.get().setupDone, hasMaster: !!S.get().settings.masterHash, platform: process.platform }));
ipcMain.handle('setup:testFocus', () => focus.test());

// ---------------------------------------------------------------- tray
let tray = null;

function refreshTray() {
  if (!tray) return;
  const st = S.get();
  const L = st.activeLock;
  const open = Sch.openSlotToday(new Date(), schedCtx());
  const next = S.pickSession(new Date());
  const items = [];
  if (L && L.status === 'paused') items.push({ label: M('resume'), click: () => ipcMain.emit('timer:resume-from-tray') });
  else if (!L && next) items.push({ label: M(open ? 'startToday' : 'learnAhead', { title: next.title.slice(0, 40) }), click: startNow });
  items.push({ label: open ? M('todayOpen', { t: open.deadline }) : M('todayDone'), enabled: false });
  items.push({ type: 'separator' }, { label: M('dashboard'), click: () => openDashboard() }, { label: M('settings'), click: () => openDashboard('settings') });
  items.push({ type: 'separator' }, { label: M('quit'), enabled: !L, click: () => app.quit() });
  tray.setContextMenu(Menu.buildFromTemplate(items));
}
ipcMain.on('timer:resume-from-tray', () => {
  const L = S.get().activeLock;
  if (L && L.status === 'paused') { T.resume(L); S.save(); showLockAgain(); armTimer(); refreshTray(); }
});

// ---------------------------------------------------------------- app lifecycle
app.on('before-quit', (e) => { if (S.get().activeLock) e.preventDefault(); });
app.on('window-all-closed', () => { /* keep running in the background (tray) */ });
// Clicking the app in the Dock / launching it again while it runs opens the dashboard.
app.on('activate', () => { if (!S.get().activeLock) openDashboard(); });

app.on('browser-window-created', (_e, w) => {
  // Dev-only visual smoke test: LEARNLOCK_SHOT=<dir> saves a PNG of every window shortly after it loads.
  if (process.env.LEARNLOCK_SHOT && !app.isPackaged) {
    w.webContents.on('did-finish-load', () => setTimeout(async () => {
      if (w.isDestroyed()) return;
      const mode = new URL(w.webContents.getURL()).searchParams.get('mode');
      try { fs.writeFileSync(path.join(process.env.LEARNLOCK_SHOT, `${mode}-${Date.now()}.png`), (await w.webContents.capturePage()).toPNG()); } catch { /* ignore */ }
    }, Number(process.env.LEARNLOCK_SHOT_DELAY) || 2500));
  }
  // Dev-only scripted UI test: LEARNLOCK_EVAL_DIR=<dir> runs <dir>/<mode>.js in each window after it loads.
  if (process.env.LEARNLOCK_EVAL_DIR && !app.isPackaged) {
    w.webContents.on('did-finish-load', () => {
      const mode = new URL(w.webContents.getURL()).searchParams.get('mode');
      const f = path.join(process.env.LEARNLOCK_EVAL_DIR, `${mode}.js`);
      if (fs.existsSync(f)) {
        w.webContents.executeJavaScript(fs.readFileSync(f, 'utf8'))
          .then((r) => log(`[eval ${mode}]`, JSON.stringify(r))).catch((e) => log(`[eval ${mode} error]`, e.message));
      }
    });
  }
  w.webContents.on('console-message', (_ev, level, message, line, src) => { if (level >= 2) log(`[renderer] ${message} (${src}:${line})`); });
  w.webContents.on('render-process-gone', (_ev, d) => log(`[renderer gone] ${d.reason}`));
});

app.whenReady().then(() => {
  S.load();
  // No Quit/Close items on macOS while locked: Cmd+Q / Cmd+W do nothing. Edit roles keep copy/paste working.
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(isMac ? [{ label: 'LearnLock', submenu: [{ role: 'about' }] }] : []),
    { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] }]));
  lock.dock('hide');
  // In development (`npm start`) the bundle is Electron's own; show our icon in the Dock anyway.
  if (isMac && !app.isPackaged && app.dock) app.dock.setIcon(path.join(BUILD, 'icon-mac.png'));

  if (isMac) {
    // "Template" image: macOS tints it for light/dark menu bars (the @2x file is picked up automatically).
    const img = nativeImage.createFromPath(path.join(BUILD, 'trayTemplate.png'));
    img.setTemplateImage(true);
    tray = new Tray(img);
  } else {
    tray = new Tray(nativeImage.createFromPath(path.join(BUILD, 'tray.png')));
    tray.on('click', () => openDashboard());
  }
  tray.setToolTip('LearnLock');
  refreshTray();

  const st = S.get();
  if (st.setupDone && st.settings.autostart) autostart.set(true); // keep the login item pointing at this install

  // Resume a session that was interrupted (crash / quit / reboot).
  if (st.activeLock) {
    const L = st.activeLock;
    const sameDay = S.ymd(new Date(L.startedAt)) === S.ymd(new Date());
    if (!S.sessionById(L.sessionId)) { st.activeLock = null; S.save(); }
    else if (!sameDay || L.status === 'overtime' || (L.status === 'running' && T.remaining(L) <= 0)) { session = S.sessionById(L.sessionId); endLock('saved'); }
    else startLock(L.slotKey, { test: L.test });
  }

  if (!st.setupDone) openSetup();
  else if (TEST_NOW) startTest(TEST_MIN);
  else if (argv.includes('--dashboard') || (!argv.includes('--hidden') && !st.activeLock)) openDashboard(); // login start passes --hidden

  setInterval(tick, 20000);
  setTimeout(tick, 3000);
  powerMonitor.on('resume', () => setTimeout(tick, 2000));
  powerMonitor.on('unlock-screen', () => setTimeout(tick, 2000));
  log(`LearnLock started (data: ${S.DATA_DIR})`);
});
