const test = require('node:test');
const assert = require('node:assert');
const R = require('../src/main/runner');

test('SQL runs on bundled SQLite', async () => {
  const out = await R.runSql('CREATE TABLE t(a INT, b TEXT); INSERT INTO t VALUES (1,"x"),(2,NULL);', 'SELECT * FROM t;\nSELECT count(*) AS n FROM t');
  assert.match(out, /Statement 1/);
  assert.match(out, /\| 2 \| NULL \|/);
  assert.match(out, /\| n \|/);
});

test('SQL errors are reported per statement', async () => {
  const out = await R.runSql('', 'SELECT * FROM missing');
  assert.match(out, /\[error\] no such table/);
});

test('JS runs with harness', async () => {
  const out = await R.runJs('function add(a,b){return a+b}', 'console.log(add(2,3)===5?"PASS: add":"FAIL")');
  assert.equal(out, 'PASS: add');
});

test('JS infinite loop times out', async () => {
  const out = await R.runJs('while(true){}', '');
  assert.match(out, /timeout/);
});
