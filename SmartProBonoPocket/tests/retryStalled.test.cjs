const test = require('node:test');
const assert = require('node:assert/strict');
const load = () => import('../src/features/timeline/retryStalled.ts');
const later = (ms, value) => new Promise(resolve => setTimeout(resolve, ms, value));

test('a stalled attempt is started again and its late result is discarded', async () => {
  const { retryStalled } = await load();
  const discarded = [];
  let runs = 0;
  const result = await retryStalled(() => (++runs === 1 ? later(60, 'late') : later(1, 'second')), late => discarded.push(late), 20);
  assert.equal(result, 'second');
  await later(80);
  assert.deepEqual(discarded, ['late']);
});
test('two stalls and real errors both reject', async () => {
  const { retryStalled } = await load();
  let runs = 0;
  await assert.rejects(retryStalled(() => { runs++; return new Promise(() => {}); }, () => {}, 10), /Stalled/);
  assert.equal(runs, 2);
  runs = 0;
  await assert.rejects(retryStalled(async () => { runs++; throw new Error('disk'); }, () => {}, 10), /disk/);
  assert.equal(runs, 1);
});
