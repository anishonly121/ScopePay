import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import ts from 'typescript';

function moduleUrl(source, imports = {}) {
  let compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  for (const [specifier, replacement] of Object.entries(imports)) {
    compiled = compiled.replaceAll(JSON.stringify(specifier), JSON.stringify(replacement)).replaceAll(`'${specifier}'`, JSON.stringify(replacement));
  }
  return `data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`;
}
const coreUrl = moduleUrl(await readFile(new URL('../lib/scopepay-core.ts', import.meta.url), 'utf8'));
const databaseUrl = moduleUrl('export function getDatabase() { return globalThis.__scopepayApiDatabase; }');
const runtimeSource = await readFile(new URL('../lib/scopepay-server.ts', import.meta.url), 'utf8');

class MemoryDb {
  rows = new Map(); sessions = new Map(); events = new Set(); settings = new Map();
  prepare(sql) {
    const database = this;
    let values = [];
    return {
      bind(...args) { values = args; return this; },
      async first() {
        if (sql.startsWith('SELECT value')) return database.settings.has(values[0]) ? { value: database.settings.get(values[0]) } : null;
        if (sql.startsWith('SELECT count')) return { total: [...database.rows.values()].filter((row) => row.owner_hash === values[0]).length };
        if (sql.startsWith('SELECT id FROM scopepay_checkout')) {
          const matches = [...database.sessions.values()].filter((row) => row.project_id === values[0] && row.target === values[1]);
          return matches.length ? { id: matches.at(-1).id } : null;
        }
        if (sql.startsWith('SELECT project_id')) return database.sessions.get(values[0]) || null;
        if (sql.startsWith('SELECT id FROM scopepay_stripe_events')) return database.events.has(values[0]) ? { id: values[0] } : null;
        if (sql.includes('FROM scopepay_projects WHERE id = ?')) return database.rows.get(values[0]) || null;
        throw new Error(`Unhandled test query: ${sql}`);
      },
      async all() {
        return { results: [...database.rows.values()].filter((row) => row.owner_hash === values[0]).map((row) => ({ payload: row.payload })) };
      },
      async run() {
        if (sql.startsWith('INSERT INTO scopepay_projects')) {
          const [id, owner_hash, buyer_hash, payload, version] = values;
          database.rows.set(id, { id, owner_hash, buyer_hash, payload, version });
        } else if (sql.startsWith('UPDATE scopepay_projects')) {
          const [payload, version, updated_at, id, expected] = values;
          const row = database.rows.get(id);
          if (!row || row.version !== expected) return { meta: { changes: 0 } };
          database.rows.set(id, { ...row, payload, version, updated_at });
        } else if (sql.startsWith('INSERT INTO scopepay_checkout')) {
          const [id, project_id, target, amount] = values;
          database.sessions.set(id, { id, project_id, target, amount });
        } else if (sql.startsWith('INSERT INTO scopepay_stripe_events')) database.events.add(values[0]);
        else throw new Error(`Unhandled test update: ${sql}`);
        return { meta: { changes: 1 } };
      },
    };
  }
}

const memory = new MemoryDb();
globalThis.__scopepayApiDatabase = memory;
Object.assign(process.env, { DATABASE_URL: 'postgresql://fixture:fixture@fixture.invalid/fixture', STRIPE_SECRET_KEY: '', STRIPE_WEBHOOK_SECRET: '', STRIPE_CONNECTED_ACCOUNT_ID: '', OPENAI_API_KEY: '' });
const runtimeUrl = moduleUrl(runtimeSource, { './scopepay-core': coreUrl, './scopepay-database': databaseUrl });
await import(runtimeUrl);
const core = await import(coreUrl);
const loadRoute = async (path) => import(moduleUrl(await readFile(new URL(path, import.meta.url), 'utf8'), { '@/lib/scopepay-core': coreUrl, '@/lib/scopepay-server': runtimeUrl }));
const projects = await loadRoute('../app/api/projects/route.ts');
const detail = await loadRoute('../app/api/projects/[id]/route.ts');
const checkout = await loadRoute('../app/api/projects/[id]/checkout/route.ts');
const webhook = await loadRoute('../app/api/stripe/webhook/route.ts');
const context = (id) => ({ params: Promise.resolve({ id }) });

