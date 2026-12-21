// Lock window: full-screen window on the primary display + blackout windows on every other display.
// strict: kiosk mode (macOS hides Dock/menu bar and blocks Cmd+Tab, Force Quit, …; Windows/Linux get a
//         full-screen always-on-top window with common shortcuts swallowed and focus stolen back).
// soft:   full-screen always-on-top window only (no shortcut blocking or focus stealing).
const { app, BrowserWindow, screen, globalShortcut, powerMonitor } = require('electron');
const path = require('path');

const PRELOAD = path.join(__dirname, 'preload.js');
const PAGE = path.join(__dirname, '..', 'renderer', 'index.html');
const DEV_NOKIOSK = !!process.env.LEARNLOCK_NOKIOSK; // dev smoke tests only: windowed, no lockdown
const isMac = process.platform === 'darwin';
const dock = (fn) => { if (isMac && app.dock) { try { const r = app.dock[fn](); if (r && r.catch) r.catch(() => {}); } catch { /* ignore */ } } };
let strict = true;

let mainWin = null;
let blackouts = [];
let active = false;
let refocusTimer = null;

function makeWin(display, mode) {
  const b = display.bounds;
  const w = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height,
    show: false, frame: false, kiosk: mode === 'lock' && strict && !DEV_NOKIOSK, fullscreen: mode === 'lock' && !strict && !DEV_NOKIOSK ? true : (mode !== 'lock' ? false : undefined),
    alwaysOnTop: true, skipTaskbar: true, closable: false, minimizable: false, maximizable: false,
    movable: false, resizable: false, hasShadow: false, backgroundColor: '#0b1020',
    webPreferences: { preload: PRELOAD, contextIsolation: true, nodeIntegration: false, devTools: !app.isPackaged && process.argv.includes('--devtools') },
  });
  w.setAlwaysOnTop(true, 'screen-saver');
  w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  w.loadFile(PAGE, { query: { mode } });
  w.on('close', (e) => { if (active) e.preventDefault(); });
  w.webContents.on('will-navigate', (e) => e.preventDefault());
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.once('ready-to-show', () => { w.show(); if (mode === 'lock' && strict && !DEV_NOKIOSK) w.setKiosk(true); });
  return w;
}

function buildBlackouts() {
  blackouts.forEach((w) => { if (!w.isDestroyed()) { w.removeAllListeners('close'); w.destroy(); } });
  const primary = screen.getPrimaryDisplay();
  blackouts = screen.getAllDisplays().filter((d) => d.id !== primary.id).map((d) => makeWin(d, 'blackout'));
}

function refocus() {
  if (!active || !strict || !mainWin || mainWin.isDestroyed() || DEV_NOKIOSK) return;
  app.focus({ steal: true });
  if (!mainWin.isVisible()) mainWin.show();
  if (!mainWin.isKiosk()) mainWin.setKiosk(true);
  mainWin.moveTop();
  mainWin.focus();
}

const SWALLOW = isMac
  ? ['Command+Space', 'Command+Q', 'Command+W', 'Command+H', 'Command+M', 'Command+Option+Escape', 'Command+Tab', 'Command+Option+D', 'Control+Up', 'Control+Down', 'Control+Left', 'Control+Right', 'F3', 'F4', 'Command+Option+H']
  : ['Alt+F4', 'Alt+Tab', 'Super+D', 'Super+Tab', 'Control+W', 'Control+Q', 'Super+M', 'F11'];

function onDisplaysChanged() { if (active) buildBlackouts(); }
function onResume() { if (active) setTimeout(refocus, 500); }

function show({ lockMode = 'strict' } = {}) {
  if (active && mainWin && !mainWin.isDestroyed()) { refocus(); return mainWin; }
  active = true;
  strict = lockMode !== 'soft';
  if (DEV_NOKIOSK) {
    mainWin = makeWin({ bounds: { x: 80, y: 60, width: 1400, height: 900 } }, 'lock');
    mainWin.setAlwaysOnTop(false);
    if (process.env.LEARNLOCK_SNAP) devSnapshots(mainWin, process.env.LEARNLOCK_SNAP);
    if (process.env.LEARNLOCK_EVAL) {
      const w = mainWin;
      setTimeout(() => w.webContents.executeJavaScript(process.env.LEARNLOCK_EVAL)
        .then((r) => console.log('[eval]', JSON.stringify(r))).catch((e) => console.log('[eval error]', e.message)), 3000);
    }
    return mainWin;
  }
  dock('show');
  mainWin = makeWin(screen.getPrimaryDisplay(), 'lock');
  buildBlackouts();
  if (strict) {
    mainWin.on('blur', () => setTimeout(refocus, 150));
    for (const k of SWALLOW) { try { globalShortcut.register(k, () => {}); } catch { /* system-owned */ } }
  }
  screen.on('display-added', onDisplaysChanged);
  screen.on('display-removed', onDisplaysChanged);
  powerMonitor.on('resume', onResume);
  powerMonitor.on('unlock-screen', onResume);
  refocusTimer = setInterval(() => {
    if (!mainWin || mainWin.isDestroyed()) return;
    if (!mainWin.isFocused()) refocus();
  }, 2000);
  return mainWin;
}

function hide() {
  active = false;
  clearInterval(refocusTimer);
  globalShortcut.unregisterAll();
  screen.removeListener('display-added', onDisplaysChanged);
  screen.removeListener('display-removed', onDisplaysChanged);
  powerMonitor.removeListener('resume', onResume);
  powerMonitor.removeListener('unlock-screen', onResume);
  for (const w of [mainWin, ...blackouts]) {
    if (w && !w.isDestroyed()) { try { w.setKiosk(false); } catch { /* ignore */ } w.destroy(); }
  }
  mainWin = null;
  blackouts = [];
  dock('hide');
}

// Dev-only: capture each tab to PNG for visual smoke tests.
async function devSnapshots(w, dir) {
  const fs = require('fs');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const snap = async (name) => fs.writeFileSync(require('path').join(dir, name + '.png'), (await w.webContents.capturePage()).toPNG());
  const click = (i) => w.webContents.executeJavaScript(`document.querySelectorAll('.tabs button')[${i}].click()`);
  await wait(4000); await snap('1-learn');
  await click(1); await wait(1500); await snap('2-practice');
  await w.webContents.executeJavaScript(`[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Run PHP')).click()`); await wait(2500); await snap('3-practice-run');
  await click(2); await wait(2000); await snap('4-quiz');
}

module.exports = { show, hide, isActive: () => active, window: () => mainWin, dock };
