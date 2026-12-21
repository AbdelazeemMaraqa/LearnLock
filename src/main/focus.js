// macOS only. Turns Focus on/off via the user's Shortcuts ("LearnLock Focus On/Off").
// With "Share across devices" enabled in System Settings > Focus, this also silences iPhone/iPad/Watch.
// Tries the `shortcuts` CLI first, then AppleScript ("Shortcuts Events") as a fallback.
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const S = require('./state');

const LOG = () => path.join(S.DATA_DIR, 'log.txt');
const log = (m) => { try { fs.appendFileSync(LOG(), `[${new Date().toISOString()}] [focus] ${m}\n`); } catch { /* ignore */ } };

function exec(cmd, args) {
  return new Promise((resolve) => {
    const child = execFile(cmd, args, { timeout: 20000, env: { ...process.env, PATH: '/usr/bin:/bin:/usr/sbin:/sbin' } }, (err, stdout, stderr) => {
      resolve({ ok: !err, detail: err ? `code=${err.code} signal=${err.signal} killed=${err.killed} stderr=${(stderr || '').trim()} stdout=${(stdout || '').trim()}` : '' });
    });
    // `shortcuts run` reads shortcut input from stdin; an open pipe makes it wait forever.
    child.stdin.end();
  });
}

async function run(name) {
  const a = await exec('/usr/bin/shortcuts', ['run', name]);
  if (a.ok) { log(`ran "${name}" via CLI`); return true; }
  log(`CLI failed for "${name}": ${a.detail}`);
  const b = await exec('/usr/bin/osascript', ['-e', `tell application "Shortcuts Events" to run shortcut "${name.replace(/"/g, '')}"`]);
  if (b.ok) { log(`ran "${name}" via AppleScript`); return true; }
  log(`AppleScript failed for "${name}": ${b.detail}`);
  return false;
}

const isMac = process.platform === 'darwin';
const enabled = () => isMac && S.get().settings.focus.enabled;
const on = () => (enabled() ? run(S.get().settings.focus.onShortcut) : Promise.resolve(false));
const off = () => (enabled() ? run(S.get().settings.focus.offShortcut) : Promise.resolve(false));
const test = async () => {
  if (!isMac) return { on: false, off: false };
  const s = S.get().settings.focus;
  const a = await run(s.onShortcut);
  await new Promise((r) => setTimeout(r, 3000));
  return { on: a, off: await run(s.offShortcut) };
};

async function listShortcuts() {
  if (!isMac) return null;
  const r = await new Promise((resolve) => { const c = execFile('/usr/bin/shortcuts', ['list'], { timeout: 10000 }, (err, out, se) => resolve({ err, out, se })); c.stdin.end(); });
  if (r.err) { log(`list failed: code=${r.err.code} ${r.se}`); return null; } // null = unknown, not "missing"
  return r.out.split('\n').map((s) => s.trim()).filter(Boolean);
}

module.exports = { on, off, test, listShortcuts, supported: isMac };
