const test = require('node:test');
const assert = require('node:assert/strict');
const load = () => import('../src/utils/within.ts');

test('a location that never arrives cannot hold up a session', async () => {
  const { within } = await load();
  assert.equal(await within(new Promise(() => {}), 10), null);
  assert.equal(await within(Promise.reject(new Error('no signal')), 1000), null);
  assert.equal(await within(Promise.resolve('here'), 1000), 'here');
});

test('a message without a location says so', async () => {
  const { locationLine } = await import('../src/utils/locationLine.ts');
  assert.equal(locationLine('https://maps.google.com/?q=1,2'), 'My location: https://maps.google.com/?q=1,2.');
  assert.equal(locationLine(undefined), 'My location is not available right now.');
});
