const test = require('node:test');
const assert = require('node:assert/strict');
const {createPrivateStorage, parseList} = require('../src/storage/privateStorage.ts');
const K = '@smartprobono_safety_events', NAME = 'smartprobono_safety_events';
const fail = code => { throw Object.assign(Error(code), {code}); };
function fixture(old = {}, disk = {sealed: new Map(), old: new Map(Object.entries(old))}) {
  const broken = {};
  const op = (name, work) => async (...a) => { if (broken[name]?.(...a)) fail(broken[name].code ?? 'VAULT_IO'); return work(...a); };
  const vault = {
    names: op('names', () => [...disk.sealed.keys()]),
    read: op('read', (c, n) => { const v = disk.sealed.get(n); if (v === null) fail('VAULT_CORRUPT'); return {name: n, text: v, recovered: false}; }),
    write: op('write', (c, n, t) => { assert.equal(c, 'personal'); assert.match(n, /^[\w-]{1,100}$/); disk.sealed.set(n, t); }),
    remove: op('remove', (c, n) => { disk.sealed.delete(n); }),
  };
  const legacy = {getItem: op('oldGet', k => disk.old.get(k) ?? null), removeItem: op('oldRemove', k => { disk.old.delete(k); })};
  return {s: createPrivateStorage(vault, legacy), disk, broken};
}
test('seals older plaintext on first read, then deletes it', async () => {
  const f = fixture({[K]: '[1]'});
  assert.equal(await f.s.getItem(K), '[1]');
  assert.equal(f.disk.old.size, 0); assert.equal(f.disk.sealed.get(NAME), '[1]');
});
test('migration interrupted at any step loses nothing', async () => {
  for (let stop = 0; stop < 8; stop++) {
    const f = fixture({[K]: '[1]'}); let n = 0;
    for (const o of ['names', 'read', 'write', 'oldGet', 'oldRemove']) f.broken[o] = () => n++ >= stop;
    await f.s.getItem(K).catch(() => {});
    assert.equal(await fixture({}, f.disk).s.getItem(K), '[1]', 'step ' + stop);
    assert.equal(f.disk.old.size, 0);
  }
});
test('a write waits for migration and cannot be undone by old plaintext', async () => {
  const f = fixture({[K]: '[1]'}); f.broken.oldRemove = () => true;
  await assert.rejects(f.s.setItem(K, '[2]')); delete f.broken.oldRemove;
  await f.s.setItem(K, '[2]');
  assert.equal(await fixture({}, f.disk).s.getItem(K), '[2]');
  await f.s.removeItem(K); assert.equal(await fixture({}, f.disk).s.getItem(K), null);
});
test('a failed read rejects and never overwrites saved data', async () => {
  const f = fixture(); await f.s.setItem(K, '["keep"]'); f.broken.read = () => true;
  await assert.rejects(f.s.update(K, () => '[]')); await assert.rejects(f.s.getItem(K));
  assert.equal(f.disk.sealed.get(NAME), '["keep"]');
});
test('unreadable contents reject instead of becoming an empty list', async () => {
  const f = fixture({[K]: '{broken'});
  await assert.rejects(f.s.update(K, raw => JSON.stringify(parseList(raw))));
  assert.equal(f.disk.sealed.get(NAME), '{broken');
  assert.throws(() => parseList('{}')); assert.deepEqual(parseList(null), []);
});
test('concurrent updates all survive', async () => {
  const f = fixture();
  await Promise.all([1, 2, 3].map(n => f.s.update(K, raw => JSON.stringify([...parseList(raw), n]))));
  assert.equal(await f.s.getItem(K), '[1,2,3]');
});
test('no encryption means no save, and plaintext stays where it was', async () => {
  const f = fixture({[K]: '[1]'});
  for (const o of ['names', 'read', 'write', 'remove']) f.broken[o] = Object.assign(() => true, {code: 'VAULT_UNAVAILABLE'});
  await assert.rejects(f.s.setItem(K, '[2]'), {code: 'VAULT_UNAVAILABLE'}); await assert.rejects(f.s.getItem(K));
  assert.equal(f.disk.old.get(K), '[1]'); assert.equal(f.disk.sealed.size, 0);
});
test('inspection reports lasting damage only, and removal allows a fresh start', async () => {
  const f = fixture({[K]: 'nope'}); f.disk.sealed.set('b', null);
  assert.deepEqual(await f.s.inspect([K, '@b', '@c'], (k, v) => v.startsWith('[')), [K, '@b']);
  f.broken.read = () => true; await assert.rejects(f.s.inspect([K], () => true)); delete f.broken.read;
  await f.s.removeItem('@b'); await f.s.setItem('@b', '[]'); assert.equal(await f.s.getItem('@b'), '[]');
});
test('reset clears sealed data but keeps and seals plaintext not yet migrated', async () => {
  const f = fixture({'@c': 'late'}); await f.s.setItem(K, '[1]');
  await f.s.reset(async () => f.disk.sealed.clear());
  assert.equal(await f.s.getItem(K), null); assert.equal(await f.s.getItem('@c'), 'late');
});
