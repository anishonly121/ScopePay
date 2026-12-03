import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import ts from 'typescript';

function moduleUrl(source) {
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  return `data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`;
}
function imports(source, names) {
  for (const [name, url] of Object.entries(names)) source = source.replaceAll(`"${name}"`, JSON.stringify(url)).replaceAll(`'${name}'`, JSON.stringify(url));
  return source;
}
const coreUrl = moduleUrl(await readFile(new URL('../lib/scopepay-core.ts', import.meta.url), 'utf8'));
const ownerUrl = moduleUrl(imports(await readFile(new URL('../lib/scopepay-owner-auth.ts', import.meta.url), 'utf8'), { './scopepay-core': coreUrl }));
const auth = await import(ownerUrl);
const token = '0123456789abcdef'.repeat(4);
const origin = 'https://scopepay.example';
const request = (headers = {}, path = '/api/setup') => new Request(`${origin}${path}`, { headers });

class AuthDb {
  limits = new Map();
  settings = new Map();
  prepare(sql) {
    const database = this; let values;
    return {
      bind(...args) { values = args; return this; },
      async first() {
        if (!sql.startsWith('INSERT INTO scopepay_auth_limits')) throw new Error('Unexpected auth query');
        const previous = database.limits.get(values[0]);
        const attempts = (previous?.attempts ?? 0) + 1;
        database.limits.set(values[0], { attempts, expires_at: values[1] });
        return { attempts };
      },
      async run() {
        if (sql.startsWith('DELETE FROM scopepay_auth_limits')) {
          for (const [key, value] of database.limits) if (value.expires_at < values[0]) database.limits.delete(key);
        } else if (sql.startsWith('INSERT INTO scopepay_settings')) {
          database.settings.set(values[0], values[1]);
        } else throw new Error('Unexpected auth mutation');
        return { meta: { changes: 1 } };
      },
    };
  }
}

test('owner authentication ignores forged external identity headers', () => {
  const forged = request({ 'oai-authenticated-user-email': 'owner@example.com', 'oai-authenticated-user-id': 'spoofed' });
  assert.equal(auth.hasOwnerSession(forged, token), false);
  assert.throws(() => auth.requireOwnerSession(forged, token), error => error.status === 403);
});

test('only the configured generated token matches; wrong and weak tokens are denied', () => {
  assert.equal(auth.validOwnerToken(token, token), true);
  assert.equal(auth.validOwnerToken('f'.repeat(64), token), false);
  assert.equal(auth.validOwnerToken(undefined, token), false);
  assert.equal(auth.validOwnerToken('password', 'password'), false);
  assert.equal(auth.validOwnerToken('a'.repeat(50000), token), false);
});

test('owner cookie is HttpOnly, secure, scoped, expiring and never contains the access token', () => {
  const now = Date.now();
  const cookie = auth.createOwnerCookie(request(), token, now);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /SameSite=Lax/);
  assert.match(cookie, /Path=\/api\/setup/);
  assert.match(cookie, /Max-Age=28800/);
  assert.equal(cookie.includes(token), false);
  const header = cookie.split(';')[0];
  assert.equal(auth.hasOwnerSession(request({ cookie: header }), token, now), true);
  assert.doesNotThrow(() => auth.requireOwnerSession(request({ cookie: header }), token));
  assert.equal(auth.hasOwnerSession(request({ cookie: header }), 'f'.repeat(64), now), false);
  assert.equal(auth.hasOwnerSession(new Request('https://other.example/api/setup', { headers: { cookie: header } }), token, now), false);
  assert.equal(auth.hasOwnerSession(request({ cookie: `${header}; ${header}` }), token, now), false);
  assert.equal(auth.hasOwnerSession(request({ cookie: header }), token, now + 8 * 60 * 60 * 1000 + 1000), false);
  const tampered = header.slice(0, -3) + 'AAA';
  assert.equal(auth.hasOwnerSession(request({ cookie: tampered }), token, now), false);
  assert.equal(auth.hasOwnerSession(request({ cookie: auth.clearOwnerCookie(request()).split(';')[0] }), token, now), false);
});

