// Pure session-clock logic (no Electron): running / paused / overtime, extensions and pause budget.
// The lock object is persisted as state.activeLock so a crash or reboot resumes the same clock.

function create({ slotKey, sessionId, test = false, durationMs, now = Date.now() }) {
  return {
    slotKey, sessionId, test, startedAt: now, durationMs,
    extendedMs: 0, extensions: 0, pausedAt: null, pausedTotalMs: 0,
    status: 'running', overtimeAt: null, passed: false, bestScore: 0,
  };
}

// Absolute end time. While paused the end moves forward with the clock, so the remaining time is frozen.
function endsAt(l, now = Date.now()) {
  const paused = l.status === 'paused' && l.pausedAt ? now - l.pausedAt : 0;
  return l.startedAt + l.durationMs + l.extendedMs + l.pausedTotalMs + paused;
}
const remaining = (l, now = Date.now()) => endsAt(l, now) - now;

function extensionsLeft(l, cfg) {
  if (!cfg.maxExtensions) return Infinity; // 0 = unlimited
  return Math.max(0, cfg.maxExtensions - l.extensions);
}
const canExtend = (l, cfg) => extensionsLeft(l, cfg) > 0 && cfg.extendStepMin > 0;

// Adds extendStepMin. From overtime, the extra time counts from now.
function extend(l, cfg, now = Date.now()) {
  if (!canExtend(l, cfg)) return false;
  const base = endsAt(l, now);
  const next = Math.max(base, now) + cfg.extendStepMin * 60000;
  l.extendedMs += next - base;
  l.extensions += 1;
  if (l.status === 'overtime') { l.status = 'running'; l.overtimeAt = null; }
  return true;
}

function pauseLeftMs(l, cfg, now = Date.now()) {
  const used = l.pausedTotalMs + (l.status === 'paused' && l.pausedAt ? now - l.pausedAt : 0);
  return Math.max(0, (cfg.maxPauseMin || 0) * 60000 - used);
}

function pause(l, cfg, now = Date.now()) {
  if (l.status !== 'running' || pauseLeftMs(l, cfg, now) <= 0 || remaining(l, now) <= 0) return false;
  l.status = 'paused';
  l.pausedAt = now;
  return true;
}

function resume(l, now = Date.now()) {
  if (l.status !== 'paused') return 0;
  const ms = now - l.pausedAt;
  l.pausedTotalMs += ms;
  l.pausedAt = null;
  l.status = 'running';
  return ms;
}

// Advances the state machine. Returns the event that happened, if any:
// 'auto-resume' (pause budget used up), 'expired' (time is up, ask the learner), 'grace-over' (no answer: save & end).
function step(l, cfg, now = Date.now()) {
  if (l.status === 'paused' && pauseLeftMs(l, cfg, now) <= 0) {
    // Resume exactly at the moment the budget ran out.
    resume(l, now - (l.pausedTotalMs + (now - l.pausedAt) - cfg.maxPauseMin * 60000));
    l.pausedTotalMs = cfg.maxPauseMin * 60000;
    return 'auto-resume';
  }
  if (l.status === 'running' && remaining(l, now) <= 0) {
    l.status = 'overtime';
    l.overtimeAt = now;
    return 'expired';
  }
  if (l.status === 'overtime' && now - l.overtimeAt >= (cfg.graceSec || 60) * 1000) return 'grace-over';
  return null;
}

// Milliseconds until step() could next return an event (for scheduling a precise timer).
function nextEventIn(l, cfg, now = Date.now()) {
  if (l.status === 'paused') return pauseLeftMs(l, cfg, now);
  if (l.status === 'running') return Math.max(0, remaining(l, now));
  if (l.status === 'overtime') return Math.max(0, l.overtimeAt + (cfg.graceSec || 60) * 1000 - now);
  return null;
}

module.exports = { create, endsAt, remaining, extensionsLeft, canExtend, extend, pauseLeftMs, pause, resume, step, nextEventIn };
