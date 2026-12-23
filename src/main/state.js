// Persistent state: settings, profile, progress, drafts, reschedules. Stored in the per-user app data folder
// (macOS ~/Library/Application Support/LearnLock, Windows %APPDATA%\LearnLock, Linux ~/.config/LearnLock).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const curriculum = require('./curriculum');

const ROOT = path.resolve(__dirname, '..', '..');
const electron = (() => { try { const e = require('electron'); return typeof e === 'object' ? e : null; } catch { return null; } })();
const eapp = electron && electron.app;

function resolveDataDir() {
  if (process.env.LEARNLOCK_DATA) return process.env.LEARNLOCK_DATA; // tests / dev override
  if (eapp) return path.join(eapp.getPath('appData'), 'LearnLock');
  return path.join(ROOT, 'data');
}
const DATA_DIR = resolveDataDir();
const STATE_FILE = path.join(DATA_DIR, 'state.json');
const CACHE_ROOT = path.join(DATA_DIR, 'cache');
const CURRICULUM_FILE = path.join(DATA_DIR, 'curriculum.json');
const BUNDLED_CURRICULUM = path.join(ROOT, 'curriculum', 'curriculum.json');

const DEFAULTS = {
  settings: {
    schedule: {
      days: [6, 0, 1, 2, 3], // JS getDay(): 0=Sun..6=Sat. Default Sat–Wed.
      practiceDay: -1, // -1 = no practice day (follow the roadmap order); 0-6 = that weekday prefers practice sessions
      windowStart: '09:00', // today's session can be started any time from here…
      deadline: '18:00', // …and auto-locks at the deadline if not started yet
      reminderMin: 15,
    },
    session: { durationMin: 30, lessonLength: 'short', includePractice: true },
    quiz: { count: 5, types: { mcq: true, tf: false, short: false, code: false }, passPercent: 70, difficulty: 'medium' },
    timer: { extendStepMin: 10, maxExtensions: 3, maxPauseMin: 15, graceSec: 60 },
    reschedulesPerWeek: 2,
    lockMode: process.platform === 'linux' ? 'soft' : 'strict', // strict = kiosk; soft = full-screen window
    autostart: true,
    focus: { enabled: process.platform === 'darwin', onShortcut: 'LearnLock Focus On', offShortcut: 'LearnLock Focus Off' },
    ai: { provider: 'claude-cli', model: '', baseUrl: '', claudePath: '', keys: {} },
    masterHash: null, // scrypt "salt:hash"
    ui: { lang: '' }, // '' = follow the tutor language (ar/ar-en -> ar), else 'en' | 'ar'
    display: { textDir: 'auto' }, // lesson text direction: auto | rtl | ltr
  },
  profile: {
    name: '', role: '', stack: '', goals: '', weakAreas: '',
    language: 'en', // en | ar-en | ar | custom
    languageCustom: '', domain: '', notes: '',
  },
  setupDone: false,
  progress: freshProgress(),
  archivedProgress: {}, // curriculumId -> progress (when switching roadmaps)
  days: {}, // slotKey -> {status: 'passed'|'expired'|'saved'|'rescheduled'|'master', sessionId, ...}
  makeups: {}, // 'YYYY-MM-DD' -> [{id, time}] (rescheduled deadlines)
  reschedules: [], // {at, from, toDate, toTime, reason}
  extensions: [], // {at, sessionId, minutes}
  pauses: [], // {at, sessionId, ms}
  masterUses: [], // {at, slotKey}
  drafts: {}, // sessionId -> {quiz, answers, result, practiceCode, practiceOut, tab, chat, savedAt}
  activeLock: null, // see session-timer.js
  installedAt: null,
};

function freshProgress() {
  return { completed: {}, incomplete: [], quizHistory: [], errorLog: [], streak: 0, lastDoneDate: null };
}

function deepMerge(base, over) {
  if (Array.isArray(base) || typeof base !== 'object' || base === null) return over === undefined ? base : over;
  const out = { ...base };
  for (const k of Object.keys(over || {})) out[k] = deepMerge(base[k], over[k]);
  return out;
}

