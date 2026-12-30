import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchHpoSuggestions, localHpoSuggestionId } from '../src/script/model/hpoSuggestions.ts';

const reply = docs => ({ response: { docs } });
const imported = { obo_id: 'MPATH:90', short_form: 'MPATH_90', ontology_prefix: 'HP', label: 'aneurysm' };

test('HPO search requests local classes and rejects imported terms even with ontology_prefix HP', async () => {
  const results = await fetchHpoSuggestions('aneurysm', async url => {
    const params = new URL(url).searchParams;
    assert.equal(params.get('q'), 'aneurysm');
    assert.equal(params.get('ontology'), 'hp');
    assert.equal(params.get('local'), 'true');
    assert.equal(params.get('type'), 'class');
    return reply([imported, { obo_id: 'HP:0004942', label: 'Aortic aneurysm' },
      { short_form: 'HP_0002617', label: 'Vascular dilatation' }]);
  });
  assert.deepEqual(results.map(item => item.id), ['HP:0004942', 'HP:0002617']);
});

test('no HPO suggestion is fabricated for foreign codes, malformed IDs or missing labels', async () => {
  const results = await fetchHpoSuggestions('aneurysm', async () => reply([
    imported, { ...imported, short_form: 'HP_0004942' }, { ...imported, obo_id: 'HP:90' },
    { ...imported, obo_id: 'HP:00049420' }, { ...imported, obo_id: ['HP:0004942'] },
    { obo_id: 'HP:0004942', label: ' ' }, null
  ]));
  assert.deepEqual(results, []);
});

test('local HPO suggestions exclude legacy foreign IDs while retaining text and canonical HPO IDs', () => {
  for (const key of ['MPATH_C_90', 'MPATH:90', 'MPATH_90', 'HP_C_90']) {
    assert.equal(localHpoSuggestionId(key), null);
  }
  assert.equal(localHpoSuggestionId('HP_C_0004942'), 'HP:0004942');
  assert.equal(localHpoSuggestionId('aneurisma__cerebral'), 'aneurisma__cerebral');
});
