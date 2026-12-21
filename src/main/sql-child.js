// Child process: runs practice SQL on an in-memory SQLite (sql.js / WASM). Input: JSON {setup, user} on stdin.
const path = require('path');
const initSqlJs = require('sql.js');

let input = '';
process.stdin.on('data', (d) => { input += d; });
process.stdin.on('end', async () => {
  const { setup, user } = JSON.parse(input);
  const SQL = await initSqlJs({ locateFile: (f) => path.join(path.dirname(require.resolve('sql.js')), f) });
  const db = new SQL.Database();
  const out = [];
  try { if (setup) db.exec(setup); } catch (e) { out.push(`[setup error] ${e.message}\n`); }
  const stmts = String(user || '').split(/;\s*(?:\r?\n|$)/).map((s) => s.trim()).filter(Boolean);
  stmts.forEach((sql, i) => {
    out.push(`── Statement ${i + 1} ──`);
    try {
      const res = db.exec(sql);
      if (!res.length) { out.push(`(ok, ${db.getRowsModified()} row(s) affected / 0 rows returned)\n`); return; }
      for (const { columns, values } of res) {
        const w = columns.map((c, ci) => Math.max(String(c).length, ...values.slice(0, 50).map((r) => String(r[ci] ?? 'NULL').length)));
        const line = `+${w.map((x) => '-'.repeat(x + 2)).join('+')}+`;
        out.push(line, `|${columns.map((c, ci) => ` ${String(c).padEnd(w[ci])} `).join('|')}|`, line);
        for (const r of values.slice(0, 50)) out.push(`|${r.map((v, ci) => ` ${String(v ?? 'NULL').padEnd(w[ci])} `).join('|')}|`);
        out.push(line, `${values.length} row(s)\n`);
      }
    } catch (e) { out.push(`[error] ${e.message}\n`); }
  });
  process.stdout.write(out.join('\n'));
});
