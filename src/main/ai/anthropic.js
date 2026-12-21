// Anthropic Messages API via the official SDK. Structured output uses output_config.format (JSON schema).
const Anthropic = require('@anthropic-ai/sdk');
const { jsonSchemaOutputFormat } = require('@anthropic-ai/sdk/helpers/json-schema');
const { extractJson } = require('./json');

const DEFAULT_MODEL = 'claude-opus-5-5';
const FALLBACK_MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-fable-5-2', 'claude-opus-5'];

function client(cfg) {
  if (!cfg.apiKey) throw new Error('Anthropic API key is missing. Add it in Settings → AI provider.');
  return new Anthropic({ apiKey: cfg.apiKey, ...(cfg.baseUrl ? { baseURL: cfg.baseUrl } : {}) });
}

// Server-side refusal fallback is supported on these models; it re-runs a declined request on a fallback model.
const fallbackOpts = (model) => (FALLBACK_MODELS.includes(model) ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } : {});

function text(msg) {
  if (msg.stop_reason === 'refusal') throw new Error('The model declined this request.');
  return msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
}

module.exports = {
  id: 'anthropic',
  DEFAULT_MODEL,
  async generate(cfg, { system, prompt, schema }) {
    const model = cfg.model || DEFAULT_MODEL;
    const fmt = jsonSchemaOutputFormat(schema);
    const stream = client(cfg).beta.messages.stream({
      model, max_tokens: 32000, system,
      messages: [{ role: 'user', content: prompt }],
      output_config: { format: { type: fmt.type, schema: fmt.schema } },
      ...fallbackOpts(model),
    });
    return extractJson(text(await stream.finalMessage()));
  },
  async chat(cfg, { system, messages }) {
    const model = cfg.model || DEFAULT_MODEL;
    const msg = await client(cfg).beta.messages.create({
      model, max_tokens: 8000, system,
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
      ...fallbackOpts(model),
    });
    return text(msg);
  },
};