test('visitor session persists projects; buyer link can approve but cannot alter seller quote', async () => {
  const created = await projects.POST(new Request('https://scopepay.test/api/projects', { method: 'POST', headers: { Origin: 'https://scopepay.test' }, body: '{}' }));
  assert.equal(created.status, 201);
  const { project } = await created.json();
  const cookie = created.headers.get('set-cookie').split(';')[0];
  const buyerUrl = `https://scopepay.test/api/projects/${project.id}?buyer=${project.buyerToken}`;
  const view = await detail.GET(new Request(buyerUrl), context(project.id));
  const buyerView = await view.json();
  assert.equal(buyerView.role, 'buyer');
  assert.equal(buyerView.project.buyerToken, undefined);
  const approved = await detail.PATCH(new Request(buyerUrl, { method: 'PATCH', body: JSON.stringify({ action: 'approve_scope' }) }), context(project.id));
  assert.equal(approved.status, 200);
  const forbidden = await detail.PATCH(new Request(buyerUrl, { method: 'PATCH', body: JSON.stringify({ action: 'propose_change', amount: 1 }) }), context(project.id));
  assert.equal(forbidden.status, 403);
  const unrelated = await detail.GET(new Request(`https://scopepay.test/api/projects/${project.id}`), context(project.id));
  assert.equal(unrelated.status, 404);
  const listing = await projects.GET(new Request('https://scopepay.test/api/projects', { headers: { Cookie: cookie } }));
  assert.equal((await listing.json()).projects.length, 1);
});

test('Checkout created by seller redirects separate buyer to canonical authorized link', async () => {
  const project = core.makeProject({ paymentMode: 'stripe' }, 'b'.repeat(64));
  core.applyAction(project, { action: 'approve_scope' }, 'buyer', true);
  const ownerToken = 'a'.repeat(64);
  memory.rows.set(project.id, { id: project.id, owner_hash: await core.hashToken(ownerToken), buyer_hash: await core.hashToken(project.buyerToken), payload: JSON.stringify(project), version: 1 });
  Object.assign(process.env, { STRIPE_SECRET_KEY: 'sk_test_fixture', STRIPE_WEBHOOK_SECRET: 'whsec_fixture', STRIPE_CONNECTED_ACCOUNT_ID: 'acct_fixture' });
  const originalFetch = globalThis.fetch;
  let createdFields;
  globalThis.fetch = async (input, options) => {
    const url = String(input);
    if (url.includes('/v2/core/accounts/')) return Response.json({ configuration: { recipient: { capabilities: { stripe_balance: { stripe_transfers: { status: 'active' } } } } } });
    if (url.endsWith('/v1/checkout/sessions')) {
      createdFields = new URLSearchParams(options.body);
      return Response.json({ id: 'cs_test_fixture', url: 'https://checkout.stripe.com/c/test_fixture', livemode: false });
    }
    if (url.endsWith('/v1/checkout/sessions/cs_test_fixture')) return Response.json({ id: 'cs_test_fixture', url: 'https://checkout.stripe.com/c/test_fixture', status: 'open', payment_status: 'unpaid' });
    throw new Error('Unexpected external request');
  };
  try {
    const sellerUrl = `https://scopepay.test/api/projects/${project.id}/checkout?buyer=untrusted_value`;
    const first = await checkout.POST(new Request(sellerUrl, { method: 'POST', headers: { Cookie: `scopepay_session=${ownerToken}` }, body: '{"target":"base","amount":1}' }), context(project.id));
    assert.equal(first.status, 200);
    const success = new URL(createdFields.get('success_url'));
    assert.equal(success.searchParams.get('buyer'), project.buyerToken);
    assert.equal(createdFields.get('line_items[0][price_data][unit_amount]'), '20000');
    assert.equal(createdFields.get('payment_intent_data[application_fee_amount]'), '1000');
    const buyerUrl = `https://scopepay.test/api/projects/${project.id}/checkout?buyer=${project.buyerToken}`;
    const reused = await checkout.POST(new Request(buyerUrl, { method: 'POST', body: '{"target":"base"}' }), context(project.id));
    assert.equal(reused.status, 200);
    assert.equal((await reused.json()).url, 'https://checkout.stripe.com/c/test_fixture');
    assert.equal(memory.sessions.size, 1);
  } finally { globalThis.fetch = originalFetch; }
});

