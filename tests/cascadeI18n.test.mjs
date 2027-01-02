import assert from 'node:assert/strict';
import test from 'node:test';
import { childPed, dialog } from './cascadeMolecularFixture.mjs';
import { P } from './helpers.mjs';
import { t as ui } from '../src/script/i18n.js';

function withLayout(people, options) {
  const { d, graph } = dialog(people, 3, {}, options);
  graph.getProbandId = () => 3;
  for (const id of Object.keys(people)) {
    const node = editor.getNode(id);
    node.getX = () => Number(id) * 100;
    node.getY = () => Number(id) < 3 ? 100 : 200;
    node.getName = () => id === '1' ? 'Consultand' : 'Positive test';
  }
  d._inUse = true;
  return d;
}

test('cascade reports localize the same model without changing risks, ranking or selection', t => {
  let lang = 'en';
  t.mock.method(document.documentElement, 'getAttribute', () => lang);
  const family = { ...childPed, 3: P('M', 1, 2), 4: P('M', 1, 2) };
  const d = withLayout(family, {
    mode: 'AR', genotype: 'biallelic', realPhenotypes: true, affected: { 3: true, 4: true },
    finding: 'GBA1 RecNciI · Positive test'
  });
  function calculate() {
    const rows = d._computeRows();
    assert.equal(d._fit.informative, true);
    assert.equal(rows.length, 3);
    return {
      risks: rows.map(({ id, carrierChance, affectedChance, selected, lifeStatus }) =>
        ({ id, carrierChance, affectedChance, selected, lifeStatus })),
      ranking: d._fit.ranking,
      state: structuredClone(d.getPedigreeState())
    };
  }
  const en = calculate();
  assert.equal(d._preamble()[2][1], 'Autosomal recessive — Two variants (biallelic, affected)');
  assert.equal(d._buildTable()[1][8], 'Alive');
  lang = 'pt-BR';
  assert.deepEqual(calculate(), en);
  const table = d._buildTable();
  assert.equal(table[0][4], 'Chance de ser portador');
  assert.equal(table[1][8], 'Vivo');
  assert.equal(d._rows[0].lifeStatus, 'alive');
  assert.ok(table.some(row => row[1] === 'Consultand'));
  const report = d._preamble();
  assert.equal(report[2][1], 'Autossômica recessiva — Duas variantes (bialélico, afetado)');
  assert.ok(report.some(row => row[1] === 'GBA1 RecNciI · Positive test'));
  assert.ok(report.some(row => row[1] === '1 afetado, 0 não afetados, 0 testados'));
  d._indexGenotype = 'het';
  assert.equal(d._preamble()[2][1], 'Autossômica recessiva — Uma variante (portador heterozigoto)');
});

test('cascade warnings and counts in Portuguese preserve exclusions and distinguish zero from one', t => {
  t.mock.method(document.documentElement, 'getAttribute', () => 'pt-BR');
  const d = withLayout(childPed, { mode: 'YL' });
  assert.deepEqual(d._computeRows(), []);
  assert.match(d._warning, /^Variantes ligadas ao Y/);
  assert.equal(ui('cascadeCount.tested', { count: 0 }), '0 testados');
  assert.equal(ui('cascadeCount.tested', { count: 1 }), '1 testado');
  assert.equal(ui('cascadeCount.tested', { count: 2 }), '2 testados');
});
