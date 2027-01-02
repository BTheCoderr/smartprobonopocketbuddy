const test = require('node:test');
const assert = require('node:assert/strict');
const load = () => import('../src/features/plus/plus.ts');

const pack = (identifier, product) => ({ identifier, product: { identifier: product, priceString: '1,00 €' } });
const all = [pack('$rc_weekly', 'pocketbuddy_plus_weekly'), pack('$rc_annual', 'pocketbuddy_plus_annual'), pack('$rc_monthly', 'pocketbuddy_plus_monthly')];
const none = { entitlements: { active: {} } };
const owned = extra => ({ entitlements: { active: { pocketbuddy_plus: { productIdentifier: 'pocketbuddy_plus_annual', willRenew: true, expirationDate: '2027-06-01T00:00:00Z', billingIssueDetectedAt: null, ...extra } } } });
const fail = code => Object.assign(new Error('store'), { code });
const port = extra => ({ start() {}, customer: async () => none, packages: async () => all, purchase: async () => owned(), restore: async () => none, manage: async () => {}, ...extra });
const tick = () => new Promise(resolve => setImmediate(resolve));

test('selling needs the switch, an App Store key and agreed benefits', async () => {
  const { plusMode } = await load();
  assert.equal(plusMode('on', 'appl_x', ['A']), 'on');
  assert.equal(plusMode('on', 'appl_x', []), 'off');
  assert.equal(plusMode('on', 'sk_secret', ['A']), 'off');
  assert.equal(plusMode('on', undefined, ['A']), 'off');
  assert.equal(plusMode(undefined, 'appl_x', ['A']), 'off');
  assert.equal(plusMode('preview', undefined, []), 'preview');
});

test('plans use the store price, in a fixed order, and a mismatched product is not sold', async () => {
  const { createPlus } = await load();
  const plus = createPlus(port({ packages: async () => [...all.slice(0, 2), pack('$rc_monthly', 'pocketbuddy_plus_weekly')] }));
  await plus.load();
  assert.deepEqual(plus.get().plans.map(p => [p.title, p.price, p.per]), [['Annual', '1,00 €', 'year'], ['Weekly', '1,00 €', 'week']]);
  assert.equal(await plus.purchase('$rc_monthly'), 'failed');
});

test('missing offerings and an unreachable store are told apart', async () => {
  const { createPlus } = await load();
  const empty = createPlus(port({ packages: async () => [] }));
  await empty.load();
  assert.equal(empty.get().loading, 'missing');
  const down = createPlus(port({ packages: async () => { throw fail('10'); } }));
  await down.load();
  assert.equal(down.get().loading, 'failed');
});

test('a second tap cannot buy twice', async () => {
  const { createPlus } = await load();
  let bought = 0; let finish;
  const plus = createPlus(port({ purchase: () => { bought += 1; return new Promise(resolve => { finish = () => resolve(owned()); }); } }));
  await plus.load();
  const first = plus.purchase('$rc_annual');
  assert.equal(await plus.purchase('$rc_annual'), 'busy');
  assert.equal(await plus.restore(), 'busy');
  await tick(); finish();
  assert.equal(await first, 'done');
  assert.equal(plus.get().access.state, 'active');
  assert.equal(bought, 1);
});

test('someone who already has Plus is never charged', async () => {
  const { createPlus } = await load();
  const plus = createPlus(port({ customer: async () => owned(), purchase: async () => assert.fail('charged') }));
  await plus.load();
  assert.equal(await plus.purchase('$rc_annual'), 'owned');
});

test('cancelling is silent, and waiting for approval does not unlock Plus', async () => {
  const { createPlus, explain } = await load();
  for (const [code, outcome] of [['1', 'cancelled'], ['20', 'pending'], ['6', 'owned'], ['7', 'elsewhere'], ['3', 'blocked'], ['35', 'offline'], ['2', 'failed']]) {
    const plus = createPlus(port({ purchase: async () => { throw fail(code); } }));
    await plus.load();
    assert.equal(await plus.purchase('$rc_annual'), outcome);
    assert.notEqual(plus.get().access.state, 'active');
    assert.equal(plus.get().busy, null);
    assert.equal(explain(outcome, 'purchase') === null, outcome === 'cancelled');
  }
});

