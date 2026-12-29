import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeGarden, prepareSnapshot, changesBetween, applyChange } from '../src/cloudSync.js';
import { routedFetch } from '../src/cloudTransport.js';

const snapshot = () => prepareSnapshot({
  garden: { version: 2 }, students: [{ id: 'a', name: 'Ученик', grade: '5' }],
  lessons: [], homework: [], payments: [], taxRate: 6,
});

test('a stale device can only delete explicitly removed rows and edit changed fields', () => {
  const prior = snapshot();
  const next = { ...prior, students: [{ ...prior.students[0], grade: '6' }] };
  const changes = changesBetween(prior, next);
  assert.equal(changes.length, 1);
  assert.deepEqual(changes[0].deleted, {});
  const other = { ...prior, students: [{ id: 'a', name: 'Новое имя', grade: '5' }, { id: 'b' }] };
  assert.deepEqual(changes.reduce(applyChange, other).students, [
    { id: 'a', name: 'Новое имя', grade: '6' }, { id: 'b' },
  ]);
  const [remove] = changesBetween(next, { ...next, students: [] });
  assert.deepEqual(remove.deleted, { students: ['a'] });
  assert.deepEqual(applyChange(other, remove).students, [{id: 'b'}]);
});

test('pending purchases survive a stale garden, without duplicate coins or undoing a remote preference', () => {
  const base = snapshot().garden;
  const local = { ...base, rewarded: ['1','2'], rewards: { '1': 20, '2': 15 }, owned: ['flowers'] };
  const cloud = { ...base, owned: ['apple'], hidden: ['apple'], rewarded: ['1','3'], rewards: { '1': 20, '3': 30 } };
  const result = mergeGarden(base, local, cloud);
  assert.deepEqual(result.rewards, { '1':20, '2':15, '3':30 });
  assert.deepEqual(result.owned, ['flowers', 'apple']);
  assert.deepEqual(result.hidden, ['apple']);
  assert.deepEqual(mergeGarden(base, local, result), result);
  assert.deepEqual(prepareSnapshot({ ...snapshot(), garden: cloud }, local).garden, result);
});

test('a broken file can be retried separately from tax, records and garden', () => {
  const before = snapshot();
  const next = { ...before, garden: { ...before.garden, owned: ['flowers'] }, taxRate:'9',
    homework: [{id:'h', attachments:[{path:'uid/file',data:'data:text/plain;base64,QQ=='}]}] };
  const changes = changesBetween(before, next);
  assert.deepEqual(changes.map(item=>item.lane).sort(), ['files','garden','records','tax']);
  assert.deepEqual(changes.reduce(applyChange, before), next);
  assert.deepEqual(changesBetween(next, { ...next }), []);
});

test('API failover preserves POST body, path and headers and remembers the working route', async () => {
  const calls = [];
  const send = routedFetch('https://worker.test/supabase', 'https://direct.test', async (url, init) => {
    calls.push(url);
    if (url.startsWith('https://worker.test')) throw new TypeError('network');
    assert.equal(init.body,'{"value":7}');
    assert.equal(init.headers['Content-Type'], 'application/json');
    return Response.json([]);
  });
  const primary = 'https://worker.test/supabase/rest/v1/settings?select=*';
  const fallback = 'https://direct.test/rest/v1/settings?select=*';
  const options = { method:'POST', body:'{"value":7}', headers:{'Content-Type':'application/json'} };
  await send(primary, options);
  await send(primary, options);
  assert.deepEqual(calls, [primary, fallback, fallback]);
});

test('authorization and validation responses do not trigger duplicate writes', async () => {
  for (const status of [400,401,403,409,429]) {
    let count = 0;
    const send = routedFetch('https://primary.test', 'https://alternate.test', async () => {
      count++;
      return Response.json({}, {status});
    });
    assert.equal((await send('https://primary.test/rest/v1/settings')).status, status);
    assert.equal(count,1);
  }
});