test('durable per-client rate limit survives new calls and resets in the next window', async () => {
  const database = new AuthDb(); const now = 1800000000000;
  const client = request({ 'x-vercel-forwarded-for': '203.0.113.10' });
  for (let i = 0; i < 10; i++) await auth.consumeOwnerLoginAttempt(client, database, token, now);
  await assert.rejects(auth.consumeOwnerLoginAttempt(client, database, token, now), error => error.status === 429);
  assert.equal([...database.limits.keys()].some(key => key.includes('203.0.113.10')), false);
  await auth.consumeOwnerLoginAttempt(client, database, token, now + 15 * 60 * 1000);
});

test('global rate limit remains effective when the client varies forwarded addresses', async () => {
  const database = new AuthDb(); const now = 1800000000000;
  for (let i = 0; i < 100; i++) await auth.consumeOwnerLoginAttempt(request({ 'x-forwarded-for': `198.51.100.${i}` }), database, token, now);
  await assert.rejects(auth.consumeOwnerLoginAttempt(request({ 'x-forwarded-for': '192.0.2.200' }), database, token, now), error => error.status === 429);
});

const state = {
  env: { ADMIN_ACCESS_TOKEN: token, SITE_ADMIN_EMAIL: 'owner@example.com', STRIPE_SECRET_KEY: 'sk_test_fixture', STRIPE_WEBHOOK_SECRET: 'whsec_fixture' },
  database: new AuthDb(),
  stripeCalls: [],
  stripeHandler: null,
};
globalThis.__scopepayOwnerAuthTest = state;
const runtimeUrl = moduleUrl(imports(`
  import { AppError } from './scopepay-core';
  const state = globalThis.__scopepayOwnerAuthTest;
  export const secret = name => state.env[name] || '';
  export const db = () => state.database;
  export const config = async () => ({ stripeReady: true, aiReady: false, platformFeeBps: 500, paymentMode: 'stripe', connectedAccountId: state.database.settings.get('connected_account') });
  export const response = (data, status = 200, headers = {}) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
  export const routeError = error => response({ error: error.message }, error.status || 500);
  export const checkOrigin = request => { if (request.headers.get('origin') && request.headers.get('origin') !== new URL(request.url).origin) throw new AppError(403, 'Wrong origin'); };
  export const jsonBody = request => request.json();
  export const connectedAccount = async () => state.database.settings.get('connected_account') || '';
  export const stripeRequest = async (path, options) => { state.stripeCalls.push({ path, options }); if (state.stripeHandler) return state.stripeHandler(path, options); return path === '/v2/core/accounts' ? { id: 'acct_test_seller' } : { url: 'https://connect.stripe.com/setup/test_fixture' }; };
`, { './scopepay-core': coreUrl }));
const setupHelperUrl = moduleUrl(imports(await readFile(new URL('../lib/scopepay-setup.ts', import.meta.url), 'utf8'), { './scopepay-core': coreUrl, './scopepay-owner-auth': ownerUrl, './scopepay-server': runtimeUrl }));
const setupUrl = moduleUrl(imports(await readFile(new URL('../app/api/setup/route.ts', import.meta.url), 'utf8'), { '@/lib/scopepay-core': coreUrl, '@/lib/scopepay-owner-auth': ownerUrl, '@/lib/scopepay-server': runtimeUrl, '@/lib/scopepay-setup': setupHelperUrl }));
const setup = await import(setupUrl);
const refreshUrl = moduleUrl(imports(await readFile(new URL('../app/api/setup/onboarding/route.ts', import.meta.url), 'utf8'), { '@/lib/scopepay-server': runtimeUrl, '@/lib/scopepay-setup': setupHelperUrl }));
const refresh = await import(refreshUrl);
const post = (body, headers = {}) => new Request(`${origin}/api/setup`, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });

test('setup status and onboarding routes deny forged identity headers without leaking secrets', async () => {
  state.database = new AuthDb(); state.stripeCalls = [];
  const forged = { 'oai-authenticated-user-email': 'owner@example.com', 'oai-authenticated-user-id': 'forged' };
  const status = await setup.GET(request(forged));
  const serialized = await status.text();
  assert.equal(JSON.parse(serialized).owner, false);
  assert.equal(JSON.parse(serialized).checks.ownerConfigured, true);
  assert.equal(serialized.includes(token), false);
  const denied = await setup.POST(post({ action: 'onboard' }, forged));
  assert.equal(denied.status, 403);
  const deniedVerification = await setup.POST(post({ action: 'verify' }, forged));
  assert.equal(deniedVerification.status, 403);
  const deniedRefresh = await refresh.GET(request(forged, '/api/setup/onboarding'));
  assert.equal(deniedRefresh.status, 403);
  assert.equal(state.stripeCalls.length, 0);
});

