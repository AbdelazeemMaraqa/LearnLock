// OpenAI Chat Completions, and any OpenAI-compatible endpoint (OpenRouter, Groq, Together, Ollama, LM Studio, …).
const { extractJson, simplifySchema, dropNulls } = require('./json');

const DEFAULT_MODEL = 'gpt-5';

async function call(cfg, body) {
  const base = (cfg.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
  if (!cfg.apiKey && !cfg.baseUrl) throw new Error('OpenAI API key is missing. Add it in Settings → AI provider.');
  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(cfg.apiKey ? { authorization: `Bearer ${cfg.apiKey}` } : {}) },
    body: JSON.stringify({ model: cfg.model || DEFAULT_MODEL, ...body }),
    signal: AbortSignal.timeout(300000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`AI provider error ${res.status}: ${(data.error && data.error.message) || JSON.stringify(data).slice(0, 300)}`);
  const choice = data.choices && data.choices[0];
  if (!choice) throw new Error('AI provider returned no choices');
  return choice.message.content || '';
}

module.exports = {
  id: 'openai',
  DEFAULT_MODEL,
  async generate(cfg, { system, prompt, schema }) {
    const messages = [{ role: 'system', content: system }, { role: 'user', content: prompt }];
    try {
      const out = await call(cfg, { messages, response_format: { type: 'json_schema', json_schema: { name: 'output', strict: true, schema: simplifySchema(schema, { strict: true }) } } });
      return dropNulls(extractJson(out));
    } catch (e) {
      // Many compatible servers don't support json_schema: fall back to plain JSON instructions.
      if (!/json_schema|response_format|400|422/i.test(e.message)) throw e;
      const out = await call(cfg, { messages: [...messages.slice(0, 1), { role: 'user', content: `${prompt}\n\nRespond with ONLY a JSON object matching this JSON Schema:\n${JSON.stringify(schema)}` }] });
      return extractJson(out);
    }
  },
  async chat(cfg, { system, messages }) {
    return call(cfg, { messages: [{ role: 'system', content: system }, ...messages] });
  },
};
