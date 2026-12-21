// Pulls a JSON object out of model text (plain JSON, ```json fences, or prose around it).
function extractJson(text) {
  if (text == null) throw new Error('Empty model response');
  if (typeof text === 'object') return text;
  const t = String(text).trim();
  try { return JSON.parse(t); } catch { /* keep looking */ }
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) { try { return JSON.parse(fence[1].trim()); } catch { /* keep looking */ } }
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start >= 0 && end > start) { try { return JSON.parse(t.slice(start, end + 1)); } catch { /* fall through */ } }
  throw new Error(`Model did not return valid JSON: ${t.slice(0, 200)}`);
}

// Gemini / OpenAI strict mode accept a subset of JSON Schema; strip what they reject.
function simplifySchema(schema, { strict = false } = {}) {
  if (Array.isArray(schema)) return schema.map((s) => simplifySchema(s, { strict }));
  if (!schema || typeof schema !== 'object') return schema;
  const out = {};
  for (const [k, v] of Object.entries(schema)) {
    if (k === 'properties') out.properties = Object.fromEntries(Object.entries(v).map(([pk, pv]) => [pk, simplifySchema(pv, { strict })]));
    else if (k === 'items') out.items = simplifySchema(v, { strict });
    else out[k] = v;
  }
  if (strict && out.type === 'object' && out.properties) {
    // OpenAI strict: every property required; optional ones become nullable.
    const req = new Set(out.required || []);
    for (const [pk, pv] of Object.entries(out.properties)) {
      if (!req.has(pk)) out.properties[pk] = { ...pv, type: [pv.type, 'null'] };
    }
    out.required = Object.keys(out.properties);
    out.additionalProperties = false;
  }
  return out;
}

// Removes null values produced by strict-mode nullable fields.
function dropNulls(v) {
  if (Array.isArray(v)) return v.map(dropNulls);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null).map(([k, x]) => [k, dropNulls(x)]));
  return v;
}

module.exports = { extractJson, simplifySchema, dropNulls };
