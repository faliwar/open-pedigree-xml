import assert from 'node:assert/strict';
import test from 'node:test';
import { buildFamilySummary } from '../src/script/model/familySummary.js';
import { makeGraph, P } from './helpers.mjs';

test('the requested summary language controls ancestry labels independently of the interface', t => {
  const { document, editor } = globalThis;
  t.after(() => Object.assign(globalThis, { document, editor }));
  const graph = makeGraph({ 1: P('M'), 2: P('F'), 3: P('F', 1, 2) });
  graph.getProbandId = () => 3;
  const nodes = [1, 2, 3].map(id => ({
    getX: () => id * 100,
    getY: () => id === 3 ? 200 : 100,
    getGender: () => graph.getGender(id),
    getFirstName: () => id === 3 ? 'Consultand' : '',
    getAncestry: () => id === 2 ? [] : ['Ashkenazi Jewish', 'Left'],
    getComments: () => id === 3 ? 'Positive test' : '',
    getGeneticTests: () => id === 3 ? [
      { gene: 'GBA1', variant: 'RecNciI', classification: 'P' },
      { gene: 'A$&B', classification: 'DECLINED' },
      { method: 'Panel $&', testType: 'cytogenetics', classification: 'DECLINED' }
    ] : []
  }));
  globalThis.editor = { getGraph: () => graph, getNode: id => nodes[id - 1] };
  for (const lang of ['pt-BR', 'en']) {
    globalThis.document = { documentElement: { getAttribute: () => lang === 'en' ? 'pt-BR' : 'en' } };
    const text = buildFamilySummary({ lang, includeName: true, includeProband: true });
    const ancestry = lang === 'en' ? 'Ashkenazi Jewish' : 'Judaica asquenaze';
    assert.ok(text.includes('Consultand, ' + ancestry + ', Left'));
    assert.ok(text.includes((lang === 'en' ? 'father ' : 'pai ') + ancestry + ', Left'));
    for (const literal of ['Positive test', 'GBA1 RecNciI', 'A$&B', 'Panel $&']) {
      assert.ok(text.includes(literal), text);
    }
    assert.match(text, lang === 'en' ? /pathogenic/ : /patogênica/);
  }
});
