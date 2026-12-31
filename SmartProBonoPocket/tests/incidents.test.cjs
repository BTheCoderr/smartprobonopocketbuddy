const test = require('node:test');
const assert = require('node:assert/strict');
const {blankDraft, normalizeDraft, decodeRecords, reportText, LIMITS, LEGACY_STORAGE_KEY, MAX_RECORDS} = require('../src/features/incidents/model.ts');
const {createIncidentStore} = require('../src/features/incidents/store.ts');
const {vaultProblem, saveProblem} = require('../src/features/incidents/messages.ts');
const fail = code => { throw Object.assign(Error(code), {code}); };
// Models the native contract. Encryption itself is tested in modules/pocket-vault/Tests.
function fixture({raw = null, disk = {files: new Map(), legacy: raw, key: false}} = {}) {
  let n = 0, clock = Date.parse('2026-12-31T12:00:00Z');
  const broken = {}, log = [];
  const path = (c, name) => c + '/' + name;
  const names = c => [...disk.files.keys()].filter(k => k.startsWith(c + '/')).map(k => k.slice(c.length + 1)).sort();
  const op = (name, work) => async (...args) => { log.push(name + ':' + args.slice(0, 2).join('/')); const b = broken[name]; if (b && b(...args)) fail(b.code ?? 'VAULT_IO'); return work(...args); };
  const entry = (c, name) => { const f = disk.files.get(path(c, name)); return f === 'IO' ? {name, error: 'VAULT_IO', recovered: false} : f === null ? {name, error: 'VAULT_CORRUPT', recovered: false} : {name, text: f, recovered: false}; };
  const needKey = () => { if (!disk.key) fail('VAULT_KEY_MISSING'); };
  const vault = {
    status: op('status', () => disk.key ? 'present' : disk.files.size ? 'missing' : 'none'),
    names: op('names', names),
    write: op('write', (c, name, text) => { if (!disk.key && disk.files.size) fail('VAULT_KEY_MISSING'); disk.key = true; disk.files.set(path(c, name), text); }),
    read: op('read', (c, name) => { if (!disk.files.has(path(c, name))) fail('VAULT_NOT_FOUND'); needKey(); const e = entry(c, name); if (e.error) fail(e.error); return e; }),
    readAll: op('readAll', c => { const all = names(c); if (all.length) needKey(); return all.map(name => entry(c, name)); }),
    remove: op('remove', (c, name) => { disk.files.delete(path(c, name)); }),
    destroy: op('destroy', () => { disk.files.clear(); disk.key = false; }),
  };
  const legacy = {
    getItem: op('legacyGet', async k => { assert.equal(k, LEGACY_STORAGE_KEY); return disk.legacy; }),
    removeItem: op('legacyRemove', async k => { assert.equal(k, LEGACY_STORAGE_KEY); disk.legacy = null; }),
  };
  const store = createIncidentStore(vault, legacy, () => new Date(clock += 1000), () => 'id' + (++n) + '-' + disk.files.size);
  return {store, disk, broken, log, records: async () => (await store.list()).records};
}
const draft = () => ({...blankDraft('accident'), account: 'My account', when: 'Yesterday'});
const at = '2026-12-01T10:00:00.000Z';
const record = (id, extra = {}) => ({...draft(), id, createdAt: at, updatedAt: at, ...extra});
const old = (...records) => JSON.stringify({version: 1, records});