// v1 (flat settings, fixed start time) -> v2
function migrateV1(raw) {
  const s = raw.settings || {};
  if (!('startTime' in s) && !('durationMin' in s)) return raw;
  const n = { schedule: {}, session: {}, quiz: {}, focus: {}, ai: {} };
  if (s.days) n.schedule.days = s.days;
  if (s.practiceDay != null) n.schedule.practiceDay = s.practiceDay;
  if (s.startTime) n.schedule.deadline = s.startTime; // old fixed start becomes the latest start time
  if (s.reminderMin) n.schedule.reminderMin = s.reminderMin;
  if (s.durationMin) n.session.durationMin = s.durationMin;
  if (s.passPercent) n.quiz.passPercent = s.passPercent;
  if (s.focusOnShortcut) n.focus.onShortcut = s.focusOnShortcut;
  if (s.focusOffShortcut) n.focus.offShortcut = s.focusOffShortcut;
  if (s.model) n.ai.model = s.model;
  if (s.claudePath) n.ai.claudePath = s.claudePath;
  if (s.reschedulesPerWeek) n.reschedulesPerWeek = s.reschedulesPerWeek;
  if (s.masterHash) n.masterHash = s.masterHash;
  raw.settings = n;
  delete raw.overrides;
  // old slot keys "<date>@base" stay valid (schedule.js treats them as "<date>@day")
  if (s.masterHash) raw.setupDone = true;
  return raw;
}

// One-time copy of a dev checkout's data (~/LearnLock/data, content/cache, prompts/profile.md) into the app data folder.
function migrateLegacyFiles() {
  if (fs.existsSync(STATE_FILE) || process.env.LEARNLOCK_DATA) return null;
  // v1 ran from a checkout (usually ~/LearnLock); the installed app looks there too.
  const base = [ROOT, path.join(require('os').homedir(), 'LearnLock')].find((d) => fs.existsSync(path.join(d, 'data', 'state.json')));
  if (!base) return null;
  const legacyState = path.join(base, 'data', 'state.json');
  const raw = JSON.parse(fs.readFileSync(legacyState, 'utf8'));
  const legacyCache = path.join(base, 'content', 'cache');
  if (fs.existsSync(legacyCache)) {
    const dest = path.join(CACHE_ROOT, 'bundled-backend');
    fs.mkdirSync(dest, { recursive: true });
    for (const f of fs.readdirSync(legacyCache)) if (f.endsWith('.json')) fs.copyFileSync(path.join(legacyCache, f), path.join(dest, f));
  }
  const prof = path.join(base, 'prompts', 'profile.md');
  if (fs.existsSync(prof) && !raw.profile) {
    const md = fs.readFileSync(prof, 'utf8');
    const name = (md.match(/Name:\s*([^.\n]+)/) || [])[1] || '';
    raw.profile = { name: name.trim(), language: /arabic/i.test(md) ? 'ar-en' : 'en', notes: md.replace(/^# .*\n/, '').trim() };
  }
  return raw;
}

// v1 active lock {startedAt, endsAt, passed, bestScore} -> session-timer shape
function migrateLock(L) {
  if (!L || 'durationMs' in L) return L || null;
  return {
    slotKey: L.slotKey, sessionId: L.sessionId, test: !!L.test, startedAt: L.startedAt, durationMs: Math.max(0, (L.endsAt || L.startedAt) - L.startedAt),
    extendedMs: 0, extensions: 0, pausedAt: null, pausedTotalMs: 0, status: 'running', overtimeAt: null, passed: !!L.passed, bestScore: L.bestScore || 0,
  };
}

let state = null;

function load() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  let raw = migrateLegacyFiles();
  if (!raw) { try { raw = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); } catch { raw = {}; } }
  raw = migrateV1(raw);
  raw.activeLock = migrateLock(raw.activeLock);
  state = deepMerge(JSON.parse(JSON.stringify(DEFAULTS)), raw);
  save();
  loadCurriculum();
  return state;
}

function save() {
  const tmp = STATE_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
  fs.renameSync(tmp, STATE_FILE);
}

function get() { return state || load(); }

// ---------- curriculum ----------
let CUR = null;
function loadCurriculum() {
  const file = fs.existsSync(CURRICULUM_FILE) ? CURRICULUM_FILE : BUNDLED_CURRICULUM;
  CUR = curriculum.normalize(JSON.parse(fs.readFileSync(file, 'utf8')));
  return CUR;
}
function getCurriculum() { return CUR || loadCurriculum(); }