test('bad login receives no cookie; valid login authorizes onboarding using only its signed cookie', async () => {
  state.database = new AuthDb(); state.stripeCalls = [];
  const bad = await setup.POST(post({ action: 'login', accessToken: 'b'.repeat(64) }));
  assert.equal(bad.status, 401);
  assert.equal(bad.headers.get('set-cookie'), null);
  const loggedIn = await setup.POST(post({ action: 'login', accessToken: token }));
  assert.equal(loggedIn.status, 200);
  const cookie = loggedIn.headers.get('set-cookie').split(';')[0];
  assert.equal((await loggedIn.text()).includes(token), false);
  const status = await setup.GET(request({ cookie }));
  assert.equal((await status.json()).owner, true);
  const started = await setup.POST(post({ action: 'onboard' }, { cookie }));
  assert.equal(started.status, 200);
  assert.equal((await started.json()).accountId, 'acct_test_seller');
  const refreshed = await refresh.GET(request({ cookie }, '/api/setup/onboarding'));
  assert.equal(refreshed.status, 303);
  assert.match(refreshed.headers.get('location'), /^https:\/\/connect\.stripe\.com/);
  assert.equal(state.stripeCalls.filter(call => call.path === '/v2/core/accounts').length, 1);
  const crossOrigin = await setup.POST(post({ action: 'onboard' }, { cookie, Origin: 'https://attacker.example' }));
  assert.equal(crossOrigin.status, 403);
  const logout = await setup.POST(post({ action: 'logout' }, { cookie }));
  assert.match(logout.headers.get('set-cookie'), /Max-Age=0/);
});

test('onboarding refresh cannot create an account through a GET request', async () => {
  state.database = new AuthDb(); state.stripeCalls = [];
  const cookie = auth.createOwnerCookie(request(), token).split(';')[0];
  const result = await refresh.GET(request({ cookie }, '/api/setup/onboarding'));
  assert.equal(result.status, 409);
  assert.equal(state.stripeCalls.length, 0);
});

test('login route sends Retry-After when persistent attempt limit is reached', async () => {
  state.database = new AuthDb();
  for (let i = 0; i < 10; i++) assert.equal((await setup.POST(post({ action: 'login', accessToken: 'wrong' }))).status, 401);
  const blocked = await setup.POST(post({ action: 'login', accessToken: token }));
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get('retry-after'), '900');
  assert.equal(blocked.headers.get('set-cookie'), null);
});

test('owner sandbox verification rejects live or absent keys before any Stripe request', async () => {
  state.database = new AuthDb(); state.stripeCalls = [];
  const cookie = auth.createOwnerCookie(request(), token).split(';')[0];
  const original = state.env.STRIPE_SECRET_KEY;
  try {
    for (const key of ['', 'sk_live_SYNTHETIC_REJECT']) {
      state.env.STRIPE_SECRET_KEY = key;
      const result = await setup.POST(post({ action: 'verify' }, { cookie }));
      assert.equal(result.status, 503);
      const serialized = await result.text();
      if (key) assert.ok(!serialized.includes(key));
    }
    assert.equal(state.stripeCalls.length, 0);
  } finally { state.env.STRIPE_SECRET_KEY = original; }
});