test('validates unknown type, empty notes and oversized input', () => {
  assert.throws(() => normalizeDraft({...draft(), type:'__proto__'}));
  assert.throws(() => normalizeDraft({...draft(), account:'   '}));
  assert.throws(() => normalizeDraft({...draft(), account:'x'.repeat(LIMITS.account+1)}));
});
test('starts empty and saves a user account with explicit timestamps', async () => {
  const f = fixture();
  assert.deepEqual(await f.records(), []);
  const r = await f.store.save({...draft(), account:'  My account  '});
  assert.equal(r.account, 'My account');
  assert.equal(r.createdAt, '2026-12-31T12:00:01.000Z');
  assert.deepEqual(await f.records(), [r]);
  assert.match(reportText(r), /Event time \(user supplied\): Yesterday/);
  assert.match(reportText(r), /not independent verification/);
});
test('editing preserves identity, creation time and Watch origin', async () => {
  const f = fixture(); await f.store.importIncident(record('w1'));
  const edited = await f.store.save({...draft(), followUp:'Call back'}, 'w1');
  assert.equal(edited.id, 'w1'); assert.equal(edited.createdAt, at); assert.equal(edited.origin, 'watch');
  assert.deepEqual(await f.records(), [edited]);
});
test('concurrent writes all survive and newest is first', async () => {
  const f = fixture(); await Promise.all([f.store.save(draft()), f.store.save({...draft(), account:'Second'})]);
  assert.deepEqual((await f.records()).map(r => r.account), ['Second', 'My account']);
});
test('deletion and stale edit cannot recreate deleted record', async () => {
  const f = fixture(); const r = await f.store.save(draft());
  await f.store.remove(r.id); assert.deepEqual(await f.records(), []);
  await assert.rejects(f.store.save(draft(), r.id));
  assert.equal(f.disk.files.size, 0);
});
test('failed save rejects, keeps existing data, and the queue recovers', async () => {
  const f = fixture(); const r = await f.store.save(draft());
  f.broken.write = () => true;
  await assert.rejects(f.store.save(draft())); await assert.rejects(f.store.save({...draft(), account:'Changed'}, r.id));
  assert.deepEqual(await f.records(), [r]);
  delete f.broken.write; await f.store.save(draft()); assert.equal((await f.records()).length, 2);
});
test('a save that cannot be read back is not reported as saved', async () => {
  const f = fixture(); f.broken.read = () => true;
  await assert.rejects(f.store.save(draft()));
});
test('record limit applies to new saves and Watch imports, not edits', async () => {
  const f = fixture({raw: old(...Array.from({length: MAX_RECORDS}, (_, i) => record('r' + i)))});
  await assert.rejects(f.store.save(draft()), {code: 'VAULT_FULL'});
  await assert.rejects(f.store.importIncident(record('w')), {code: 'VAULT_FULL'});
  await f.store.save(draft(), 'r1');
});

test('migration seals and verifies every record before deleting plaintext', async () => {
  const f = fixture({raw: old(record('a'), record('b'))});
  assert.deepEqual((await f.records()).map(r => r.id).sort(), ['a', 'b']);
  assert.equal(f.disk.legacy, null);
  const removed = f.log.findIndex(l => l.startsWith('legacyRemove'));
  for (const id of ['a', 'b']) assert.ok(f.log.indexOf('read:incidents/' + id) < removed && f.log.includes('read:incidents/' + id));
});
test('migration interrupted at any step loses nothing and finishes next launch', async () => {
  const raw = old(record('a'), record('b'), record('c'));
  const clean = fixture({raw}); await clean.store.list();
  const steps = clean.log.filter(l => !l.startsWith('readAll')).length;
  for (let stop = 0; stop < steps; stop++) {
    const f = fixture({raw}); let count = 0;
    for (const name of ['names', 'write', 'read', 'legacyGet', 'legacyRemove']) f.broken[name] = () => count++ >= stop;
    await assert.rejects(f.store.list(), 'step ' + stop);
    const next = fixture({disk: f.disk});
    assert.deepEqual((await next.records()).map(r => r.id).sort(), ['a', 'b', 'c'], 'step ' + stop);
    assert.equal(next.disk.legacy, null);
  }
});
test('unfinished migration blocks other work, then nothing deleted comes back', async () => {
  const f = fixture({raw: old(record('a'))}); f.broken.legacyRemove = () => true;
  await assert.rejects(f.store.remove('a')); await assert.rejects(f.store.save(draft()));
  delete f.broken.legacyRemove;
  await f.store.remove('a');
  assert.deepEqual(await fixture({disk: f.disk}).records(), []);
});
test('migration replaces a damaged sealed copy but keeps a newer one', async () => {
  const f = fixture({raw: old(record('a'), record('b'))}); f.disk.key = true;
  f.disk.files.set('incidents/a', null);
  f.disk.files.set('incidents/b', JSON.stringify({version: 1, record: record('b', {account: 'Newer', updatedAt: '2026-12-02T10:00:00.000Z'})}));
  const r = await f.records();
  assert.equal(r.find(x => x.id === 'a').account, 'My account');
  assert.equal(r.find(x => x.id === 'b').account, 'Newer');
});
test('unreadable older notes are reported, never overwritten, and do not block saving', async () => {
  for (const raw of ['{broken', '{"version":2,"records":[]}', old(record('a'), record('a'))]) {
    const f = fixture({raw}); await f.store.save(draft());
    const c = await f.store.list();
    assert.equal(c.legacyUnreadable, true); assert.equal(c.records.length, 1); assert.equal(f.disk.legacy, raw);
  }
});

