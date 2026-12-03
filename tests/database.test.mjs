import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import ts from 'typescript';

function moduleUrl(source) {
  return `data:text/javascript;base64,${Buffer.from(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText).toString('base64')}`;
}
const neonStub = moduleUrl('export function neon(url) { return { query(query, values, options) { return globalThis.__scopepayNeonQuery(query, values, options); } }; }');
const source = await readFile(new URL('../lib/scopepay-database.ts', import.meta.url), 'utf8');
const database = await import(moduleUrl(source.replaceAll('"@neondatabase/serverless"', JSON.stringify(neonStub)).replaceAll("'@neondatabase/serverless'", JSON.stringify(neonStub))));

test('bound visitor data stays in parameters, never SQL text', async () => {
  let observed;
  const db = database.createDatabase(async (query, values) => { observed = { query, values }; return { rows: [{ id: 'safe' }], rowCount: 1 }; });
  const untrusted = "'; DROP TABLE scopepay_projects; --";
  const row = await db.prepare('SELECT id FROM scopepay_projects WHERE owner_hash = ? AND id = ?').bind(untrusted, 'project').first();
  assert.equal(row.id, 'safe');
  assert.equal(observed.query, 'SELECT id FROM scopepay_projects WHERE owner_hash = $1 AND id = $2');
  assert.deepEqual(observed.values, [untrusted, 'project']);
  assert.ok(!observed.query.includes(untrusted));
});

test('SQL literals, identifiers, comments and dollar strings retain question marks', () => {
  const query = "SELECT '?' AS \"?\", $$?$$, $body$?$body$, 'it''s ?' FROM projects /* ? /* ? */ ? */ WHERE id = ? -- ?\n AND owner_hash = ?";
  assert.equal(database.postgresParameters(query, 2), query.replace('id = ?', 'id = $1').replace('owner_hash = ?', 'owner_hash = $2'));
  assert.throws(() => database.postgresParameters('SELECT * FROM projects WHERE id = ?', 0), /parameter count/);
  assert.throws(() => database.postgresParameters('SELECT $1, ?', 2), /mix SQL parameter/);
});

test('concurrent bindings of a prepared statement do not share mutable visitor data', async () => {
  const seen = [];
  const db = database.createDatabase(async (query, values) => { await Promise.resolve(); seen.push(values[0]); return { rows: [{ owner: values[0] }], rowCount: 1 }; });
  const prepared = db.prepare('SELECT owner_hash FROM scopepay_projects WHERE owner_hash = ?');
  const first = prepared.bind('owner-one');
  const second = prepared.bind('owner-two');
  const results = await Promise.all([first.first(), second.first()]);
  assert.deepEqual(results.map((row) => row.owner), ['owner-one', 'owner-two']);
  assert.deepEqual(seen, ['owner-one', 'owner-two']);
});

test('first/all preserve empty reads and row objects', async () => {
  const empty = database.createDatabase(async () => ({ rows: [], rowCount: 0 }));
  assert.equal(await empty.prepare('SELECT 1 WHERE false').first(), null);
  assert.deepEqual(await empty.prepare('SELECT 1 WHERE false').all(), { results: [] });
  const populated = database.createDatabase(async () => ({ rows: [{ id: 'one' }, { id: 'two' }], rowCount: 2 }));
  assert.deepEqual(await populated.prepare('SELECT id FROM scopepay_projects').all(), { results: [{ id: 'one' }, { id: 'two' }] });
});

test('affected-row counts retain optimistic-lock and duplicate protection semantics', async () => {
  let version = 1;
  const ids = new Set();
  const db = database.createDatabase(async (query, values) => {
    await Promise.resolve();
    if (query.startsWith('UPDATE')) {
      if (version !== values[0]) return { rows: [], rowCount: 0 };
      version++; return { rows: [], rowCount: 1 };
    }
    if (ids.has(values[0])) return { rows: [], rowCount: 0 };
    ids.add(values[0]); return { rows: [], rowCount: 1 };
  });
  const updates = await Promise.all([db.prepare('UPDATE projects SET version = version + 1 WHERE version = ?').bind(1).run(), db.prepare('UPDATE projects SET version = version + 1 WHERE version = ?').bind(1).run()]);
  assert.equal(updates.reduce((sum, result) => sum + result.meta.changes, 0), 1);
  const inserts = await Promise.all([db.prepare('INSERT INTO events (id) VALUES (?) ON CONFLICT (id) DO NOTHING').bind('same-event').run(), db.prepare('INSERT INTO events (id) VALUES (?) ON CONFLICT (id) DO NOTHING').bind('same-event').run()]);
  assert.equal(inserts.reduce((sum, result) => sum + result.meta.changes, 0), 1);
});

test('Neon execution requests full result metadata and a bounded HTTP request', async () => {
  process.env.DATABASE_URL = 'postgresql://fixture:fixture@fixture.invalid/fixture';
  let observed;
  globalThis.__scopepayNeonQuery = async (query, values, options) => { observed = { query, values, options }; return { rows: [], rowCount: 1 }; };
  const result = await database.getDatabase().prepare('UPDATE projects SET payload = ? WHERE id = ?').bind('{}', 'project').run();
  assert.equal(result.meta.changes, 1);
  assert.equal(observed.options.fullResults, true);
  assert.ok(observed.options.fetchOptions.signal instanceof AbortSignal);
});

test('PostgreSQL bootstrap includes all app and owner-auth tables without sample data', async () => {
  const sql = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');
  for (const table of ['scopepay_projects', 'scopepay_checkout_sessions', 'scopepay_stripe_events', 'scopepay_settings', 'scopepay_usage_budgets', 'scopepay_auth_limits']) assert.ok(sql.includes(`CREATE TABLE IF NOT EXISTS ${table}`));
  assert.doesNotMatch(sql, /\b(?:INSERT|DELETE|DROP|TRUNCATE)\s/i);
});
