// Runs practice code locally in a child process with a 5s timeout.
// SQL: bundled SQLite (sql.js). JS: the app's own Node runtime. PHP / Python: must be installed on the machine.
const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const isWin = process.platform === 'win32';
const TIMEOUT = 5000;

function findBin(names, extra = []) {
  const dirs = [...extra, ...(process.env.PATH || '').split(path.delimiter)];
  for (const n of names) {
    for (const d of dirs) {
      for (const ext of isWin ? ['.exe', '.cmd', ''] : ['']) {
        const p = path.join(d, n + ext);
        if (d && fs.existsSync(p)) return p;
      }
    }
  }
  return null;
}
const phpBin = () => findBin(['php'], ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', 'C:\\php', 'C:\\tools\\php']);
const pythonBin = () => findBin(isWin ? ['python', 'py'] : ['python3', 'python'], ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin']);

function runFile(bin, args, { input, env } = {}) {
  return new Promise((resolve) => {
    const child = execFile(bin, args, { timeout: TIMEOUT, maxBuffer: 1024 * 1024, env: { ...process.env, ...env } }, (err, stdout, stderr) => {
      let out = stdout || '';
      if (stderr) out += `\n[stderr]\n${stderr}`;
      if (err && err.killed) out += `\n[timeout] Execution exceeded ${TIMEOUT / 1000} seconds (infinite loop?)`;
      else if (err && !stderr && err.code !== undefined) out += `\n[exit ${err.code}]`;
      resolve(out.trim() || '(no output)');
    });
    child.stdin.end(input || '');
  });
}

function withTempFile(name, src, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'learnlock-'));
  const file = path.join(dir, name);
  fs.writeFileSync(file, src);
  return fn(file).finally(() => fs.rmSync(dir, { recursive: true, force: true }));
}

const stripTag = (s) => (s || '').replace(/^\s*<\?php\s*/i, '').replace(/\?>\s*$/, '');

function runPhp(code, harness) {
  const bin = phpBin();
  if (!bin) return Promise.resolve('PHP is not installed on this computer. Install PHP 8 (macOS: brew install php · Ubuntu: sudo apt install php-cli · Windows: windows.php.net), or use "Ask tutor to review" instead.');
  const src = `<?php\ndeclare(strict_types=0);\n${stripTag(code)}\n\n// ---- tests ----\n${stripTag(harness || '')}\n`;
  return withTempFile('main.php', src, (f) => runFile(bin, ['-d', 'display_errors=stderr', '-d', 'memory_limit=256M', f]));
}

function runPython(code, harness) {
  const bin = pythonBin();
  if (!bin) return Promise.resolve('Python 3 is not installed on this computer (python.org), or use "Ask tutor to review" instead.');
  return withTempFile('main.py', `${code || ''}\n\n# ---- tests ----\n${harness || ''}\n`, (f) => runFile(bin, [f]));
}

// Node via the app's own binary: Electron runs as plain Node with ELECTRON_RUN_AS_NODE.
function runJs(code, harness) {
  return withTempFile('main.js', `${code || ''}\n\n// ---- tests ----\n${harness || ''}\n`, (f) => runFile(process.execPath, [f], { env: { ELECTRON_RUN_AS_NODE: '1' } }));
}

function runSql(setupSql, userSql) {
  const script = path.join(__dirname, 'sql-child.js').replace('app.asar', 'app.asar.unpacked');
  return runFile(process.execPath, [script], { input: JSON.stringify({ setup: setupSql || '', user: userSql || '' }), env: { ELECTRON_RUN_AS_NODE: '1' } });
}

function run(kind, code, practice = {}) {
  if (kind === 'sql') return runSql(practice.setup_sql, code);
  if (kind === 'js') return runJs(code, practice.test_harness);
  if (kind === 'python') return runPython(code, practice.test_harness);
  if (kind === 'php') return runPhp(code, practice.test_harness);
  return Promise.resolve('This exercise is reviewed by the tutor; there is nothing to run.');
}

const RUNNABLE = ['php', 'sql', 'js', 'python'];
module.exports = { run, RUNNABLE, runSql, runJs, runPhp, runPython, phpBin, pythonBin };
