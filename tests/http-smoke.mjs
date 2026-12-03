import assert from 'node:assert/strict';

// Real HTTP integration checks against a running Next.js + Postgres deployment.
// This script creates only a synthetic preview project. It never prints tokens,
// cookies, client links or credentials, and never calls an external payment API.
const base = process.env.SCOPEPAY_TEST_ORIGIN || 'http://127.0.0.1:3000';
const origin = new URL(base).origin;
const scenario = process.env.SCOPEPAY_TEST_SCENARIO || 'design';
assert.ok(['design', 'renovation'].includes(scenario), 'Choose a supported smoke-test scenario.');
const renovation = scenario === 'renovation';
const baseAmount = renovation ? 100000 : 20000;
const changeAmount = renovation ? 30000 : 5000;
const requestText = renovation
  ? 'Could you add under-cabinet LED lighting for the kitchen?'
  : 'Could we add three extra revisions and an Instagram asset kit?';
const changeTitle = renovation ? 'Under-cabinet LED lighting' : 'Additional revisions and social assets';
const scheduleImpact = renovation
  ? 'Adds 1 working day after approval; revised date to be agreed.' : '';

async function call(path, { method = 'GET', cookie, body } = {}) {
  const headers = { Origin: origin };
  if (cookie) headers.Cookie = cookie;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const result = await fetch(new URL(path, base), {
    method, headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(30000),
  });
  let data;
  try { data = await result.json(); }
  catch { throw new Error(`Expected JSON from ${method} project endpoint; received HTTP ${result.status}.`); }
  return { result, data };
}

function expectStatus(actual, expected, label) {
  assert.equal(actual.result.status, expected, `${label}: expected HTTP ${expected}, got ${actual.result.status}`);
}

function check(label, assertion) {
  assertion();
  console.log(`PASS ${label}`);
}

const created = await call('/api/projects', {
  method: 'POST', body: {
    title: `Runtime smoke: ${renovation ? 'kitchen installation stage' : 'independent design package'}`,
    clientName: 'Synthetic Client', freelancerName: 'Synthetic Provider', scenario,
    description: 'A synthetic project used only for automated runtime verification.',
    deliverables: renovation
      ? ['Install measured wall and base cabinets', 'Apply the agreed laminate finish', 'Final cabinet alignment checks and handover']
      : ['Two initial logo concepts', 'One revision of the selected concept', 'Final logo in SVG and PNG'],
    includedRevisions: renovation ? 0 : 1, baseAmount, paymentMode: 'preview',
  },
});
expectStatus(created, 201, 'Create synthetic project');
const ownerCookie = created.result.headers.get('set-cookie')?.split(';')[0];
assert.ok(ownerCookie, 'Project creation must establish an owner session.');
const { project } = created.data;
assert.equal(project.paymentMode, 'preview');
assert.equal(project.scenario, scenario);
assert.ok(project.buyerToken, 'Owner must receive a buyer sharing capability.');
const projectPath = `/api/projects/${encodeURIComponent(project.id)}`;
const buyerPath = `${projectPath}?buyer=${encodeURIComponent(project.buyerToken)}`;
console.log('PASS created isolated synthetic owner project');

const ownerView = await call(projectPath, { cookie: ownerCookie });
expectStatus(ownerView, 200, 'Owner view');
check('owner session reads seller workspace', () => assert.equal(ownerView.data.role, 'seller'));

const buyerView = await call(buyerPath);
expectStatus(buyerView, 200, 'Separate buyer view');
check('buyer without owner cookie reads restricted shared view', () => {
  assert.equal(buyerView.data.role, 'buyer');
  assert.equal(buyerView.data.project.buyerToken, undefined);
});

const approved = await call(buyerPath, { method: 'PATCH', body: { action: 'approve_scope' } });
expectStatus(approved, 200, 'Client scope approval');
const basePayment = await call(buyerPath, { method: 'PATCH', body: { action: 'pay_preview', target: 'base' } });
expectStatus(basePayment, 200, 'Original preview payment');
check('separate buyer approves and previews original payment', () => {
  assert.ok(basePayment.data.project.scopeApprovedAt);
  assert.equal(basePayment.data.project.basePayment.mode, 'preview');
  assert.equal(basePayment.data.project.basePayment.amount, baseAmount);
  assert.equal(basePayment.data.project.basePayment.fee, Math.round(baseAmount * 0.05));
  assert.equal(basePayment.data.project.basePayment.sellerAmount, baseAmount - Math.round(baseAmount * 0.05));
});

const analyzed = await call(projectPath, { method: 'PATCH', cookie: ownerCookie, body: {
  action: 'analyze', request: requestText,
} });
expectStatus(analyzed, 200, 'Seller request review');
check('seller request review persists factual scope comparison', () => {
  assert.equal(analyzed.data.project.analysis.classification, 'extra_work');
  assert.ok(['rules', 'ai'].includes(analyzed.data.project.analysis.engine));
});

if (renovation) {
  const invalidSchedule = await call(projectPath, { method: 'PATCH', cookie: ownerCookie, body: {
    action: 'propose_change', title: changeTitle, description: requestText,
    amount: changeAmount, scheduleImpact: 'x'.repeat(301),
  } });
  expectStatus(invalidSchedule, 400, 'Oversized schedule terms rejected before quote creation');
}
const proposed = await call(projectPath, { method: 'PATCH', cookie: ownerCookie, body: {
  action: 'propose_change', title: changeTitle,
  description: requestText, amount: changeAmount, scheduleImpact,
} });
expectStatus(proposed, 200, 'Seller change proposal');
check('seller quote records additional work and schedule terms without charging', () => {
  assert.equal(proposed.data.project.changes[0].amount, changeAmount);
  assert.equal(proposed.data.project.changes[0].status, 'proposed');
  assert.equal(proposed.data.project.changes[0].payment, null);
  assert.equal(proposed.data.project.changes[0].scheduleImpact, scheduleImpact);
});