test('restore reports whether anything was found', async () => {
  const { createPlus } = await load();
  assert.equal(await createPlus(port()).restore(), 'nothing');
  assert.equal(await createPlus(port({ restore: async () => owned() })).restore(), 'done');
});

test('launch reads Plus, later updates apply, and expiry turns it off', async () => {
  const { createPlus } = await load();
  let update;
  const plus = createPlus(port({ start: listener => { update = listener; }, customer: async () => owned() }));
  plus.start(); await tick();
  assert.equal(plus.get().access.state, 'active');
  update(none);
  assert.equal(plus.get().access.state, 'none');
});

test('offline keeps the last known answer, and a broken store cannot stop the app', async () => {
  const { createPlus } = await load();
  let online = true;
  const plus = createPlus(port({ customer: async () => { if (!online) throw fail('35'); return owned(); } }));
  await plus.refresh(); online = false; await plus.refresh();
  assert.equal(plus.get().access.state, 'active');
  assert.doesNotThrow(() => createPlus(port({ start() { throw new Error('native'); } })).start());
});

test('renewal, ending and payment problems are described', async () => {
  const { describeAccess, readAccess } = await load();
  const say = extra => describeAccess(readAccess(owned(extra)), iso => iso.slice(0, 10));
  assert.equal(say(), 'Renews 2027-06-01');
  assert.equal(say({ willRenew: false }), 'Ends 2027-06-01');
  assert.match(say({ billingIssueDetectedAt: '2027-05-01T00:00:00Z' }), /payment/);
});

test('error codes match the installed store library', async () => {
  const { problem } = await load();
  const { PURCHASES_ERROR_CODE: code } = require('@revenuecat/purchases-typescript-internal/dist/generated/error-codes');
  const expected = {
    PURCHASE_CANCELLED_ERROR: 'cancelled', PAYMENT_PENDING_ERROR: 'pending', OPERATION_ALREADY_IN_PROGRESS_ERROR: 'busy', PRODUCT_ALREADY_PURCHASED_ERROR: 'owned',
    RECEIPT_ALREADY_IN_USE_ERROR: 'elsewhere', RECEIPT_IN_USE_BY_OTHER_SUBSCRIBER_ERROR: 'elsewhere', PURCHASE_NOT_ALLOWED_ERROR: 'blocked', NETWORK_ERROR: 'offline', OFFLINE_CONNECTION_ERROR: 'offline', STORE_PROBLEM_ERROR: 'failed',
  };
  for (const [name, outcome] of Object.entries(expected)) assert.equal(problem({ code: code[name] }), outcome, name);
});

test('Plus features lock only when the store says there is no subscription', async () => {
  const { createPlus, isLocked, sessionLimit } = await load();
  assert.equal(isLocked(null), false); assert.equal(sessionLimit(null), 10); // Plus is off: as before.
  const offline = createPlus(port({ customer: async () => { throw fail('35'); } }));
  offline.start(); await tick();
  assert.equal(isLocked(offline.get()), false); assert.equal(sessionLimit(offline.get()), 50);
  let customer = none;
  const plus = createPlus(port({ customer: async () => customer }));
  await plus.refresh(); assert.equal(isLocked(plus.get()), true); assert.equal(sessionLimit(plus.get()), 10);
  customer = owned(); await plus.refresh(); assert.equal(isLocked(plus.get()), false); assert.equal(sessionLimit(plus.get()), 50);
});

test('session history grows to the limit, and ending Plus wipes nothing at once', async () => {
  const { addSession } = await load();
  const list = n => Array.from({ length: n }, (_, i) => i);
  assert.equal(addSession('new', list(3), 10).length, 4);
  assert.equal(addSession('new', list(10), 10).length, 10);
  assert.equal(addSession('new', list(10), 50).length, 11);
  assert.deepEqual(addSession('new', list(30), 10), ['new', ...list(29)]);
});