// Replaces the active roadmap. Progress is archived per roadmap and restored if you switch back.
function setCurriculum(cur) {
  const c = curriculum.normalize(cur);
  const errs = curriculum.validate(c);
  if (errs.length) throw new Error(errs.slice(0, 8).join('\n'));
  const st = get();
  const oldId = getCurriculum().id;
  if (oldId !== c.id) {
    st.archivedProgress[oldId] = st.progress;
    st.progress = st.archivedProgress[c.id] || freshProgress();
    delete st.archivedProgress[c.id];
  }
  if (c.id === 'bundled-backend') { try { fs.unlinkSync(CURRICULUM_FILE); } catch { /* none */ } } else fs.writeFileSync(CURRICULUM_FILE, JSON.stringify(c, null, 2));
  CUR = c;
  save();
  return c;
}
function bundledCurriculum() { return curriculum.normalize(JSON.parse(fs.readFileSync(BUNDLED_CURRICULUM, 'utf8'))); }
function cacheDir() {
  const d = path.join(CACHE_ROOT, getCurriculum().id);
  fs.mkdirSync(d, { recursive: true });
  return d;
}

// ---------- dates ----------
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function atTime(dateStr, hhmm) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [h, mi] = hhmm.split(':').map(Number);
  return new Date(y, m - 1, d, h, mi, 0, 0);
}
// Week window Sat–Fri containing d
function weekStart(d) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const back = (x.getDay() - 6 + 7) % 7; // days since Saturday
  x.setDate(x.getDate() - back);
  return x;
}

// ---------- master code ----------
function setMasterCode(code) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(code, salt, 64).toString('hex');
  get().settings.masterHash = `${salt}:${hash}`;
  save();
}
function checkMasterCode(code) {
  const mh = get().settings.masterHash;
  if (!mh || !code) return false;
  const [salt, hash] = mh.split(':');
  const test = crypto.scryptSync(code, salt, 64);
  return crypto.timingSafeEqual(test, Buffer.from(hash, 'hex'));
}

// ---------- secrets (API keys) ----------
// Encrypted with the OS keychain via Electron safeStorage; never stored in plain text.
function setSecret(name, value) {
  const keys = get().settings.ai.keys;
  if (!value) { delete keys[name]; save(); return; }
  const ss = electron && electron.safeStorage;
  if (!ss || !ss.isEncryptionAvailable()) throw new Error('Secure storage is not available on this system (Linux: install gnome-keyring or kwallet).');
  keys[name] = ss.encryptString(value).toString('base64');
  save();
}
function getSecret(name) {
  const v = get().settings.ai.keys[name];
  if (!v) return process.env[{ anthropic: 'ANTHROPIC_API_KEY', openai: 'OPENAI_API_KEY', gemini: 'GEMINI_API_KEY' }[name]] || '';
  try { return electron.safeStorage.decryptString(Buffer.from(v, 'base64')); } catch { return ''; }
}

// ---------- sessions ----------
function sessionById(id) { return getCurriculum().sessions.find((s) => s.id === id); }

// Picks today's session: incomplete first, then next uncompleted of the right type.
function pickSession(date = new Date()) {
  const st = get();
  const C = getCurriculum();
  const done = st.progress.completed;
  const hasPractice = C.sessions.some((s) => s.type === 'practice');
  const pd = st.settings.schedule.practiceDay;
  const pending = st.progress.incomplete.map(sessionById).filter((s) => s && !done[s.id]);
  if (pd == null || pd < 0) return pending[0] || C.sessions.find((s) => !done[s.id]) || null; // no practice day: roadmap order
  const isPracticeDay = hasPractice && date.getDay() === pd;
  const wanted = isPracticeDay ? ['practice'] : ['learn', 'mock', 'review'];
  const p = pending.find((s) => wanted.includes(s.type)) || pending[0];
  if (p) return p;
  return C.sessions.find((s) => !done[s.id] && wanted.includes(s.type)) || C.sessions.find((s) => !done[s.id]) || null;
}

// For spaced review: a random completed learn session from an earlier point
function pickReviewTopic(current) {
  const done = Object.keys(get().progress.completed).map(sessionById)
    .filter((s) => s && s.type === 'learn' && (!current || s.phase < current.phase || s.id < current.id));
  if (!done.length) return null;
  return done[Math.floor(Math.random() * done.length)];
}

module.exports = {
  ROOT, DATA_DIR, DEFAULTS, load, save, get, ymd, atTime, weekStart, freshProgress,
  setMasterCode, checkMasterCode, setSecret, getSecret,
  getCurriculum, setCurriculum, bundledCurriculum, cacheDir, sessionById, pickSession, pickReviewTopic,
  migrateV1, migrateLock, deepMerge,
};
