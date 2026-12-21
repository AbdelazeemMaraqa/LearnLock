// Google Gemini (Generative Language API).
const { extractJson, simplifySchema } = require('./json');

const DEFAULT_MODEL = 'gemini-2.5-pro';

async function call(cfg, body) {
  if (!cfg.apiKey) throw new Error('Gemini API key is missing. Add it in Settings → AI provider.');
  const base = (cfg.baseUrl || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');
  const res = await fetch(`${base}/models/${encodeURIComponent(cfg.model || DEFAULT_MODEL)}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': cfg.apiKey },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(300000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Gemini error ${res.status}: ${(data.error && data.error.message) || JSON.stringify(data).slice(0, 300)}`);
  const parts = (((data.candidates || [])[0] || {}).content || {}).parts || [];
  return parts.map((p) => p.text || '').join('');
}

module.exports = {
  id: 'gemini',
  DEFAULT_MODEL,
  async generate(cfg, { system, prompt, schema }) {
    const out = await call(cfg, {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', responseJsonSchema: simplifySchema(schema) },
    });
    return extractJson(out);
  },
  async chat(cfg, { system, messages }) {
    return call(cfg, {
      systemInstruction: { parts: [{ text: system }] },
      contents: messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
    });
  },
};
