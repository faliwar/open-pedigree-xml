import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.Class = {
  create(methods) {
    const constructor = function () {
      if (this.initialize) this.initialize.apply(this, arguments);
    };
    constructor.prototype = methods;
    return constructor;
  }
};

const { default: PedigreeImport } = await import('../src/script/model/import.js');
const { default: PositionedGraph } = await import('../src/script/model/positionedGraph.js');
const { default: DynamicPositionedGraph } = await import('../src/script/model/dynamicGraph.js');

const ancestors = [
  'FAM grandfather 0 0 1 1',
  'FAM grandmother 0 0 2 1',
  'FAM grandfathersFirstPartner 0 0 2 1',
  'FAM grandfathersSecondPartner 0 0 2 1',
  'FAM grandmothersFirstPartner 0 0 1 1',
  'FAM grandmothersSecondPartner 0 0 1 1',
  'FAM father 0 0 1 1'
];

const maternalFamily = [
  'FAM mother grandfather grandmother 2 1',
  'FAM halfUncleA grandfather grandfathersFirstPartner 1 1',
  'FAM halfUncleB grandfather grandfathersSecondPartner 1 1',
  'FAM halfUncleC grandmothersFirstPartner grandmother 1 1',
  'FAM halfUncleD grandmothersSecondPartner grandmother 1 1'
];

function buildPedigree(rows) {
  const ped = ['FAM proband father mother 2 2', ...rows].join('\n');
  const base = PedigreeImport.initFromPED(ped, true, false, true);
  return new DynamicPositionedGraph(new PositionedGraph(base));
}

test('places maternal grandparents together when each has children from two other unions', () => {
  for (const rows of [
    maternalFamily.concat(ancestors),
    ancestors.slice().reverse().concat(maternalFamily.slice().reverse())
  ]) {
    const pedigree = buildPedigree(rows);

    for (const layout of ['import', 'reorganized']) {
      if (layout === 'reorganized') pedigree.relayout();
      const { GG, order, ranks } = pedigree.DG;
      const id = name => GG.properties.findIndex(props => props?.externalID === name);
      const grandfather = id('grandfather');
      const grandmother = id('grandmother');
      const mother = id('mother');
      const halfUncles = ['halfUncleA', 'halfUncleB', 'halfUncleC', 'halfUncleD'].map(id);
      const [left, right] = [grandfather, grandmother].sort((a, b) => order.vOrder[a] - order.vOrder[b]);
      const between = order.order[ranks[left]].slice(order.vOrder[left] + 1, order.vOrder[right]);

      assert.deepEqual(between, [GG.getProducingRelationship(mother)], layout);
      assert.equal(pedigree.DG.edge_crossing(order, false, true), 0, layout);
      for (const [index, uncle] of halfUncles.entries()) {
        const sharedParent = index < 2 ? grandfather : grandmother;
        assert.ok(GG.getParents(uncle).includes(sharedParent), layout);
        assert.equal(order.vOrder[uncle] < order.vOrder[mother], sharedParent === left, layout);
      }
    }
  }
});

test('routes the maternal branches without crossings when a half-uncle has a family of his own', () => {
  const pedigree = buildPedigree([
    ...maternalFamily, ...ancestors,
    'FAM cousin halfUncleC aunt 2 1',
    'FAM aunt 0 0 2 1'
  ]);

  pedigree.relayout();
  const { GG, order } = pedigree.DG;
  const id = name => GG.properties.findIndex(props => props?.externalID === name);
  assert.equal(pedigree.DG.edge_crossing(order, false, true), 0);
  assert.deepEqual(GG.getParents(id('cousin')).sort((a, b) => a - b), [id('halfUncleC'), id('aunt')].sort((a, b) => a - b));
});