test('signed Stripe webhook records one payment; duplicates and forged requests cannot add money', async () => {
  const stored = [...memory.sessions.values()][0];
  const event = { id: 'evt_fixture', livemode: false, type: 'checkout.session.completed', data: { object: { id: stored.id, livemode: false, mode: 'payment', payment_status: 'paid', currency: 'sgd', amount_total: stored.amount, metadata: { scopepay_project: stored.project_id, scopepay_target: stored.target } } } };
  const raw = JSON.stringify(event);
  const timestamp = Math.floor(Date.now() / 1000);
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('whsec_fixture'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const bytes = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${timestamp}.${raw}`));
  const signature = Array.from(new Uint8Array(bytes)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
  const request = () => new Request('https://scopepay.test/api/stripe/webhook', { method: 'POST', headers: { 'stripe-signature': `t=${timestamp},v1=${signature}` }, body: raw });
  assert.equal((await webhook.POST(request())).status, 200);
  const duplicate = await webhook.POST(request());
  assert.equal((await duplicate.json()).duplicate, true);
  const project = JSON.parse(memory.rows.get(stored.project_id).payload);
  assert.equal(project.basePayment.amount, 20000);
  assert.equal(project.timeline.filter((entry) => entry.type === 'payment').length, 1);
  const forged = await webhook.POST(new Request('https://scopepay.test/api/stripe/webhook', { method: 'POST', headers: { 'stripe-signature': `t=${timestamp},v1=${'0'.repeat(64)}` }, body: raw }));
  assert.equal(forged.status, 400);
});

test('guided preview remains usable after Stripe setup, without mixing payment modes', async () => {
  const project = [...memory.rows.values()].map((row) => JSON.parse(row.payload)).find((item) => item.paymentMode === 'preview');
  const url = `https://scopepay.test/api/projects/${project.id}?buyer=${project.buyerToken}`;
  const preview = await detail.PATCH(new Request(url, { method: 'PATCH', body: '{"action":"pay_preview","target":"base"}' }), context(project.id));
  assert.equal(preview.status, 200);
  assert.equal((await preview.json()).project.basePayment.mode, 'preview');
  const forbiddenCheckout = await checkout.POST(new Request(`${url.replace('?', '/checkout?')}`, { method: 'POST', body: '{"target":"base"}' }), context(project.id));
  assert.equal(forbiddenCheckout.status, 409);
  const stripeProject = [...memory.rows.values()].map((row) => JSON.parse(row.payload)).find((item) => item.paymentMode === 'stripe');
  const stripeUrl = `https://scopepay.test/api/projects/${stripeProject.id}?buyer=${stripeProject.buyerToken}`;
  const forbiddenPreview = await detail.PATCH(new Request(stripeUrl, { method: 'PATCH', body: '{"action":"pay_preview","target":"base"}' }), context(stripeProject.id));
  assert.equal(forbiddenPreview.status, 409);
});

test('stale client quote IDs cannot approve or open Checkout for a newer quote', async () => {
  const project = core.makeProject({ paymentMode: 'stripe' }, 'c'.repeat(64));
  core.applyAction(project, { action: 'approve_scope' }, 'buyer', false);
  core.applyPayment(project, 'base', project.baseAmount, 'stripe', 'cs_test_stale_base');
  core.applyAction(project, { action: 'propose_change', title: 'First quote', amount: 5000 }, 'seller', false);
  const staleId = project.changes[0].id;
  core.applyAction(project, { action: 'approve_change', changeId: staleId }, 'buyer', false);
  core.applyPayment(project, staleId, 5000, 'stripe', 'cs_test_stale_first');
  core.applyAction(project, { action: 'propose_change', title: 'Second quote', amount: 9000 }, 'seller', false);
  const current = project.changes[1];
  memory.rows.set(project.id, { id: project.id, owner_hash: await core.hashToken('d'.repeat(64)), buyer_hash: await core.hashToken(project.buyerToken), payload: JSON.stringify(project), version: 1 });
  const buyerUrl = `https://scopepay.test/api/projects/${project.id}?buyer=${project.buyerToken}`;
  const rejectedApproval = await detail.PATCH(new Request(buyerUrl, { method: 'PATCH', body: JSON.stringify({ action: 'approve_change', changeId: staleId }) }), context(project.id));
  assert.equal(rejectedApproval.status, 409);
  assert.equal(JSON.parse(memory.rows.get(project.id).payload).changes[1].status, 'proposed');
  const approved = await detail.PATCH(new Request(buyerUrl, { method: 'PATCH', body: JSON.stringify({ action: 'approve_change', changeId: current.id }) }), context(project.id));
  assert.equal(approved.status, 200);
  const originalFetch = globalThis.fetch;
  let externalCalls = 0;
  globalThis.fetch = async () => { externalCalls++; throw new Error('Stale requests must not reach Stripe.'); };
  try {
    for (const changeId of [undefined, staleId]) {
      const result = await checkout.POST(new Request(`https://scopepay.test/api/projects/${project.id}/checkout?buyer=${project.buyerToken}`, { method: 'POST', body: JSON.stringify({ target: 'change', changeId }) }), context(project.id));
      assert.equal(result.status, 409);
    }
    assert.equal(externalCalls, 0);
    assert.equal(JSON.parse(memory.rows.get(project.id).payload).changes[1].payment, null);
  } finally { globalThis.fetch = originalFetch; }
});

test('Checkout return confirms only server-verified paid sessions, then reconciles once', async () => {
  const project = core.makeProject({ paymentMode: 'stripe' }, 'e'.repeat(64));
  core.applyAction(project, { action: 'approve_scope' }, 'buyer', false);
  memory.rows.set(project.id, { id: project.id, owner_hash: await core.hashToken('f'.repeat(64)), buyer_hash: await core.hashToken(project.buyerToken), payload: JSON.stringify(project), version: 1 });
  const sessionId = 'cs_test_async_fixture';
  memory.sessions.set(sessionId, { id: sessionId, project_id: project.id, target: 'base', amount: 20000 });
  const url = `https://scopepay.test/api/projects/${project.id}?buyer=${project.buyerToken}&checkout_session_id=${sessionId}`;
  const originalFetch = globalThis.fetch;
  let paid = false;
  globalThis.fetch = async () => Response.json({ id: sessionId, livemode: false, mode: 'payment', payment_status: paid ? 'paid' : 'unpaid', currency: 'sgd', amount_total: 20000, metadata: { scopepay_project: project.id, scopepay_target: 'base' } });
  try {
    const pending = await detail.GET(new Request(url), context(project.id));
    assert.equal(pending.status, 200);
    assert.equal((await pending.json()).project.basePayment, null);
    paid = true;
    const confirmed = await detail.GET(new Request(url), context(project.id));
    assert.equal(confirmed.status, 200);
    assert.equal((await confirmed.json()).project.basePayment.sessionId, sessionId);
    const repeated = await detail.GET(new Request(url), context(project.id));
    assert.equal(repeated.status, 200);
    assert.equal((await repeated.json()).project.timeline.filter((entry) => entry.type === 'payment').length, 1);
  } finally { globalThis.fetch = originalFetch; }
});

test('renovation API keeps explicit provider schedule terms intact across client approval and payment', async () => {
  const invalid = await projects.POST(new Request('https://scopepay.test/api/projects', { method: 'POST', body: JSON.stringify({ scenario: 'unsupported' }) }));
  assert.equal(invalid.status, 400);
  const created = await projects.POST(new Request('https://scopepay.test/api/projects', { method: 'POST', body: JSON.stringify({ scenario: 'renovation' }) }));
  assert.equal(created.status, 201);
  const { project } = await created.json();
  assert.equal(project.scenario, 'renovation');
  assert.equal(project.baseAmount, 100000);
  assert.equal(project.freelancerName, 'Northline Interiors');
  const ownerCookie = created.headers.get('set-cookie').split(';')[0];
  const ownerUrl = `https://scopepay.test/api/projects/${project.id}`;
  const buyerUrl = `${ownerUrl}?buyer=${project.buyerToken}`;
  assert.equal((await detail.PATCH(new Request(buyerUrl, { method: 'PATCH', body: JSON.stringify({ action: 'approve_scope' }) }), context(project.id))).status, 200);
  assert.equal((await detail.PATCH(new Request(buyerUrl, { method: 'PATCH', body: JSON.stringify({ action: 'pay_preview', target: 'base' }) }), context(project.id))).status, 200);
  const invalidNote = await detail.PATCH(new Request(ownerUrl, { method: 'PATCH', headers: { Cookie: ownerCookie }, body: JSON.stringify({ action: 'propose_change', scheduleImpact: 'x'.repeat(301) }) }), context(project.id));
  assert.equal(invalidNote.status, 400);
  const quote = await detail.PATCH(new Request(ownerUrl, { method: 'PATCH', headers: { Cookie: ownerCookie }, body: JSON.stringify({ action: 'propose_change', title: 'Under-cabinet LED lighting', amount: 30000, scheduleImpact: 'Adds one agreed working day' }) }), context(project.id));
  assert.equal(quote.status, 200);
  const changeId = (await quote.json()).project.changes[0].id;
  const approved = await detail.PATCH(new Request(buyerUrl, { method: 'PATCH', body: JSON.stringify({ action: 'approve_change', changeId, scheduleImpact: 'Attempted client replacement' }) }), context(project.id));
  assert.equal(approved.status, 200);
  const paid = await detail.PATCH(new Request(buyerUrl, { method: 'PATCH', body: JSON.stringify({ action: 'pay_preview', target: 'change', changeId }) }), context(project.id));
  assert.equal(paid.status, 200);
  const read = await detail.GET(new Request(buyerUrl), context(project.id));
  const record = (await read.json()).project;
  assert.equal(record.changes[0].scheduleImpact, 'Adds one agreed working day');
  assert.equal(record.changes[0].status, 'paid');
  assert.equal(record.changes[0].payment.fee, 1500);
  assert.equal(record.changes[0].payment.sellerAmount, 28500);
});
