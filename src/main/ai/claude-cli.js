// Claude Code CLI in headless mode (uses the user's existing Claude subscription / login).
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const isWin = process.platform === 'win32';

function claudeBin(cfg) {
  const home = os.homedir();
  const cands = [cfg.claudePath,
    path.join(home, '.local', 'bin', isWin ? 'claude.exe' : 'claude'),
    '/opt/homebrew/bin/claude', '/usr/local/bin/claude',
    isWin && path.join(process.env.APPDATA || '', 'npm', 'claude.cmd')];
  return cands.find((p) => p && fs.existsSync(p)) || 'claude';
}

function run(cfg, { prompt, system, schema, timeoutMs = 300000 }) {
  return new Promise((resolve, reject) => {
    const args = ['-p', '--safe-mode', '--tools', '', '--output-format', 'json'];
    if (system) args.push('--append-system-prompt', system);
    if (schema) args.push('--json-schema', JSON.stringify(schema));
    if (cfg.model) args.push('--model', cfg.model);
    const extra = [path.join(os.homedir(), '.local', 'bin'), '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin'];
    const env = { ...process.env, PATH: [...(isWin ? [] : extra), process.env.PATH || ''].join(path.delimiter) };
    const bin = claudeBin(cfg);
    const child = spawn(bin, args, { cwd: cfg.cwd || os.tmpdir(), env, stdio: ['pipe', 'pipe', 'pipe'], shell: isWin && /\.cmd$/i.test(bin) });
    let out = '';
    let err = '';
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('Claude Code timed out')); }, timeoutMs);
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => { clearTimeout(timer); reject(new Error(e.code === 'ENOENT' ? 'Claude Code CLI not found. Install it (https://claude.com/claude-code) and log in, or choose another AI provider in Settings.' : e.message)); });
    child.on('close', (code) => {
      clearTimeout(timer);
      try {
        const env2 = JSON.parse(out);
        if (env2.is_error) return reject(new Error(env2.result || 'Claude returned an error'));
        resolve(env2);
      } catch {
        reject(new Error(`claude exited ${code}: ${(err || out).slice(0, 500)}`));
      }
    });
    child.stdin.end(prompt);
  });
}

module.exports = {
  id: 'claude-cli',
  async generate(cfg, { system, prompt, schema }) {
    const r = await run(cfg, { prompt, system, schema });
    return r.structured_output || r.result;
  },
  async chat(cfg, { system, messages }) {
    const last = messages[messages.length - 1];
    const history = messages.slice(0, -1).map((m) => `${m.role === 'user' ? 'LEARNER' : 'TUTOR'}: ${m.content}`).join('\n\n');
    const prompt = history ? `Conversation so far:\n${history}\n\nLEARNER: ${last.content}\n\nReply as the tutor.` : last.content;
    const r = await run(cfg, { prompt, system, timeoutMs: 180000 });
    return r.result;
  },
};
