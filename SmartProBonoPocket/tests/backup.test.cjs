const test = require('node:test');
const assert = require('node:assert/strict');
const {createBackup, decodeBackup, encodeBackup, describeBackup, describeResult, passwordProblem, backupProblem} = require('../src/features/backup/backup.ts');
const {createIncidentStore} = require('../src/features/incidents/store.ts');
const {createPrivateStorage} = require('../src/storage/privateStorage.ts');
const fail = code => { throw Object.assign(Error(code), {code}); };
const KEYS = {contact: 'contact', additionalContacts: 'more', medicalNotes: 'medical', kidSchedule: 'kid', events: 'events'};
const DAMAGED = null;
/** A phone running the real incident store and private storage over one in-memory vault. */
function phone() {
  const files = new Map(), broken = {};
  const path = (c, n) => c + '/' + n;
  const names = async c => [...files.keys()].filter(k => k.startsWith(c + '/')).map(k => k.slice(c.length + 1)).sort();
  const vault = {
    status: async () => 'present', names, destroy: async () => files.clear(),
    write: async (c, n, t) => { if (broken.write?.(c, n)) fail('VAULT_IO'); files.set(path(c, n), t); },
    read: async (c, n) => { if (broken.read?.(c, n)) fail('VAULT_IO'); if (!files.has(path(c, n))) fail('VAULT_NOT_FOUND'); const text = files.get(path(c, n)); if (text === DAMAGED) fail('VAULT_CORRUPT'); return {name: n, text, recovered: false}; },
    readAll: async c => (await names(c)).map(n => broken.read?.(c, n) ? {name: n, error: 'VAULT_IO', recovered: false} : files.get(path(c, n)) === DAMAGED ? {name: n, error: 'VAULT_CORRUPT', recovered: false} : {name: n, text: files.get(path(c, n)), recovered: false}),
    remove: async (c, n) => { files.delete(path(c, n)); },
  };
  const none = {getItem: async () => null, removeItem: async () => {}};
  const notes = createIncidentStore(vault, none), storage = createPrivateStorage(vault, none);
  return {files, broken, notes, storage, backup: createBackup(notes, storage, KEYS, 3, () => new Date('2026-12-31T12:00:00Z'))};
}
const note = (id, account = 'What I saw', updatedAt = '2026-12-02T10:00:00.000Z') => ({type: 'accident', when: '', where: '', account, followUp: '', id, createdAt: '2026-12-01T10:00:00.000Z', updatedAt});
const event = (id, day, extra = {}) => ({id, scenario: 'other', timestamp: `2026-12-${day}T10:00:00.000Z`, status: 'completed', ...extra});
async function full() {
  const p = phone();
  await p.notes.restore([note('a'), note('b')]);
  await p.storage.setItem('contact', '{"name":"Ana","phone":"5550100"}');
  await p.storage.setItem('more', '[{"name":"Bo","phone":"5550101"}]');
  await p.storage.setItem('medical', 'Penicillin');
  await p.storage.setItem('kid', '{"enabled":true,"weekDays":[1],"hour":8,"minute":0}');
  await p.storage.setItem('events', JSON.stringify([event('e2', 20, {recordingUri: 'file:///gone.m4a'}), event('e1', 10)]));
  return p;
}
const travel = async p => decodeBackup(encodeBackup((await p.backup.collect()).data));

