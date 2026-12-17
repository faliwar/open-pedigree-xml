import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPhenotypeChecklist, fetchPhenotypeChecklist, phenotypeStatus } from '../src/script/model/phenotypeChecklist.ts';

const mondo = 'MONDO:0018150';
const anemia = 'HP:0001903';
const row = (id, label, overrides) => ({
  subject: mondo, predicate: 'biolink:has_phenotype', object: id, object_label: label, negated: false, ...overrides
});

test('fetches and deduplicates only direct positive HPO associations with the chosen public MONDO code', async () => {
  const pages = [
    [row(anemia, 'Anemia'), row(anemia, 'Anemia'), row('HP:0001873', 'Thrombocytopenia', { negated: true }),
      row('HP:0001250', 'Seizure', { subject: 'MONDO:0009267' }),
      row('HP:0001945', 'Fever', { predicate: 'biolink:associated_with' }),
      row('MONDO:0009267', 'Not an HPO')],
    [row('HP:0001744', 'Splenomegaly')]
  ];
  let i = 0;
  const controller = new AbortController();
  const received = await fetchPhenotypeChecklist(mondo, async (url, options) => {
    const path = new URL(url);
    assert.equal(path.origin, 'https://api.monarchinitiative.org');
    assert.equal(path.searchParams.get('subject'), mondo);
    assert.equal(path.searchParams.get('direct'), 'true');
    assert.equal(Number(path.searchParams.get('offset')), i ? pages[0].length : 0);
    assert.equal(options.credentials, 'omit');
    assert.equal(options.referrerPolicy, 'no-referrer');
    assert.equal(options.signal, controller.signal);
    return Response.json({ total: 7, items: pages[i++] });
  }, controller.signal);
  assert.equal(i, 2);
  assert.deepEqual(received, { terms: [{ id: anemia, label: 'Anemia' }, { id: 'HP:0001744', label: 'Splenomegaly' }], truncated: false });
});

test('distinguishes missing annotations, incomplete results and failed lookups', async () => {
  const blank = total => async () => Response.json({ total, items: [] });
  assert.deepEqual(await fetchPhenotypeChecklist(mondo, blank(0)), { terms: [], truncated: false });
  assert.deepEqual(await fetchPhenotypeChecklist(mondo, blank(100)), { terms: [], truncated: true });
  await assert.rejects(fetchPhenotypeChecklist('Gaucher', () => assert.fail('must not fetch')), /Invalid MONDO/);
  await assert.rejects(fetchPhenotypeChecklist(mondo, async () => new Response(null, { status: 503 })), /request failed/);
  await assert.rejects(fetchPhenotypeChecklist(mondo, async () => Response.json({ wrong: true })), /Invalid Monarch response/);
});

test('reads normalized coded statuses but never assumes a free-text finding equals a code', () => {
  assert.equal(phenotypeStatus(anemia, ['HP__0001903'], []), 'present');
  assert.equal(phenotypeStatus(anemia, [], ['HP_0001903']), 'absent');
  assert.equal(phenotypeStatus(anemia, ['Anemia'], []), 'unreviewed');
  assert.equal(phenotypeStatus(anemia, ['HP__0001903'], [anemia]), 'conflict');
});

test('applies only explicit changes, including moving terms and clearing a prior assessment', () => {
  const present = ['HP__0001903', 'Local symptom', 'HP:0001250'];
  const absent = ['HP_0001744', 'HP__0001873'];
  const edits = new Map([[anemia, 'absent'], ['HP:0001744', 'present'], ['HP:0001873', 'unreviewed']]);
  assert.deepEqual(applyPhenotypeChecklist(present, absent, edits), {
    present: ['Local symptom', 'HP:0001250', 'HP:0001744'],
    absent: [anemia]
  });
  assert.equal(present.length, 3);
  assert.equal(absent.length, 2);
});
