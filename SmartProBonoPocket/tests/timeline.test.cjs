const test = require('node:test');
const assert = require('node:assert/strict');
const model = import('../src/features/timeline/model.ts');
const report = import('../src/features/timeline/report.ts');
const paths = import('../src/utils/recordingPath.ts');

const note = (id, at, extra = {}) => ({ id, type: 'accident', when: 'around noon', where: 'Main St', account: 'Two cars stopped.', followUp: '', createdAt: at, updatedAt: at, ...extra });
const session = (id, at, extra = {}) => ({ id, scenario: 'other', timestamp: at, status: 'completed', ...extra });
const route = [{ t: '2026-12-30T10:00:00.000Z', lat: 41.123456, lng: -71.654321, accuracy: 8.4 }, { t: '2026-12-30T10:10:00.000Z', lat: 41.2, lng: -71.7 }];
const options = { includeLocations: false, generatedAt: new Date('2026-12-31T12:00:00.000Z'), timeZone: 'UTC', locale: 'en-US' };

test('timeline merges notes and sessions newest first by saved time', async () => {
  const { buildTimeline } = await model;
  const items = buildTimeline([note('a', '2026-12-01T10:00:00.000Z'), note('b', '2026-12-31T10:00:00.000Z')], [session('s', '2026-12-15T10:00:00.000Z')]);
  assert.deepEqual(items.map(i => i.key), ['note:b', 'session:s', 'note:a']);
});
test('typed event times never affect the order or the date shown', async () => {
  const { buildTimeline } = await model;
  const [first] = buildTimeline([note('a', '2026-12-31T10:00:00.000Z', { when: 'January 1, 1999' }), note('b', '2026-12-01T10:00:00.000Z', { when: 'tomorrow' })], []);
  assert.equal(first.key, 'note:a');
  assert.equal(first.at, '2026-12-31T10:00:00.000Z');
});
test('an unreadable date goes last and is reported as not recorded', async () => {
  const { buildTimeline, groupByDay, timeOf } = await model;
  const items = buildTimeline([note('a', '2026-12-01T10:00:00.000Z')], [session('x', 'garbage'), session('y', 'garbage')]);
  assert.deepEqual(items.map(i => i.key), ['note:a', 'session:x', 'session:y']);
  assert.equal(groupByDay(items).at(-1).label, 'Date not recorded');
  assert.equal(timeOf(items[1].at), 'Time not recorded');
});
test('days are grouped by local date, with the year only when it differs', async () => {
  const { buildTimeline, groupByDay } = await model;
  const now = new Date(2026, 11, 31, 9);
  const at = (...parts) => new Date(...parts).toISOString();
  const items = buildTimeline([note('a', at(2026, 11, 31, 0, 1)), note('b', at(2026, 11, 30, 23, 59)), note('c', at(2026, 5, 2, 8)), note('d', at(2025, 5, 2, 8))], []);
  assert.deepEqual(groupByDay(items, now, 'en-US').map(d => d.label), ['Today', 'Yesterday', 'Tuesday, June 2', 'Monday, June 2, 2025']);
});
test('excerpts shorten only for display and keep emoji whole', async () => {
  const { noteExcerpt } = await model;
  assert.equal(noteExcerpt(note('a', '', { account: '\n  First line \nsecond' })), 'First line');
  assert.equal(noteExcerpt(note('a', '', { account: '👩‍🚒'.repeat(1) + 'x'.repeat(5) }), 4).endsWith('…'), true);
  assert.equal([...noteExcerpt(note('a', '', { account: 'y'.repeat(500) }))].length, 90);
});
test('the report escapes record text and keeps it unchanged otherwise', async () => {
  const { reportHtml } = await report;
  const { buildTimeline } = await model;
  const account = '<script>alert("x")</script> & \'quoted\'\nline two';
  const html = reportHtml(buildTimeline([note('a', '2026-12-01T10:00:00.000Z', { account, where: '<img src=http://x>' })], []), options);
  assert.ok(html.includes('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;quoted&#39;\nline two'));
  assert.ok(!/<script|<img/.test(html));
  assert.ok(html.includes('Not entered'));
});
test('the report names the source of every field', async () => {
  const { reportHtml } = await report;
  const { buildTimeline } = await model;
  const html = reportHtml(buildTimeline([note('a', '2026-12-01T10:00:00.000Z', { origin: 'watch' })], [session('s', '2026-12-02T10:00:00.000Z', { label: 'Walk <home>' })]), options);
  assert.match(html, /What happened<span class="yours">You wrote/);
  assert.match(html, /Note created<span class="device">Device/);
  assert.match(html, /Name<span class="yours">You wrote<\/span><\/th><td>Walk &lt;home&gt;/);
  assert.match(html, /Apple Watch/);
  assert.equal((html.match(/<th>/g) || []).length, (html.match(/<span class="(yours|device)">/g) || []).length);
});
test('locations are left out unless asked for, and the report says so', async () => {
  const { reportHtml } = await report;
  const { buildTimeline } = await model;
  const items = buildTimeline([], [session('s', '2026-12-30T10:15:00.000Z', { route, locationLink: 'https://maps.apple.com/?q=41.123456,-71.654321' })]);
  const without = reportHtml(items, options);
  assert.ok(!without.includes('41.1') && !without.includes('71.6'));
  assert.ok(without.includes('Left out of this export'));
  const included = reportHtml(items, { ...options, includeLocations: true });
  assert.ok(included.includes('41.12346, -71.65432 (within 8 m)') && included.includes('maps.apple.com'));
});
test('the report runs oldest first with undated records last', async () => {
  const { reportHtml } = await report;
  const { buildTimeline } = await model;
  const html = reportHtml(buildTimeline([note('n', '2026-12-02T10:00:00.000Z')], [session('o', '2026-12-01T10:00:00.000Z', { label: 'Oldest' }), session('u', 'bad', { label: 'Undated' })]), options);
  assert.deepEqual([...html.matchAll(/<h2>(.*?)<\/h2>/g)].map(m => m[1]), ['1. Oldest', '2. Accident', '3. Undated']);
});
test('recordings are found again after an update moves the app container', async () => {
  const { currentRecordingUri } = await paths;
  const now = 'file:///var/mobile/Containers/Data/Application/NEW/Documents/';
  assert.equal(currentRecordingUri('file:///var/mobile/Containers/Data/Application/OLD/Documents/recording_17.m4a', now), now + 'recording_17.m4a');
  assert.equal(currentRecordingUri(now + 'recording_17.mp4', now), now + 'recording_17.mp4');
  for (const other of ['file:///tmp/recording_17.m4a', 'file:///x/Documents/other.m4a', 'file:///x/Documents/a/recording_1.m4a']) assert.equal(currentRecordingUri(other, now), other);
  assert.equal(currentRecordingUri('file:///OLD/Documents/recording_17.m4a', null), 'file:///OLD/Documents/recording_17.m4a');
});
