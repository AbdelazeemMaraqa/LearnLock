// Builds curriculum.json from the backend roadmap, expanded
// into 30-minute sessions. Rhythm: 4 learn sessions (Sat–Tue) + 1 practice session (Wed).
// Every second practice day also includes a no-notes review of an older topic.
// Run: node curriculum/build.js
const fs = require('fs');
const path = require('path');

const o = (s) => s.split(';').map((x) => x.trim()).filter(Boolean);

// Each phase: learn = [title, objectives], practice = [title, objectives, kind]
// kind: php | sql | design | verbal  (decides which practice editor/runner is used)
const phases = [
  {
    phase: 1, name: 'PHP + Laravel internals & backend performance',
    learn: [
      ['PHP OOP refresher: interfaces vs abstract classes', 'when to use each; contracts vs partial implementation; Laravel examples (Contracts)'],
      ['Traits, composition vs inheritance', 'trait conflict resolution; why composition scales better; refactor an inheritance tree'],
      ['Exceptions, strict_types and enums', 'exception hierarchy design; declare(strict_types=1) behavior; backed enums in Eloquent casts'],
      ['Closures, callables and generators', 'Closure::bind, static closures; yield and memory; lazy collections/cursor()'],
      ['Composer & PSR-4 autoloading', 'how the classmap/PSR-4 resolution works; optimize-autoloader; why it matters in prod'],
      ['PHP-FPM and OPcache in practice', 'process model, pm.max_children sizing; OPcache/preload; share-nothing request model'],
      ['Laravel request lifecycle end-to-end', 'public/index.php → Kernel → middleware → router → controller → response; terminate middleware'],
      ['Service container: binding & resolution', 'bind vs singleton vs scoped; auto-wiring via reflection; contextual binding'],
      ['Service providers & facades under the hood', 'register vs boot; deferred providers; facade __callStatic → container'],
      ['Middleware & routing internals', 'pipeline pattern; route model binding; route caching'],
      ['Eloquent relationships & eager/lazy loading', 'with/load/loadMissing; hasManyThrough; what SQL each produces'],
      ['N+1 detection and fixing', 'preventLazyLoading; Debugbar/Telescope; N+1 vs one expensive query'],
      ['Algorithms: hash maps & two-sum', 'O(n²) vs O(n) using a hash map; complexity explanation; PHP arrays as hash maps'],
      ['Eloquent performance: select columns, scopes, chunking', 'select(), chunkById vs chunk, cursor; memory profile'],
      ['Transactions in Laravel', 'DB::transaction, retries on deadlock, afterCommit; where the boundary should live'],
      ['Queues & jobs: why async changes failure', 'retries, tries/backoff, timeouts, failed_jobs; at-least-once semantics'],
      ['Algorithms: sliding window', 'fixed vs variable window; max sum subarray; longest substring pattern'],
      ['Testing: unit vs feature/integration', 'testable boundaries; mocks vs fakes (Queue::fake, Http::fake); what NOT to mock'],
      ['Performance diagnosis method', 'measure first: latency breakdown, APM, slow query log; hypothesis → evidence → fix'],
      ['Interview drill: lifecycle, container, N+1, transactions', 'answer the 4 roadmap interview questions verbally in 2 minutes each'],
    ],
    practice: [
      ['Practice: build a tiny DI container in PHP', 'bind/singleton/make with reflection auto-wiring', 'php'],
      ['Practice: N+1 reproduction & fix', 'write queries that cause N+1, then fix with eager loading (SQLite)', 'sql'],
      ['Practice: refactor a fat controller into a use-case', 'extract service, inject dependencies, write a unit test', 'php'],
      ['Practice: 1.5 s endpoint investigation note', 'write a structured investigation report with evidence', 'design'],
      ['Practice: two-sum & sliding window in PHP', 'timed solutions with complexity analysis', 'php'],
    ],
  },
  {
    phase: 2, name: 'SQL, MySQL/PostgreSQL & concurrency',
    learn: [
      ['Relational modeling & normalization', '1NF–3NF with examples; when to denormalize; LMS schema example'],
      ['Constraints & foreign keys as invariants', 'unique, check, FK actions; why DB constraints beat app checks'],
      ['B-tree indexes from zero', 'how a B-tree lookup works; why indexes speed reads and slow writes'],
      ['Composite & covering indexes', 'leftmost prefix rule; column order; covering index / index-only scan'],
      ['Selectivity, cardinality & when indexes hurt', 'low-selectivity columns; write amplification; optimizer choosing full scan'],
      ['Reading EXPLAIN plans', 'type/key/rows/Extra in MySQL; EXPLAIN ANALYZE in Postgres; filesort/temporary'],
      ['Joins, sorting & aggregation performance', 'nested loop vs hash join; ORDER BY with index; GROUP BY costs'],
      ['ACID from zero', 'atomicity, consistency, isolation, durability with concrete failure examples'],
      ['Isolation levels & read anomalies', 'dirty, non-repeatable, phantom reads; which level prevents what'],
      ['MVCC: how databases show snapshots', 'InnoDB undo logs / Postgres tuples; what each transaction sees'],
      ['Algorithms: binary search', 'loop invariants; lower/upper bound; off-by-one traps'],
      ['Row locks & SELECT ... FOR UPDATE', 'pessimistic locking; gap/next-key locks in InnoDB'],
      ['Optimistic locking with versions', 'version column; retry loop; when optimistic beats pessimistic'],
      ['Deadlocks: cause, detection, retry', 'lock ordering; reading SHOW ENGINE INNODB STATUS; safe retry'],
      ['Atomic conditional UPDATEs', 'UPDATE ... WHERE seats > 0; affected-rows check; invariants without locks'],
      ['Final-seat race: exact interleaving', 'walk through two concurrent transactions step by step; 3 correct solutions'],
      ['Algorithms: merge intervals', 'sort then sweep; overlap conditions; complexity'],
      ['Offset vs keyset pagination', 'why OFFSET degrades; cursor pagination; Laravel cursorPaginate'],
      ['Zero-downtime schema changes', 'expand/contract; old+new app versions coexisting; online DDL'],
      ['Algorithms: stacks/queues & linked lists', 'valid parentheses; queue via two stacks; reverse a linked list'],
    ],
    practice: [
      ['Practice: final-seat reservation', 'implement with transaction + row lock and with conditional UPDATE (SQLite/PHP)', 'sql'],
      ['Practice: analyze & fix 3 query plans', 'given slow queries + plans, choose indexes and justify', 'sql'],
      ['Practice: deadlock scenario reasoning', 'predict the deadlock and redesign lock ordering', 'design'],
      ['Practice: keyset pagination in PHP/SQL', 'implement cursor pagination and compare with OFFSET', 'sql'],
      ['Practice: backward-compatible migration plan', 'design expand/contract steps for a column rename', 'design'],
    ],
  },
  {
    phase: 3, name: 'Algorithms + PHP problem solving intensive',
    learn: [
      ['Big-O from zero: time & space', 'dominant operations; amortized cost; hidden O(n²) in PHP (in_array in loop)'],
      ['Interview method for coding problems', 'clarify → brute force → optimize → complexity → edge cases'],
      ['Arrays & strings patterns', 'prefix sums; in-place operations; PHP string function costs'],
      ['Hash maps & sets deep dive', 'frequency counting; dedup; PHP array vs SplObjectStorage'],
      ['Two pointers', 'sorted pair sum; remove duplicates; container with most water'],
      ['Longest substring without repeating characters', 'sliding window + map; step-by-step trace'],
      ['Recursion from zero', 'base case, call stack, recursion tree; recursion → iteration'],
      ['Trees: traversal (DFS)', 'pre/in/post order recursive and iterative; height, path sum'],
      ['BFS & level order', 'queue-based BFS; shortest path in unweighted graph'],
      ['Graphs: representation & traversal', 'adjacency list; visited set; connected components; cycle detection'],
      ['Heaps & top-K', 'SplPriorityQueue / SplMinHeap; top-K frequent in O(n log k)'],
      ['Backtracking', 'subsets, permutations; pruning; complexity'],
      ['Dynamic programming intro', 'memoization vs tabulation; climbing stairs; coin change'],
      ['Intervals & sorting-based problems', 'meeting rooms; insert interval; sort comparator in PHP (usort)'],
      ['Algorithm pattern sheet', 'build a one-page map: signal in problem → pattern → complexity'],
    ],
    practice: [
      ['Practice: hash map & two pointers set', '3 problems, each with brute force → optimized', 'php'],
      ['Practice: trees BFS/DFS set', '3 problems with iterative + recursive solutions', 'php'],
      ['Practice: heap & top-K timed', 'top-K frequent + kth largest under time pressure', 'php'],
      ['Practice: one timed medium problem', '25-minute timed medium with full interview narration', 'php'],
    ],
  },
  {
    phase: 4, name: 'Redis, caching & asynchronous processing',
    learn: [
      ['Redis from zero: single-threaded in-memory model', 'event loop; why it is fast; persistence overview'],
      ['Data structures by access pattern', 'strings, hashes, lists, sets, sorted sets, streams — pick by use case'],
      ['TTL, expiration & eviction policies', 'lazy+active expiry; allkeys-lru vs volatile-ttl; maxmemory'],
      ['Memory-aware key design', 'naming, small hashes, big keys; MEMORY USAGE'],
      ['Cache-aside, write-through, write-behind', 'flow of each; consistency trade-offs'],
      ['Invalidation & bounded staleness', 'delete-on-write vs update; race between read and write; TTL as safety net'],
      ['Cache stampede & hot keys', 'locking/single-flight, early refresh, jitter; local cache for hot keys'],
      ['Cache penetration & negative caching', 'caching misses; bloom filter idea'],
      ['Rate limiting algorithms', 'fixed window, sliding window log/counter, token bucket; atomic INCR/Lua'],
      ['Redis persistence, replication & cluster', 'RDB vs AOF; replica lag; hash slots; failover'],
      ['Redis locks and why they do not replace DB correctness', 'SET NX PX; lock expiry problems; fencing tokens'],
      ['Delivery semantics: at-least-once', 'why exactly-once is hard; ack after processing'],
      ['Idempotent consumers', 'idempotency keys, dedup tables, natural idempotency'],
      ['Retries, backoff, jitter & dead letters', 'exponential backoff; jitter; DLQ and poison messages; Laravel failed jobs'],
      ['Algorithms: sliding-window frequency & graph', 'anagram windows; one graph problem'],
      ['Interview drill: Redis failure scenarios', 'Redis down? stale cache solutions? stampede? verbal answers'],
    ],
    practice: [
      ['Practice: cache-aside with hit/miss metrics', 'implement cache-aside in PHP with an array/Redis-like store', 'php'],
      ['Practice: sliding-window rate limiter', 'implement and test a limiter with multiple clients', 'php'],
      ['Practice: idempotent job under duplicate delivery', 'make a job safe to run twice; prove with test', 'php'],
      ['Practice: Redis design note', 'design caching + invalidation + Redis-unavailable behavior for course catalog', 'design'],
    ],
  },
  {
    phase: 5, name: 'OpenSearch/Elasticsearch + Solr/Couchbase',
    learn: [
      ['Inverted index from zero', 'tokens → postings lists; why full-text search is fast'],
      ['Documents, mappings & dynamic mapping risks', 'explicit mappings; field types; mapping explosion'],
      ['Analyzers & tokenizers', 'standard vs custom analyzer; Arabic analyzer; normalization'],
      ['text vs keyword', 'full-text vs exact; multi-fields; sorting/aggregating on keyword'],
      ['Query DSL: bool, must/should/filter', 'query vs filter context; scoring; relevance basics (BM25)'],
      ['Aggregations & facets', 'terms, range, nested aggs; cardinality accuracy'],
      ['Shards, replicas & routing', 'how a search fans out; shard sizing; replicas for HA and reads'],
      ['Refresh, bulk indexing & updates', 'near-real-time; refresh_interval; bulk sizing; updates = reindex doc'],
      ['Deep pagination & search_after', 'from/size limits; search_after + PIT'],
      ['Aliases & zero-downtime reindex', 'read/write aliases; reindex API; cutover steps'],
      ['Search performance diagnosis', 'profile API; slow logs; why correct results can still be slow'],
      ['MySQL → OpenSearch sync & eventual consistency', 'dual write problems; outbox/CDC; reconciliation jobs'],
      ['Solr and Couchbase: when they fit', 'Solr vs OpenSearch trade-offs; Couchbase document/KV modeling'],
      ['When SQL alone is enough', 'LIKE/full-text indexes; cost of running a search cluster'],
    ],
    practice: [
      ['Practice: design catalog search mapping & queries', 'mapping + bool query + filters + aggregation for courses', 'design'],
      ['Practice: zero-downtime reindex runbook', 'write the step-by-step alias migration', 'design'],
      ['Practice: DB-success / search-failure recovery', 'design retry + reconciliation; build a reconciliation script in PHP', 'php'],
      ['Practice: tree/heap + string problem', 'two timed problems', 'php'],
    ],
  },
  {
    phase: 6, name: 'Microservices + distributed systems',
    learn: [
      ['Monolith vs modular monolith vs microservices', 'what problem each solves; cost of distribution'],
      ['Service boundaries & ownership', 'bounded contexts; database-per-service trade-offs'],
      ['Sync vs async communication', 'HTTP/gRPC vs events; temporal coupling'],
      ['Timeouts done right', 'connect vs read timeouts; timeout budgets across calls'],
      ['Retries, backoff, jitter — and why retries are dangerous', 'retry storms; idempotency requirement'],
      ['Circuit breakers & bulkheads', 'states of a breaker; isolating resources; cascading failure'],
      ['Idempotency & deduplication across services', 'idempotency keys in APIs; duplicate events'],
      ['Eventual consistency explained', 'what users see; read-your-writes; compensations'],
      ['Transactional outbox pattern', 'DB transaction + outbox table + relay; Laravel implementation'],
      ['Sagas: orchestration vs choreography', 'checkout saga; compensating actions'],
      ['Why distributed transactions (2PC) are avoided', '2PC mechanics and failure modes'],
      ['Event ordering & poison messages', 'partition keys; out-of-order handling; DLQ'],
      ['Observability across services', 'correlation IDs, tracing, structured logs, RED metrics'],
      ['Algorithms: graph traversal', 'topological sort (dependency ordering); cycle detection'],
    ],
    practice: [
      ['Practice: map boundaries in a Laravel monolith', 'propose modules; justify what stays together', 'design'],
      ['Practice: checkout workflow with downstream failures', 'state diagram for payment/inventory/email failures', 'design'],
      ['Practice: idempotent order API', 'implement idempotency-key handling in PHP with tests', 'php'],
      ['Practice: outbox + queue flow', 'implement outbox table + relay loop (SQLite/PHP)', 'sql'],
    ],
  },
  {
    phase: 7, name: 'System design fundamentals',
    learn: [
      ['System design interview framework', 'requirements → scale → APIs → data → architecture → failure → trade-offs'],
      ['Functional vs non-functional requirements', 'latency, availability, consistency, durability targets'],
      ['Capacity estimation from zero', 'DAU → RPS, peak factor, storage, bandwidth; back-of-envelope numbers'],
      ['API design: idempotency, pagination, versioning, status codes', 'REST resource design; error model'],
      ['Data & source-of-truth decisions', 'SQL vs NoSQL vs search vs cache; ownership of data'],
      ['Load balancing & stateless services', 'L4 vs L7; sticky sessions; session storage'],
      ['Horizontal scaling & caching layers', 'CDN, app cache, DB cache; what to scale first'],
      ['Read replicas & replication lag', 'read-after-write problems and fixes'],
      ['Partitioning & sharding concepts', 'range vs hash; hot partitions; resharding'],
      ['Queues for load leveling', 'smoothing spikes; backpressure; consumer scaling'],
      ['CAP & PACELC in practice', 'what consistency/availability actually mean for a product'],
      ['Reliability, security, observability & cost in designs', 'SLOs; threat surfaces; cost drivers'],
      ['Case study: URL shortener', 'full walkthrough with numbers and bottlenecks'],
      ['Case study: notification service', 'fan-out, retries, preferences, rate limits'],
      ['Case study: catalog search with MySQL + OpenSearch + Redis', 'tie the capstone together; what changes at 10×'],
    ],
    practice: [
      ['Practice: design a URL shortener (timed)', '30-minute design with capacity estimate', 'design'],
      ['Practice: design a high-traffic notification service', 'design + first bottleneck + next scaling step', 'design'],
      ['Practice: capstone architecture + capacity', 'design the LMS catalog/enrollment/order backend', 'design'],
      ['Practice: timed medium algorithm', 'one timed problem + review missed patterns', 'php'],
    ],
  },
  {
    phase: 8, name: 'Docker + Kubernetes + CI/CD',
    learn: [
      ['Containers from zero: images, layers, build context', 'what a container really is; layer caching'],
      ['Multi-stage builds for Laravel', 'composer stage, node stage, slim runtime; image size'],
      ['Docker networking & volumes', 'bridge networks, DNS; bind mounts vs volumes'],
      ['Container security', 'non-root, minimal images, secret handling, scanning'],
      ['Kubernetes from zero: Pods & Deployments', 'desired state; ReplicaSets; rolling updates'],
      ['Services, Ingress, ConfigMaps & Secrets', 'service discovery; ingress controllers; config injection'],
      ['Requests/limits & scheduling', 'QoS classes; OOMKilled; CPU throttling'],
      ['Readiness vs liveness vs startup probes', 'what each controls; common mistakes'],
      ['Graceful shutdown', 'SIGTERM, preStop, terminationGracePeriod; queue workers finishing jobs'],
      ['Rollouts, rollback & HPA', 'maxSurge/maxUnavailable; kubectl rollout undo; autoscaling metrics'],
      ['Scaling Laravel queue workers separately', 'worker deployments; queue-length-based scaling'],
      ['CI pipelines: GitHub Actions / Jenkins', 'build → test → checks → image → deploy; caching'],
      ['Safe DB deployment & environment promotion', 'migrations in pipelines; feature flags; promotion'],
      ['Troubleshooting: 3/3 Pods running but 502', 'systematic investigation path'],
    ],
    practice: [
      ['Practice: Dockerfile for Laravel web + worker', 'write a multi-stage Dockerfile; review for security', 'design'],
      ['Practice: CI pipeline YAML', 'write a GitHub Actions workflow with tests before image build', 'design'],
      ['Practice: K8s manifests + probes', 'deployment, service, probes, worker deployment', 'design'],
      ['Practice: rollback runbook + timed binary search', 'write runbook; solve one binary-search problem', 'php'],
    ],
  },
  {
    phase: 9, name: 'Architecture + REST APIs + security + testing',
    learn: [
      ['SOLID with backend examples', 'each principle with a Laravel before/after'],
      ['Coupling, cohesion & dependency inversion', 'ports and adapters; depending on abstractions'],
      ['Clean/hexagonal architecture pragmatically', 'when it helps, when it over-engineers'],
      ['Modular monolith boundaries', 'module APIs; enforcing boundaries; internal events'],
      ['REST semantics deep dive', 'methods, safe/idempotent, status codes, HATEOAS reality'],
      ['OpenAPI/Swagger contracts', 'contract-first; schema reuse; generating docs/tests'],
      ['AuthN vs AuthZ, RBAC & object-level authorization', 'policies/gates; IDOR prevention'],
      ['OWASP API risks part 1', 'injection, broken auth, broken object authorization, mass assignment'],
      ['OWASP API risks part 2', 'SSRF, resource exhaustion, secret exposure, security misconfiguration'],
      ['Testing pyramid & test doubles', 'unit/integration/feature/contract/E2E; stubs, mocks, fakes, spies'],
      ['Test strategy for an order/payment workflow', 'what to test at which level and why'],
      ['Avoiding over-engineering', 'value vs cost of each abstraction; YAGNI with judgment'],
    ],
    practice: [
      ['Practice: refactor a coupled module', 'apply DIP while preserving behavior; tests prove it', 'php'],
      ['Practice: resource-level authorization', 'implement a policy check preventing cross-user access', 'php'],
      ['Practice: OpenAPI for a capstone module', 'write the spec for enrollment endpoints', 'design'],
      ['Practice: security review + re-solve a failed problem', 'threat checklist on a previous exercise; redo a missed algorithm', 'design'],
    ],
  },
  {
    phase: 10, name: 'Backend Team Lead: engineering judgment & leadership',
    learn: [
      ['Decision framework', 'objective → constraints → options → evidence → trade-offs → decision → success criteria'],
      ['Architecture governance without bottlenecks', 'ADRs, guardrails, delegation of decisions'],
      ['Code review culture & ownership', 'review goals; turnaround; ownership models'],
      ['Delegation, coaching & feedback', 'situational leadership; SBI feedback model'],
      ['Technical debt prioritization', 'cost of delay; debt register; negotiating with product'],
      ['Incident leadership & blameless postmortems', 'incident roles; timeline; action items that stick'],
      ['Working with product, QA, frontend & security', 'shared definitions of done; escalation paths'],
      ['Handling disagreement', 'disagree and commit; separating people from positions'],
      ['Team effectiveness & delivery flow', 'DORA metrics; WIP limits; flow efficiency'],
      ['Agile/Scrum done well', 'planning, review, retro that actually change things'],
      ['Story framework: Context → Problem → Options → Decision → Execution → Result → Lesson', 'turn real experiences into structured stories'],
      ['Scaling a 14-person backend team', 'sub-teams, tech leads, standards without micromanaging'],
    ],
    practice: [
      ['Practice: story 1 & 2 — architecture disagreement, incident', 'write and rehearse two stories with real numbers only', 'verbal'],
      ['Practice: story 3 & 4 — delivery pressure, coaching', 'write and rehearse', 'verbal'],
      ['Practice: story 5 + an ADR', 'technical debt story + one architecture decision record', 'verbal'],
    ],
  },
  {
    phase: 11, name: 'Full Senior Backend interview simulation',
    learn: [
      ['Mock: backend fundamentals + SQL', 'rapid-fire questions; 2-minute answers then deep follow-ups'],
      ['Mock: coding (timed)', 'one easy + one medium with narration'],
      ['Mock: system design (part 1)', 'requirements, scale, API, data model'],
      ['Mock: system design (part 2)', 'architecture, failure modes, trade-offs, 10× question'],
      ['Mock: production incident — DB + Redis + queue + OpenSearch', 'troubleshooting walkthrough'],
      ['Mock: Team Lead / behavioral', 'two stories under follow-up pressure'],
      ['Gap report', 'rank gaps Critical/High/Medium/Low from the error log'],
      ['Targeted repair: top gap', 'focused re-learning of the weakest topic'],
    ],
    practice: [
      ['Practice: re-solve an earlier failure', 'redo a previously failed algorithm without notes', 'php'],
      ['Practice: targeted repair exercise', 'exercise on the highest-ranked gap', 'design'],
    ],
  },
  {
    phase: 12, name: 'Final assessment + interview readiness',
    learn: [
      ['Final: PHP/Laravel + SQL deep assessment', 'mixed questions at senior depth'],
      ['Final: Redis + OpenSearch + distributed systems', 'failure-focused questions'],
      ['Final: capstone architecture review (part 1)', 'API, DB, Redis, OpenSearch, queue'],
      ['Final: capstone architecture review (part 2)', 'deployment, observability, failure'],
      ['CV defensibility', 'honest depth level and real example per technology'],
      ['Engineering principles one-pager', 'write your principles'],
      ['90-second self-introduction', 'draft, refine, rehearse'],
      ['Maintenance plan', '30-day maintenance plan; 20 hard questions for future review'],
    ],
    practice: [
      ['Practice: final timed medium problem', 'one timed medium + one previously weak pattern', 'php'],
      ['Practice: Team Lead mock + "decision you would change today"', 'behavioral mock', 'verbal'],
    ],
  },
];

