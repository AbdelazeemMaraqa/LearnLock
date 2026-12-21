// Validates the bundled curriculum.json: schema (shared with the app) plus coverage of the backend roadmap topics.
const C = require('../src/main/curriculum');
const c = C.normalize(require('../curriculum/curriculum.json'));
const errors = C.validate(c);
const text = JSON.stringify(c.sessions).toLowerCase();
const must = ['service container', 'n+1', 'eloquent', 'transaction', 'isolation', 'mvcc', 'deadlock', 'keyset', 'explain', 'two-sum', 'sliding window', 'binary search', 'merge intervals', 'bfs', 'heap', 'dynamic programming', 'cache-aside', 'stampede', 'rate limit', 'idempoten', 'dead letter', 'inverted index', 'analyzer', 'keyword', 'aliases', 'search_after', 'solr', 'couchbase', 'outbox', 'saga', 'circuit breaker', 'capacity', 'sharding', 'url shortener', 'notification service', 'multi-stage', 'readiness', 'graceful shutdown', 'github actions', 'solid', 'hexagonal', 'openapi', 'rbac', 'ssrf', 'mass assignment', 'test', 'postmortem', 'technical debt', 'scrum', 'mock', 'self-introduction'];
for (const k of must) if (!text.includes(k)) errors.push(`roadmap topic not covered: ${k}`);
for (const p of c.phases) if (!c.sessions.some((s) => s.phase === p.phase && s.type === 'practice')) errors.push(`phase ${p.phase} has no practice day`);
const practice = c.sessions.filter((s) => s.type === 'practice').length;
console.log(`${c.sessions.length} sessions: ${c.sessions.length - practice} learn/mock + ${practice} practice`);
if (errors.length) { errors.forEach((e) => console.error('✗', e)); process.exit(1); }
console.log('✓ curriculum valid; all roadmap topics covered');