for (const body of [
  { action: 'propose_change', title: 'Unauthorized quote', amount: 100 },
  { action: 'analyze', request: 'Try to invoke a seller-only action from the buyer link.' },
  { action: 'deliver', deliveryUrl: 'https://example.com/unauthorized' },
]) {
  const denied = await call(buyerPath, { method: 'PATCH', body });
  expectStatus(denied, 403, 'Buyer seller-action denial');
}
console.log('PASS buyer cannot alter quotes, analyze as seller or record delivery');

const changeId = proposed.data.project.changes[0].id;
const missingQuote = await call(buyerPath, { method: 'PATCH', body: { action: 'approve_change' } });
expectStatus(missingQuote, 409, 'Unbound quote approval rejected');
const changeApproval = await call(buyerPath, { method: 'PATCH', body: {
  action: 'approve_change', changeId, scheduleImpact: 'Buyer attempted to replace the quoted schedule.',
} });
expectStatus(changeApproval, 200, 'Buyer change approval');
assert.equal(changeApproval.data.project.changes[0].scheduleImpact, scheduleImpact, 'Buyer approval cannot replace seller schedule terms.');
const staleQuotePayment = await call(buyerPath, { method: 'PATCH', body: { action: 'pay_preview', target: 'change', changeId: 'stale-quote' } });
expectStatus(staleQuotePayment, 409, 'Stale quote payment rejected');
const changePayment = await call(buyerPath, { method: 'PATCH', body: { action: 'pay_preview', target: 'change', changeId } });
expectStatus(changePayment, 200, 'Buyer change payment');
check('separate buyer approves and previews change payment', () => {
  const change = changePayment.data.project.changes[0];
  assert.equal(change.status, 'paid');
  assert.ok(change.approvedAt);
  assert.equal(change.payment.mode, 'preview');
  assert.equal(change.payment.amount, changeAmount);
  assert.equal(change.payment.fee, Math.round(changeAmount * 0.05));
  assert.equal(change.payment.sellerAmount, changeAmount - Math.round(changeAmount * 0.05));
  assert.equal(change.scheduleImpact, scheduleImpact);
});

const unrelatedSession = await call('/api/projects');
expectStatus(unrelatedSession, 200, 'Unrelated visitor session');
const unrelatedCookie = unrelatedSession.result.headers.get('set-cookie')?.split(';')[0];
assert.ok(unrelatedCookie, 'Unrelated visitor must receive an independent session.');
const hiddenFromOtherVisitor = await call(projectPath, { cookie: unrelatedCookie });
expectStatus(hiddenFromOtherVisitor, 404, 'Other visitor access denial');
const hiddenWithoutCapability = await call(projectPath);
expectStatus(hiddenWithoutCapability, 404, 'Anonymous project access denial');
const forgedCapability = await call(`${projectPath}?buyer=${'0'.repeat(64)}`);
expectStatus(forgedCapability, 404, 'Invalid buyer capability denial');
console.log('PASS unrelated and anonymous visitors cannot read private project');

const repeat = await call(buyerPath, { method: 'PATCH', body: { action: 'pay_preview', target: 'change', changeId } });
expectStatus(repeat, 409, 'Repeated change payment');
const persisted = await call(projectPath, { cookie: ownerCookie });
expectStatus(persisted, 200, 'Persistent project retrieval');
const listed = await call('/api/projects', { cookie: ownerCookie });
expectStatus(listed, 200, 'Owner persistent listing');
check('fresh HTTP reads retain both payments without duplicate billing', () => {
  const record = persisted.data.project;
  assert.equal(record.basePayment.amount + record.changes[0].payment.amount, baseAmount + changeAmount);
  assert.equal(record.scenario, scenario);
  assert.equal(record.changes[0].scheduleImpact, scheduleImpact);
  assert.equal(record.timeline.filter((entry) => entry.type === 'payment').length, 2);
  assert.ok(listed.data.projects.some((entry) => entry.id === project.id));
  assert.ok(!unrelatedSession.data.projects.some((entry) => entry.id === project.id));
});

const wrongModeCheckout = await call(`${projectPath}/checkout?buyer=${encodeURIComponent(project.buyerToken)}`, {
  method: 'POST', body: { target: 'base' },
});
expectStatus(wrongModeCheckout, 409, 'Preview cannot use Stripe Checkout');
if (!created.data.config.stripeReady) {
  const stripeWithoutCredentials = await call('/api/projects', {
    method: 'POST', cookie: ownerCookie,
    body: { title: 'Synthetic unavailable Stripe project', paymentMode: 'stripe' },
  });
  expectStatus(stripeWithoutCredentials, 409, 'Missing Stripe setup');
  console.log('PASS missing Stripe setup fails safely; preview never calls Stripe');
} else console.log('PASS guided preview remains separate from configured Stripe sandbox');

console.log(`HTTP smoke complete: actual Next.js + PostgreSQL, two isolated sessions, restricted buyer link, ${scenario} S$${baseAmount / 100} + S$${changeAmount / 100} preview flow.`);