const sessions = [];
let n = 0;
let practiceCount = 0;
const pad = (x) => String(x).padStart(3, '0');

for (const p of phases) {
  const learn = p.learn.slice();
  const practice = p.practice.slice();
  let sinceLastPractice = 0;
  while (learn.length || practice.length) {
    if ((sinceLastPractice === 4 || !learn.length) && practice.length) {
      const [title, obj, kind] = practice.shift();
      practiceCount++;
      sessions.push({
        id: `S${pad(++n)}`, phase: p.phase, phaseName: p.name, title, objectives: o(obj),
        type: 'practice', practiceKind: kind, spacedReview: practiceCount % 2 === 0,
      });
      sinceLastPractice = 0;
    } else if (learn.length) {
      const [title, obj] = learn.shift();
      const type = p.phase === 11 ? 'mock' : 'learn';
      sessions.push({ id: `S${pad(++n)}`, phase: p.phase, phaseName: p.name, title, objectives: o(obj), type });
      sinceLastPractice++;
    }
  }
}

const out = {
  id: 'bundled-backend',
  title: 'Senior Backend / Backend Team Lead roadmap',
  source: 'Backend roadmap (expanded into 30-minute sessions)',
  context: 'Backend engineering track (PHP/Laravel, SQL, Redis, OpenSearch, queues, distributed systems, Docker/Kubernetes, team leadership). Prefer examples from a Laravel LMS: courses, enrollments, orders, payments, catalog search, queue jobs. Use PHP/Laravel for code unless the topic needs SQL, YAML, Dockerfile, etc.',
  generatedAt: new Date().toISOString(),
  phases: phases.map((p) => ({ phase: p.phase, name: p.name })),
  sessions,
};
fs.writeFileSync(path.join(__dirname, 'curriculum.json'), JSON.stringify(out, null, 2));
console.log(`Wrote ${sessions.length} sessions (${sessions.filter((s) => s.type === 'practice').length} practice).`);