test('a backup restores everything to a new phone, without links to recordings', async () => {
  const old = await full(), fresh = phone();
  const {data, missing} = await old.backup.collect();
  assert.deepEqual(missing, []);
  assert.doesNotMatch(encodeBackup(data), /gone\.m4a/);
  const result = await fresh.backup.restore(decodeBackup(encodeBackup(data)));
  assert.deepEqual(result, {notesAdded: 2, notesUpdated: 0, sessionsAdded: 2, sessionsSkipped: 0, restored: ['contact', 'additionalContacts', 'medicalNotes', 'kidSchedule'], kept: []});
  assert.deepEqual((await fresh.notes.list()).records, (await old.notes.list()).records);
  for (const key of ['contact', 'more', 'medical', 'kid']) assert.equal(await fresh.storage.getItem(key), await old.storage.getItem(key));
  assert.deepEqual(JSON.parse(await fresh.storage.getItem('events')).map(e => e.id), ['e2', 'e1']);
  assert.match(JSON.parse(await old.storage.getItem('events'))[0].recordingUri, /gone/);
});
test('restoring twice changes nothing the second time', async () => {
  const data = await travel(await full()), p = phone();
  await p.backup.restore(data); const before = new Map(p.files);
  const again = await p.backup.restore(data);
  assert.deepEqual(p.files, before);
  assert.match(describeResult(again), /already on this iPhone/);
});
test('never replaces current contacts, medical notes or newer incident notes', async () => {
  const data = await travel(await full()), p = phone();
  await p.storage.setItem('contact', '{"name":"New","phone":"5550999"}'); await p.storage.setItem('medical', 'None');
  await p.notes.restore([note('a', 'Edited later', '2026-12-05T10:00:00.000Z'), note('b', 'Older', '2026-12-01T10:00:00.000Z')]);
  const r = await p.backup.restore(data);
  assert.match(await p.storage.getItem('contact'), /5550999/); assert.equal(await p.storage.getItem('medical'), 'None');
  assert.deepEqual(r.kept, ['contact', 'medicalNotes']); assert.equal(r.notesUpdated, 1);
  const saved = Object.fromEntries((await p.notes.list()).records.map(x => [x.id, x.account]));
  assert.deepEqual(saved, {a: 'Edited later', b: 'What I saw'});
});
test('replaces damaged data', async () => {
  const data = await travel(await full()), p = await full();
  for (const f of ['personal/contact', 'personal/events', 'incidents/a']) p.files.set(f, DAMAGED);
  const r = await p.backup.restore(data);
  assert.deepEqual(r.restored, ['contact']); assert.equal(r.notesAdded, 1); assert.equal(r.sessionsAdded, 2);
  assert.match(await p.storage.getItem('contact'), /5550100/);
});
test('history keeps every session on the phone and reports what did not fit', async () => {
  const data = await travel(await full()), p = phone();
  await p.storage.setItem('events', JSON.stringify([event('n1', '05', {recordingUri: 'file:///kept.m4a'}), event('n2', '04')]));
  const r = await p.backup.restore(data);
  const saved = JSON.parse(await p.storage.getItem('events'));
  assert.deepEqual(saved.map(e => e.id), ['e2', 'n1', 'n2']); assert.match(saved[1].recordingUri, /kept/);
  assert.equal(r.sessionsSkipped, 1); assert.match(describeResult(r), /1 older session did not fit/);
});
test('damaged data is named, and data that may open later stops the backup', async () => {
  const p = await full(); p.files.set('incidents/a', DAMAGED); p.files.set('personal/medical', DAMAGED);
  const {data, missing} = await p.backup.collect();
  assert.deepEqual(missing, ['1 damaged incident note', 'medical notes']); assert.equal(data.incidents.length, 1);
  p.broken.read = (c, n) => n === 'b'; await assert.rejects(p.backup.collect());
  p.broken.read = (c, n) => n === 'contact'; await assert.rejects(p.backup.collect());
});
test('an interrupted restore can be run again from any step', async () => {
  const data = await travel(await full());
  for (let stop = 0; stop < 7; stop++) {
    const p = phone(); let n = 0; p.broken.write = () => n++ === stop;
    await assert.rejects(p.backup.restore(data), 'step ' + stop); delete p.broken.write;
    await p.backup.restore(data);
    assert.equal((await p.notes.list()).records.length, 2); assert.match(await p.storage.getItem('contact'), /Ana/);
    assert.equal(JSON.parse(await p.storage.getItem('events')).length, 2);
  }
});
test('too many notes is refused before anything is written', async () => {
  const p = phone(); await p.notes.restore(Array.from({length: 199}, (_, i) => note('n' + i)));
  const before = p.files.size;
  await assert.rejects(p.backup.restore(await travel(await full())), {code: 'VAULT_FULL'});
  assert.equal(p.files.size, before);
});
test('unknown or hostile contents are refused as a whole', async () => {
  const good = JSON.parse(encodeBackup((await (await full()).backup.collect()).data));
  for (const bad of [{version: 2}, {createdAt: 'x'}, {incidents: [note('../x')]}, {incidents: [note('a'), note('a')]}, {incidents: 'x'}, {contact: {name: 'x'}}, {events: [{}]}, {medicalNotes: 5}, {kidSchedule: []}])
    assert.throws(() => decodeBackup(JSON.stringify({...good, ...bad})), {code: 'BACKUP_UNSUPPORTED'}, JSON.stringify(bad));
  for (const text of ['', 'null', '[]', '{}']) assert.throws(() => decodeBackup(text), {code: 'BACKUP_UNSUPPORTED'});
});
test('passwords and messages', async () => {
  assert.match(passwordProblem('short', 'short'), /at least 10/); assert.match(passwordProblem('long enough 1', 'long enough 2'), /different/);
  assert.equal(passwordProblem('long enough 1', 'long enough 1'), null);
  assert.match(backupProblem({code: 'BACKUP_PASSWORD'}, 'x'), /password/); assert.equal(backupProblem(Error(), 'x'), 'x');
  assert.equal(describeBackup(await travel(await full())), '2 incident notes, 2 contacts, 2 past sessions, medical notes, kid schedule.');
});
