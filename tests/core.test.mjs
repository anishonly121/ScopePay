import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import ts from 'typescript';

// Exercise the real pure domain code without requiring a Worker runtime.
const source = await readFile(new URL('../lib/scopepay-core.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const core = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

const fresh = () => core.makeProject({}, 'a'.repeat(64));
const paid = () => {
  const project = fresh();
  core.applyAction(project, { action: 'approve_scope' }, 'buyer', true);
  core.applyAction(project, { action: 'pay_preview', target: 'base' }, 'buyer', true);
  return project;
};

test('renovation input gets a bounded installation-stage agreement while legacy design defaults stay intact', () => {
  const design = fresh();
  assert.equal(design.scenario, 'design');
  assert.equal(design.baseAmount, 20000);
  assert.equal(design.includedRevisions, 1);
  assert.ok(design.deliverables.some(item => /logo/i.test(item)));
  const renovation = core.makeProject({ scenario: 'renovation' }, 'b'.repeat(64));
  assert.equal(renovation.baseAmount, 100000);
  assert.equal(renovation.freelancerName, 'Northline Interiors');
  assert.equal(renovation.includedRevisions, 0);
  assert.ok(renovation.deliverables.some(item => /cabinet/i.test(item)));
  assert.ok(!renovation.deliverables.some(item => /\b(?:logo|led)\b/i.test(item)));
  for (const scenario of ['', 'photography', null, false, 1, {}, []]) assert.throws(() => core.makeProject({ scenario }, ''), error => error.status === 400);
});

test('payment requires an approved package', () => {
  assert.throws(() => core.payable(fresh(), 'base'), /approve/);
});

test('approving twice retains the original approval and one event', () => {
  const project = fresh();
  core.applyAction(project, { action: 'approve_scope' }, 'buyer', true);
  const approval = project.scopeApprovedAt;
  core.applyAction(project, { action: 'approve_scope' }, 'buyer', true);
  assert.equal(project.scopeApprovedAt, approval);
  assert.equal(project.timeline.filter((event) => event.type === 'scope_approved').length, 1);
});

test('guided payment is explicitly preview and allocates five percent', () => {
  const project = paid();
  assert.equal(project.basePayment.mode, 'preview');
  assert.equal(project.basePayment.amount, 20000);
  assert.equal(project.basePayment.fee, 1000);
  assert.equal(project.basePayment.sellerAmount, 19000);
  assert.match(project.timeline.at(-1).description, /no money moved/);
});

test('preview route cannot mark payment when Stripe is configured', () => {
  const project = fresh();
  core.applyAction(project, { action: 'approve_scope' }, 'buyer', true);
  assert.throws(() => core.applyAction(project, { action: 'pay_preview', target: 'base' }, 'buyer', false), /Checkout/);
  assert.equal(project.basePayment, null);
});

test('buyers cannot propose extra charges or record seller delivery', () => {
  const project = paid();
  for (const action of ['propose_change', 'deliver']) assert.throws(() => core.applyAction(project, { action }, 'buyer', true), /provider/);
});

test('change orders require original payment and explicit client approval', () => {
  assert.throws(() => core.applyAction(fresh(), { action: 'propose_change' }, 'seller', true), /package payment/);
  const project = paid();
  core.applyAction(project, { action: 'propose_change', title: 'Extra revisions', amount: 5000 }, 'seller', true);
  const changeId = project.changes[0].id;
  assert.throws(() => core.payable(project, 'change', changeId), /approve/);
  core.applyAction(project, { action: 'approve_change', changeId }, 'buyer', true);
  core.applyAction(project, { action: 'pay_preview', target: 'change', changeId }, 'buyer', true);
  assert.equal(project.changes[0].status, 'paid');
  assert.equal(project.changes[0].payment.amount, 5000);
  assert.equal(project.changes[0].payment.sellerAmount, 4750);
  assert.equal(project.basePayment.amount, 20000);
  assert.ok(project.changes[0].approvedAt);
});

test('only one open change order can exist', () => {
  const project = paid();
  core.applyAction(project, { action: 'propose_change' }, 'seller', true);
  assert.throws(() => core.applyAction(project, { action: 'propose_change' }, 'seller', true), /current change/);
});

test('stale quote screens cannot approve or pay a replacement change order', () => {
  const project = paid();
  core.applyAction(project, { action: 'propose_change', title: 'First quote', amount: 5000 }, 'seller', true);
  const staleId = project.changes[0].id;
  assert.throws(() => core.applyAction(project, { action: 'approve_change' }, 'buyer', true), /quote has changed/);
  core.applyAction(project, { action: 'approve_change', changeId: staleId }, 'buyer', true);
  core.applyAction(project, { action: 'pay_preview', target: 'change', changeId: staleId }, 'buyer', true);
  core.applyAction(project, { action: 'propose_change', title: 'Replacement quote', amount: 20000 }, 'seller', true);
  const replacement = project.changes[1];
  assert.throws(() => core.applyAction(project, { action: 'approve_change', changeId: staleId }, 'buyer', true), /quote has changed/);
  assert.equal(replacement.status, 'proposed');
  core.applyAction(project, { action: 'approve_change', changeId: replacement.id }, 'buyer', true);
  assert.throws(() => core.payable(project, 'change', staleId), /quote has changed/);
  assert.throws(() => core.applyAction(project, { action: 'pay_preview', target: 'change', changeId: staleId }, 'buyer', true), /quote has changed/);
  assert.equal(replacement.payment, null);
});

test('payment records reject wrong amounts and replay the same session safely', () => {
  const project = fresh();
  core.applyAction(project, { action: 'approve_scope' }, 'buyer', true);
  assert.throws(() => core.applyPayment(project, 'base', 1, 'stripe', 'cs_test_1'), /match/);
  assert.equal(core.applyPayment(project, 'base', 20000, 'stripe', 'cs_test_1'), true);
  assert.equal(core.applyPayment(project, 'base', 20000, 'stripe', 'cs_test_1'), false);
  assert.throws(() => core.applyPayment(project, 'base', 20000, 'stripe', 'cs_test_2'), /already recorded/);
});

test('all prices are bounded whole cents', () => {
  for (const value of [-1, 0, 50, 100.5, '5000', NaN, Infinity, 1000001]) assert.throws(() => core.amountCents(value));
  assert.equal(core.amountCents(5000), 5000);
  assert.equal(core.amountCents(undefined), 5000);
});

test('rules distinguish extra work, included formats and ambiguous requests', () => {
  const project = fresh();
  assert.equal(core.analyzeWithRules(project, 'Please add three extra revisions and social media assets.').classification, 'extra_work');
  assert.equal(core.analyzeWithRules(project, 'Can you send the final SVG and PNG logo files?').classification, 'included');
  assert.equal(core.analyzeWithRules(project, 'Can you adjust the feeling of this design?').classification, 'needs_review');
  assert.equal(core.analyzeWithRules(project, 'extra revisions').engine, 'rules');
});

test('mixed or already-included requests do not become unsupported extra-work claims', () => {
  const project = fresh();
  assert.equal(core.analyzeWithRules(project, 'Can you send the SVG and PDF files for my first revision?').classification, 'needs_review');
  assert.equal(core.analyzeWithRules(project, 'Can you send SVG files and add a 3D model?').classification, 'needs_review');
  assert.equal(core.analyzeWithRules(project, "I don't need Instagram assets, just the PNG files.").classification, 'needs_review');
  project.deliverables.push('Instagram asset kit');
  assert.equal(core.analyzeWithRules(project, 'Can you send the Instagram asset kit?').classification, 'included');
  assert.equal(core.analyzeWithRules(project, 'Can you add additional Instagram assets?').classification, 'needs_review');
});

test('paid changes are included in subsequent scope comparisons', () => {
  const project = paid();
  core.applyAction(project, { action: 'propose_change', title: 'Instagram asset kit and three revisions', description: 'Instagram asset kit with three additional revisions.', amount: 5000 }, 'seller', true);
  const changeId = project.changes[0].id;
  core.applyAction(project, { action: 'approve_change', changeId }, 'buyer', true);
  core.applyAction(project, { action: 'pay_preview', target: 'change', changeId }, 'buyer', true);
  const analysis = core.analyzeWithRules(project, 'Can you send the Instagram asset kit?');
  assert.equal(analysis.classification, 'included');
  assert.ok(analysis.included.some((entry) => entry.startsWith('Paid change:')));
  assert.equal(core.analyzeWithRules(project, 'Can you do three revisions?').classification, 'needs_review');
});

test('renovation rules distinguish an LED addition from original exclusions and negative instructions', () => {
  const project = core.makeProject({ scenario: 'renovation' }, 'b'.repeat(64));
  assert.equal(core.analyzeWithRules(project, 'Could you add under-cabinet LED lighting for the kitchen?').classification, 'extra_work');
  project.deliverables.push('LED lighting is excluded from the original quote');
  const newWork = core.analyzeWithRules(project, 'Please add an LED strip under the wall cabinets, which is not part of the original quote.');
  assert.equal(newWork.classification, 'extra_work');
  assert.match(newWork.reasoning, /excludes LED lighting/);
  assert.equal(core.analyzeWithRules(project, 'Please do not add LED lighting.').classification, 'needs_review');
  assert.equal(core.analyzeWithRules(project, 'Please add no LED strip; keep the original cabinets.').classification, 'needs_review');
  assert.equal(core.analyzeWithRules(project, 'Could we add 3 metres of LED lighting?').classification, 'needs_review');
  assert.equal(core.analyzeWithRules(project, 'Could we add two LED strips for the kitchen?').classification, 'needs_review');
  assert.equal(core.analyzeWithRules(project, 'Please add a replacement LED strip.').classification, 'needs_review');
});

test('renovation rules do not treat defects, repairs or paid lighting as a new charge', () => {
  const project = core.makeProject({ scenario: 'renovation' }, 'b'.repeat(64));
  core.applyAction(project, { action: 'approve_scope' }, 'buyer', true);
  core.applyAction(project, { action: 'pay_preview', target: 'base' }, 'buyer', true);
  core.applyAction(project, { action: 'propose_change', title: 'Under-cabinet LED lighting for the kitchen', description: 'Supply and install under-cabinet LED lighting for the kitchen.', amount: 30000 }, 'seller', true);
  const changeId = project.changes[0].id;
  core.applyAction(project, { action: 'approve_change', changeId }, 'buyer', true);
  core.applyAction(project, { action: 'pay_preview', target: 'change', changeId }, 'buyer', true);
  assert.equal(core.analyzeWithRules(project, 'Please install the under-cabinet LED lighting for the kitchen as agreed.').classification, 'included');
  assert.equal(core.analyzeWithRules(project, 'Please add more under-cabinet LED lighting.').classification, 'needs_review');
  assert.equal(core.analyzeWithRules(project, 'Please install LED lighting in the bedroom.').classification, 'needs_review');
  for (const request of ['The LED strip is broken. Please fix it.', 'Please add a replacement LED strip under warranty.', 'The LED lighting does not work after installation.', 'Please repair the defective cabinet alignment and add LED lighting.']) {
    const review = core.analyzeWithRules(project, request);
    assert.equal(review.classification, 'needs_review');
    assert.match(review.reasoning, /defect|repair|correction/);
  }
});

test('already-included renovation assets and conflicting scope stay separate from new work', () => {
  const project = core.makeProject({ scenario: 'renovation', deliverables: ['Install under-cabinet LED lighting for the kitchen'] }, 'b'.repeat(64));
  assert.equal(core.analyzeWithRules(project, 'Please install under-cabinet LED lighting for the kitchen as quoted.').classification, 'included');
  assert.equal(core.analyzeWithRules(project, 'Please add another LED strip for the kitchen.').classification, 'needs_review');
  project.deliverables.push('LED lighting is excluded');
  assert.equal(core.analyzeWithRules(project, 'Please install under-cabinet LED lighting.').classification, 'needs_review');
});

test('lighting qualifiers do not turn previously quoted lighting into a new charge', () => {
  const request = 'Please install under-cabinet LED lighting for the kitchen.';
  for (const deliverable of [
    'Supply and install kitchen under-cabinet LED lighting without exposed wiring',
    'Supply and install kitchen under-cabinet LED lighting at no additional cost',
    'Supply and install kitchen under-cabinet LED lighting; no exposed wiring',
  ]) {
    const project = core.makeProject({ scenario: 'renovation', deliverables: [deliverable] }, 'b'.repeat(64));
    assert.notEqual(core.analyzeWithRules(project, request).classification, 'extra_work');
  }
  for (const deliverable of [
    'Supply and install kitchen under-cabinet LED lighting with no LED dimmer',
    'LED lighting excluded except under-cabinet lighting for the kitchen',
    'Do not exclude LED lighting from the scope',
  ]) {
    const project = core.makeProject({ scenario: 'renovation', deliverables: [deliverable] }, 'b'.repeat(64));
    assert.equal(core.analyzeWithRules(project, request).classification, 'needs_review');
  }
  for (const deliverable of ['Exclude LED lighting', 'LED lighting is excluded', 'No under-cabinet LED lighting']) {
    const project = core.makeProject({ scenario: 'renovation', deliverables: [deliverable] }, 'b'.repeat(64));
    assert.equal(core.analyzeWithRules(project, request).classification, 'extra_work');
  }
});

test('provider schedule note is validated before proposal and survives approval, payment and serialization', () => {
  const project = paid();
  for (const scheduleImpact of [null, 2, {}, [], 'x'.repeat(301)]) {
    assert.throws(() => core.applyAction(project, { action: 'propose_change', scheduleImpact }, 'seller', true), error => error.status === 400);
    assert.equal(project.changes.length, 0);
  }
  core.applyAction(project, { action: 'propose_change', title: 'Additional installation', amount: 30000, scheduleImpact: '  Adds one agreed working day  ' }, 'seller', true);
  const restored = JSON.parse(JSON.stringify(project));
  const changeId = restored.changes[0].id;
  core.applyAction(restored, { action: 'approve_change', changeId, scheduleImpact: 'Unapproved replacement note' }, 'buyer', true);
  core.applyAction(restored, { action: 'pay_preview', target: 'change', changeId, scheduleImpact: '' }, 'buyer', true);
  assert.equal(restored.changes[0].scheduleImpact, 'Adds one agreed working day');
  assert.equal(restored.changes[0].payment.fee, 1500);
  assert.equal(restored.changes[0].payment.sellerAmount, 28500);
  assert.ok(restored.timeline.filter(item => ['proposal', 'change_approved'].includes(item.type)).every(item => item.description.includes('Adds one agreed working day')));
});

test('legacy records without scenario or schedule notes remain payable and reviewable', () => {
  const legacy = paid(); delete legacy.scenario;
  assert.equal(core.analyzeWithRules(legacy, 'Please send the SVG and PNG logo files.').classification, 'included');
  core.applyAction(legacy, { action: 'propose_change', amount: 5000 }, 'seller', true);
  assert.equal(legacy.changes[0].scheduleImpact, '');
  delete legacy.changes[0].scheduleImpact;
  const restored = JSON.parse(JSON.stringify(legacy));
  const changeId = restored.changes[0].id;
  core.applyAction(restored, { action: 'approve_change', changeId }, 'buyer', true);
  core.applyAction(restored, { action: 'pay_preview', target: 'change', changeId }, 'buyer', true);
  assert.equal(restored.changes[0].status, 'paid');
  assert.equal(restored.changes[0].scheduleImpact, undefined);
});

test('delivery links require HTTPS and no embedded credentials', () => {
  const project = paid();
  for (const deliveryUrl of ['javascript:alert(1)', 'http://example.com', 'https://user:pass@example.com']) assert.throws(() => core.applyAction(project, { action: 'deliver', deliveryUrl }, 'seller', true));
  core.applyAction(project, { action: 'deliver', deliveryUrl: 'https://example.com/final-logo' }, 'seller', true);
  assert.equal(project.deliveryUrl, 'https://example.com/final-logo');
  core.applyAction(project, { action: 'deliver', deliveryUrl: 'https://example.com/revised-logo' }, 'seller', true);
  assert.equal(project.deliveryUrl, 'https://example.com/revised-logo');
  const history = project.timeline.filter((entry) => entry.type === 'delivered');
  assert.match(history[0].description, /https:\/\/example.com\/final-logo/);
  assert.match(history[1].description, /https:\/\/example.com\/revised-logo/);
});

test('buyer views cannot reveal the share token', () => {
  const project = fresh();
  assert.equal(core.safeProject(project, 'buyer').buyerToken, undefined);
  assert.equal(core.safeProject(project, 'seller').buyerToken, 'a'.repeat(64));
});

async function signature(raw, secret, timestamp) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signed = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${timestamp}.${raw}`));
  return Array.from(new Uint8Array(signed)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

test('Stripe signature validates raw bytes and rejects tampering/wrong secret', async () => {
  const now = Date.now(); const timestamp = Math.floor(now / 1000); const raw = '{"id":"evt_test"}';
  const hash = await signature(raw, 'whsec_test', timestamp);
  assert.equal(await core.verifyStripeSignature(raw, `t=${timestamp},v1=${hash}`, 'whsec_test', now), true);
  assert.equal(await core.verifyStripeSignature(`${raw} `, `t=${timestamp},v1=${hash}`, 'whsec_test', now), false);
  assert.equal(await core.verifyStripeSignature(raw, `t=${timestamp},v1=${hash}`, 'whsec_wrong', now), false);
});

test('Stripe signature rejects replay outside tolerance and accepts rotated signatures', async () => {
  const now = Date.now(); const timestamp = Math.floor(now / 1000); const raw = '{}';
  const hash = await signature(raw, 'whsec_test', timestamp);
  assert.equal(await core.verifyStripeSignature(raw, `t=${timestamp},v1=${hash}`, 'whsec_test', now + 301000), false);
  assert.equal(await core.verifyStripeSignature(raw, `t=${timestamp},v1=${'0'.repeat(64)},v1=${hash}`, 'whsec_test', now), true);
  assert.equal(await core.verifyStripeSignature(raw, null, 'whsec_test', now), false);
});
