const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parseCapture, toIncident, clock } = require('../src/features/watch/contract.ts');
const { createImporter } = require('../src/features/watch/importer.ts');

const root = path.join(__dirname, '..');
const shared = fs.readFileSync(path.join(root, 'watch-tests/contract.json'), 'utf8');
const id = '6f1c2a34-5b6d-4e7f-8a90-b1c2d3e4f506';
const raw = (extra = {}) => JSON.stringify({ v: 1, id, kind: 'other', capturedAt: '2026-12-31T18:14:31.250Z', timeZone: 'UTC', note: '', ...extra });

test('reads the same contract file the Watch is tested against', () => {
  const incident = toIncident(parseCapture(shared));
  assert.equal(incident.id, 'watch-' + id);
  assert.equal(incident.type, 'accident');
  assert.equal(incident.createdAt, '2026-12-31T18:14:31.250Z');
  assert.match(incident.when, /Dec 31, 2026.*1:14:31.*EST \(Apple Watch clock\)/);
  assert.equal(incident.where, '41.50000, -71.25000 (within 13 m, Apple Watch)');
  assert.equal(incident.account, 'Gray sedan. “Quoted” & 🚗\n\n[Added by PocketBuddy: Voice recording made on Apple Watch (1:24).]');
});
test('an empty capture gets neutral, attributed text and no invented location', () => {
  const incident = toIncident(parseCapture(raw()));
  assert.equal(incident.account, '[Added by PocketBuddy: Moment marked on Apple Watch. No note was entered.]');
  assert.equal(incident.where, '');
});
test('rejects malformed Watch records', () => {
  for (const bad of ['{', '[]', raw({ v: 2 }), raw({ id: '../x' }), raw({ kind: '__proto__' }), raw({ capturedAt: 'soon' }),
    raw({ place: { latitude: 91, longitude: 0, accuracy: 1 } }), raw({ voice: { seconds: -1 } })]) assert.throws(() => parseCapture(bad));
});
test('formats durations', () => { assert.equal(clock(84.9), '1:24'); assert.equal(clock(3605), '1:00:05'); });

function harness(items, sink) {
  const pending = new Map(items);
  const inbox = { pending: async () => [...pending.values()], complete: async key => { pending.delete(key); } };
  return { pending, inbox, run: createImporter(inbox, () => sink) };
}
test('imports once, then clears the inbox', async () => {
  const seen = [];
  const h = harness([[id, raw()]], { importIncident: async i => { seen.push(i.id); return 'imported'; } });
  const [a, b] = await Promise.all([h.run(), h.run()]);
  assert.deepEqual(a, { imported: 1, waiting: 0 }); assert.equal(a, b);
  assert.deepEqual(seen, ['watch-' + id]); assert.equal(h.pending.size, 0);
});
test('duplicate and deleted records are cleared without counting as new', async () => {
  for (const result of ['duplicate', 'deleted']) {
    const h = harness([[id, raw()]], { importIncident: async () => result });
    assert.deepEqual(await h.run(), { imported: 0, waiting: 0 }); assert.equal(h.pending.size, 0);
  }
});
test('a locked or missing store keeps the record for later', async () => {
  let locked = true;
  const h = harness([[id, raw()]], { importIncident: async () => { if (locked) throw Error('locked'); return 'imported'; } });
  assert.deepEqual(await h.run(), { imported: 0, waiting: 1 }); assert.equal(h.pending.size, 1);
  locked = false; assert.deepEqual(await h.run(), { imported: 1, waiting: 0 });
  const none = harness([[id, raw()]], null);
  assert.deepEqual(await none.run(), { imported: 0, waiting: 1 }); assert.equal(none.pending.size, 1);
});
test('one unreadable record does not block the others or get discarded', async () => {
  const h = harness([['bad', '{'], [id, raw()]], { importIncident: async () => 'imported' });
  assert.deepEqual(await h.run(), { imported: 1, waiting: 1 }); assert.deepEqual([...h.pending.keys()], ['bad']);
});

test('Watch config stays aligned with the iPhone app', () => {
  const app = require('../app.json').expo;
  assert.ok(app.plugins.includes('@bacons/apple-targets'));
  for (const target of ['watch', 'watch-widget']) {
    const plist = fs.readFileSync(path.join(root, 'targets', target, 'Info.plist'), 'utf8');
    // App Store validation requires the same marketing version in every bundle.
    assert.match(plist, new RegExp(`CFBundleShortVersionString</key>\\s*<string>${app.version.replaceAll('.', '\\.')}<`));
  }
  const watch = require('../targets/watch/expo-target.config.js')(), widget = require('../targets/watch-widget/expo-target.config.js')();
  assert.ok(widget.bundleIdentifier.startsWith(watch.bundleIdentifier + '.'));
});
