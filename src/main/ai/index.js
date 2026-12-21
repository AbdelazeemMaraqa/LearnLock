// Provider-neutral AI access. Settings → AI provider chooses the backend.
const S = require('../state');
const { extractJson } = require('./json');

const PROVIDERS = {
  'claude-cli': { label: 'Claude Code CLI (your Claude subscription)', impl: () => require('./claude-cli'), key: null },
  anthropic: { label: 'Anthropic API (Claude)', impl: () => require('./anthropic'), key: 'anthropic' },
  openai: { label: 'OpenAI API', impl: () => require('./openai'), key: 'openai' },
  gemini: { label: 'Google Gemini API', impl: () => require('./gemini'), key: 'gemini' },
  compatible: { label: 'OpenAI-compatible (OpenRouter, Groq, Ollama, LM Studio…)', impl: () => require('./openai'), key: 'compatible' },
};

function config(override) {
  const ai = { ...S.get().settings.ai, ...(override || {}) };
  if (process.env.LEARNLOCK_FAKE_AI) return { provider: 'fake', impl: require('./fake'), cfg: { cwd: require('path').join(S.DATA_DIR, 'claude-cwd') } };
  const p = PROVIDERS[ai.provider] || PROVIDERS['claude-cli'];
  const path = require('path');
  return {
    provider: ai.provider in PROVIDERS ? ai.provider : 'claude-cli',
    impl: p.impl(),
    cfg: {
      model: ai.model || '', baseUrl: ai.baseUrl || '', claudePath: ai.claudePath || '',
      apiKey: override && override.apiKey != null ? override.apiKey : (p.key ? S.getSecret(p.key) : ''),
      cwd: path.join(S.DATA_DIR, 'claude-cwd'),
    },
  };
}

async function withRetry(fn, tries = 2) {
  let last;
  for (let i = 0; i < tries; i++) {
    try { return await fn(); } catch (e) { last = e; }
  }
  throw last;
}

// Returns an object matching `schema`.
function generate({ system, prompt, schema }) {
  const { impl, cfg } = config();
  require('fs').mkdirSync(cfg.cwd, { recursive: true });
  return withRetry(async () => {
    const out = await impl.generate(cfg, { system, prompt, schema });
    return typeof out === 'string' ? extractJson(out) : out;
  });
}

// messages: [{role: 'user'|'assistant', content}] -> reply text
function chat({ system, messages }) {
  const { impl, cfg } = config();
  require('fs').mkdirSync(cfg.cwd, { recursive: true });
  return impl.chat(cfg, { system, messages });
}

// Quick connectivity check with unsaved settings from the Settings form.
async function test(override) {
  const { impl, cfg } = config(override);
  require('fs').mkdirSync(cfg.cwd, { recursive: true });
  const r = await impl.generate(cfg, {
    system: 'You are a connectivity check.',
    prompt: 'Reply with {"ok": true, "model": "<your model name>"}.',
    schema: { type: 'object', properties: { ok: { type: 'boolean' }, model: { type: 'string' } }, required: ['ok', 'model'] },
  });
  return typeof r === 'string' ? extractJson(r) : r;
}

const providers = () => Object.entries(PROVIDERS).map(([id, p]) => ({ id, label: p.label, needsKey: !!p.key, defaultModel: p.impl().DEFAULT_MODEL || '' }));

module.exports = { generate, chat, test, providers, PROVIDERS };