test('owner verification reports platform country using only allowlisted fields and makes no seller when none is configured', async () => {
  state.database = new AuthDb(); state.stripeCalls = [];
  const cookie = auth.createOwnerCookie(request(), token).split(';')[0];
  let country = 'SG';
  state.stripeHandler = path => {
    assert.equal(path, '/v1/account');
    return { id: 'acct_VerifyPlatform', country, email: 'DO_NOT_RETURN_CONTACT', external_accounts: { secret: 'DO_NOT_RETURN_BANK' }, balance: 100000 };
  };
  try {
    const result = await setup.POST(post({ action: 'verify' }, { cookie }));
    assert.equal(result.status, 200);
    assert.deepEqual(await result.json(), { platform: { id: 'acct_VerifyPlatform', country: 'SG', testMode: true }, seller: null });
    country = 'us';
    const other = await setup.POST(post({ action: 'verify' }, { cookie }));
    assert.equal((await other.json()).platform.country, 'US', 'A non-SG platform is reported honestly for the owner to stop the SG flow.');
    assert.equal(state.database.settings.size, 0);
    assert.ok(state.stripeCalls.every(call => call.path === '/v1/account' && !call.options.method));
    const deniedOrigin = await setup.POST(post({ action: 'verify' }, { cookie, Origin: 'https://attacker.example' }));
    assert.equal(deniedOrigin.status, 403);
  } finally { state.stripeHandler = null; }
});

test('owner verification checks the configured sandbox seller and returns active or pending capabilities without private data', async () => {
  state.database = new AuthDb(); state.stripeCalls = [];
  state.database.settings.set('connected_account', 'acct_VerifySeller');
  const cookie = auth.createOwnerCookie(request(), token).split(';')[0];
  let status = 'active';
  state.stripeHandler = (path, options) => {
    if (path === '/v1/account') return { id: 'acct_VerifyPlatform', country: 'SG' };
    assert.equal(options.v2, true);
    assert.match(path, /^\/v2\/core\/accounts\/acct_VerifySeller\?include\[0\]=configuration.recipient&include\[1\]=identity$/);
    return {
      id: 'acct_VerifySeller', livemode: false, identity: { country: 'sg', individual: 'DO_NOT_RETURN_IDENTITY' },
      contact_email: 'DO_NOT_RETURN_EMAIL', requirements: { private: 'DO_NOT_RETURN_REQUIREMENTS' },
      configuration: { recipient: { capabilities: { stripe_balance: { stripe_transfers: { status }, payouts: { status: 'pending' } } } } },
    };
  };
  try {
    const result = await setup.POST(post({ action: 'verify' }, { cookie }));
    assert.equal(result.status, 200);
    assert.deepEqual(await result.json(), {
      platform: { id: 'acct_VerifyPlatform', country: 'SG', testMode: true },
      seller: { id: 'acct_VerifySeller', country: 'SG', testMode: true, transferCapability: 'active', payoutCapability: 'pending' },
    });
    status = 'pending';
    const pending = await setup.POST(post({ action: 'verify' }, { cookie }));
    assert.equal((await pending.json()).seller.transferCapability, 'pending');
    status = 'UPSTREAM_UNTRUSTED_DATA';
    const unknown = await setup.POST(post({ action: 'verify' }, { cookie }));
    assert.equal((await unknown.json()).seller.transferCapability, 'unknown');
    assert.equal(state.database.settings.get('connected_account'), 'acct_VerifySeller');
    assert.ok(state.stripeCalls.every(call => !call.options.method));
  } finally { state.stripeHandler = null; }
});

test('owner verification rejects mismatched live sellers and suppresses raw upstream errors', async () => {
  state.database = new AuthDb(); state.stripeCalls = [];
  state.database.settings.set('connected_account', 'acct_VerifySeller');
  const cookie = auth.createOwnerCookie(request(), token).split(';')[0];
  try {
    for (const returned of [{ id: 'acct_DifferentSeller', livemode: false }, { id: 'acct_VerifySeller', livemode: true }]) {
      state.stripeHandler = path => path === '/v1/account' ? { id: 'acct_VerifyPlatform', country: 'SG' } : returned;
      const result = await setup.POST(post({ action: 'verify' }, { cookie }));
      assert.equal(result.status, 502);
      assert.deepEqual(await result.json(), { error: 'Stripe did not return the configured sandbox seller.' });
    }
    state.stripeHandler = () => { throw new Error('RAW_UPSTREAM_SECRET_OR_FINANCIAL_DATA'); };
    const failed = await setup.POST(post({ action: 'verify' }, { cookie }));
    assert.equal(failed.status, 502);
    assert.ok(!(await failed.text()).includes('RAW_UPSTREAM_SECRET_OR_FINANCIAL_DATA'));
  } finally { state.stripeHandler = null; }
});