test('one damaged record is reported, kept, and can be deleted', async () => {
  const f = fixture(); const good = await f.store.save(draft());
  f.disk.files.set('incidents/bad', null);
  f.disk.files.set('incidents/copied', f.disk.files.get('incidents/' + good.id));
  const c = await f.store.list();
  assert.deepEqual(c.records, [good]); assert.deepEqual(c.damaged, ['bad', 'copied']);
  await assert.rejects(f.store.save(draft(), 'bad'));
  await f.store.remove('bad');
  assert.deepEqual((await f.store.list()).damaged, ['copied']);
});
test('a temporary read error is not reported as damage', async () => {
  const f = fixture(); await f.store.save(draft()); f.disk.files.set('incidents/x', 'IO');
  const c = await f.store.list(); assert.deepEqual([c.records.length, c.damaged, c.unreadable], [1, [], 1]);
});
test('missing encryption rejects every operation and never writes plaintext', async () => {
  const f = fixture({raw: old(record('a'))}); const before = f.disk.legacy;
  for (const name of ['status', 'names', 'write', 'read', 'readAll', 'remove', 'destroy']) f.broken[name] = Object.assign(() => true, {code: 'VAULT_UNAVAILABLE'});
  await assert.rejects(f.store.list(), {code: 'VAULT_UNAVAILABLE'});
  await assert.rejects(f.store.save(draft()), {code: 'VAULT_UNAVAILABLE'});
  await assert.rejects(f.store.importIncident(record('w')), {code: 'VAULT_UNAVAILABLE'});
  assert.equal(f.disk.legacy, before); assert.equal(f.disk.files.size, 0);
});
test('lost key blocks work until an explicit reset, which refuses while a key exists', async () => {
  const f = fixture(); await f.store.save(draft());
  await assert.rejects(f.store.resetAfterKeyLoss()); assert.equal((await f.records()).length, 1);
  f.disk.key = false;
  await assert.rejects(f.store.list(), {code: 'VAULT_KEY_MISSING'}); await assert.rejects(f.store.save(draft()), {code: 'VAULT_KEY_MISSING'});
  await f.store.resetAfterKeyLoss(); assert.deepEqual(await f.records(), []);
  await f.store.save(draft());
});
test('reset after key loss keeps plaintext from an unfinished migration', async () => {
  const f = fixture({raw: old(record('a'), record('b'))}); f.broken.legacyRemove = () => true;
  await assert.rejects(f.store.list()); delete f.broken.legacyRemove; f.disk.key = false;
  await assert.rejects(f.store.list(), {code: 'VAULT_KEY_MISSING'});
  await f.store.resetAfterKeyLoss(); assert.equal((await f.records()).length, 2);
});
test('erase removes sealed records, plaintext and key', async () => {
  const f = fixture({raw: '{broken'}); await f.store.save(draft()); await f.store.eraseAll();
  assert.deepEqual(f.disk, {files: new Map(), legacy: null, key: false});
  assert.deepEqual(await f.store.list(), {records: [], damaged: [], unreadable: 0, recovered: 0, legacyUnreadable: false});
});

test('Watch import is idempotent and never overwrites phone edits', async () => {
  const f = fixture();
  assert.equal(await f.store.importIncident(record('w1')), 'imported');
  await f.store.save({...draft(), account:'Edited on phone'}, 'w1');
  assert.equal(await f.store.importIncident(record('w1')), 'duplicate');
  const [r] = await f.records(); assert.equal(r.account, 'Edited on phone'); assert.match(reportText(r), /Captured on: Apple Watch/);
});
test('repeated Watch delivery cannot restore a deleted incident, even after restart', async () => {
  const f = fixture(); await f.store.importIncident(record('w1')); await f.store.remove('w1');
  assert.equal(await fixture({disk: f.disk}).store.importIncident(record('w1')), 'deleted');
  assert.deepEqual(await f.records(), []);
});
test('failed or invalid Watch import rejects so it is not acknowledged', async () => {
  const f = fixture(); f.broken.write = () => true;
  await assert.rejects(f.store.importIncident(record('w1'))); delete f.broken.write;
  await assert.rejects(f.store.importIncident(record('w1', {account: ' '}))); await assert.rejects(f.store.importIncident(record('w1', {createdAt: 'today'})));
  assert.equal(await f.store.importIncident(record('w1')), 'imported');
});
test('only a lost key offers a reset', () => {
  for (const code of ['VAULT_UNAVAILABLE', 'VAULT_LOCKED', 'VAULT_IO', 'VAULT_KEYCHAIN', undefined]) assert.equal(vaultProblem({code}).canReset, false);
  assert.equal(vaultProblem({code: 'VAULT_KEY_MISSING'}).canReset, true);
  assert.match(saveProblem({code: 'VAULT_FULL'}), /draft is still here/);
});
test('stored lists reject unknown versions and duplicate IDs', () => {
  assert.throws(() => decodeRecords('{"version":2,"records":[]}'));
  assert.throws(() => decodeRecords(old(record('a'), record('a'))));
});
