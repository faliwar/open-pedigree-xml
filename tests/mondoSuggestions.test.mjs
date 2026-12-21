import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchMondoSuggestions, rankMondoSuggestions } from '../src/script/model/mondoSuggestions.ts';

const misleading = { obo_id: 'HP:0002076', label: 'Migraine', ontology_prefix: 'MONDO' };
const exact = { obo_id: 'MONDO:0005277', label: 'migraine disorder', synonym: ['migraine'] };
const subtype = { short_form: 'MONDO_0043219', label: 'migraine with brainstem aura' };
const reply = docs => ({ response: { docs } });

test('exact MONDO synonyms outrank local text and imported HPO records are rejected', async () => {
  const remote = await fetchMondoSuggestions('Migraine', async (url) => {
    const params = new URL(url).searchParams;
    assert.equal(params.get('q'), 'Migraine');
    return reply(params.get('exact') ? [misleading, exact] : [misleading, subtype, exact]);
  });
  assert.ok(remote.every(item => item.id.startsWith('MONDO:')));
  const local = [{ id: 'Migraine', value: 'Migraine', info: 'Local text' }];
  const menu = rankMondoSuggestions(local, remote, 'Migraine', 5);
  assert.deepEqual(menu.map(x => x.id), ['MONDO:0005277', 'Migraine', 'MONDO:0043219']);
  assert.equal(menu[0].info, 'MONDO:0005277');
  assert.equal(rankMondoSuggestions([{ id:'MONDO__0005277', value: 'migraine disorder' }], remote, 'Migraine', 5)
    .filter(x => /0005277$/.test(x.id)).length, 1);
});

test('MONDO code lookups and partial results still work if exact search is unavailable', async () => {
  let calls = 0;
  const direct = await fetchMondoSuggestions('MONDO:0005277', async (url) => {
    calls++;
    assert.equal(new URL(url).searchParams.get('q'), 'MONDO:0005277');
    return reply([exact]);
  });
  assert.equal(calls, 1);
  assert.equal(direct[0].id, 'MONDO:0005277');

  const broad = await fetchMondoSuggestions('Migraine', async (url) => {
    if (new URL(url).searchParams.has('exact')) throw Error('Synthetic outage');
    return reply([misleading, subtype]);
  });
  assert.deepEqual(broad.map(x => x.id), ['MONDO:0043219']);
});

test('failed exact and broad MONDO queries report the broad error', async () => {
  const broadError = new Error('Synthetic broad error');
  const exactError = new Error('Synthetic exact error');
  await assert.rejects(fetchMondoSuggestions('Migraine', async (url) => {
    throw new URL(url).searchParams.has('exact') ? exactError : broadError;
  }), error => error === broadError);
});
