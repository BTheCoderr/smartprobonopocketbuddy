const test = require('node:test');
const assert = require('node:assert/strict');
const {blankDraft, normalizeDraft, decodeRecords, createIncidentStore, reportText, LIMITS, STORAGE_KEY} = require('../src/features/incidents/model.ts');
function fixture(initial = null) {
  let value = initial, fail = false, n = 0;
  const storage = { getItem: async () => value, setItem: async (k, v) => { assert.equal(k, STORAGE_KEY); if (fail) throw Error('disk'); value = v; } };
  const store = createIncidentStore(storage, () => new Date('2026-12-31T12:00:00Z'), () => String(++n));
  return { store, value: () => value, fail: () => { fail = true; }, recover: () => { fail = false; } };
}
const draft = () => ({...blankDraft('accident'), account: 'My account', when: 'Yesterday'});
test('validates unknown type, empty notes and oversized input', () => {
  assert.throws(() => normalizeDraft({...draft(), type:'__proto__'}));
  assert.throws(() => normalizeDraft({...draft(), account:'   '}));
  assert.throws(() => normalizeDraft({...draft(), account:'x'.repeat(LIMITS.account+1)}));
});
test('starts empty and persists a user account with explicit timestamps', async () => {
  const f = fixture();
  assert.deepEqual(await f.store.list(), []);
  const r = await f.store.save({...draft(), account:'  My account  '});
  assert.equal(r.account, 'My account');
  assert.equal(r.createdAt, '2026-12-31T12:00:00.000Z');
  assert.deepEqual(await f.store.list(), [r]);
  assert.match(reportText(r), /Event time \(user supplied\): Yesterday/);
  assert.match(reportText(r), /not independent verification/);
});
test('editing preserves identity and creation timestamp', async () => {
  const f = fixture(); const r = await f.store.save(draft());
  const edited = await f.store.save({...draft(), followUp:'Follow up'}, r.id);
  assert.equal(edited.id, r.id); assert.equal(edited.createdAt, r.createdAt);
  assert.deepEqual(await f.store.list(), [edited]);
});
test('concurrent writes serialize without losing records', async () => {
  const f = fixture(); await Promise.all([f.store.save(draft()),f.store.save({...draft(), account:'Second'})]);
  assert.equal((await f.store.list()).length, 2);
});
test('deletion and stale edit cannot recreate deleted record', async () => {
  const f = fixture(); const r = await f.store.save(draft());
  await f.store.remove(r.id); assert.deepEqual(await f.store.list(), []);
  await assert.rejects(f.store.save(draft(),r.id));
});
test('corrupt data never silently overwrites records', async () => {
  const f = fixture('{broken');
  await assert.rejects(f.store.list()); await assert.rejects(f.store.save(draft()));
  assert.equal(f.value(), '{broken');
});
test('failed save preserves existing data and queue recovers', async () => {
  const f = fixture(); await f.store.save(draft()); const old = f.value(); f.fail();
  await assert.rejects(f.store.save(draft())); assert.equal(f.value(),old);
  f.recover(); await f.store.save(draft()); assert.equal((await f.store.list()).length,2);
});
test('unknown storage version and duplicate IDs rejected', async () => {
  assert.throws(() => decodeRecords('{"version":2,"records":[]}'));
  const f=fixture(); const r=await f.store.save(draft());
  assert.throws(() => decodeRecords(JSON.stringify({version:1,records:[r,r]})));
});
