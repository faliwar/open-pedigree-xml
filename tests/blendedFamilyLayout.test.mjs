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
const { default: BaseGraph } = await import('../src/script/model/baseGraph.js');
const { default: RelationshipTracker } = await import('../src/script/model/relationshipTracker.js');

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

function buildTerminalDescendantPedigree() {
  // A shared grandparent joins three branches. Two of the children have a
  // couple as parents, and one of their fathers also has a single-parent branch.
  const people = [
    ['singleChild', 'father', null, 'F'],
    ['partner0', null, null, 'F'],
    ['coupleChild', 'father', 'cousin03', 'F'],
    ['rootDad', null, null, 'M'],
    ['parent0', 'rootDad', 'rootMom', 'M'],
    ['partner2', null, null, 'F'],
    ['father', 'parent2', 'partner2', 'M'],
    ['parent2', 'rootDad', 'rootMom', 'M'],
    ['partner1', null, null, 'F'],
    ['cousin21', 'parent2', 'partner2', 'F'],
    ['cousin01', 'parent0', 'partner0', 'F'],
    ['cousin00', 'parent0', 'partner0', 'M'],
    ['rootMom', null, null, 'F'],
    ['cousin10', 'parent1', 'partner1', 'M'],
    ['child21', null, 'cousin21', 'M'],
    ['parent1', 'rootDad', 'rootMom', 'M'],
    ['cousin23', 'parent2', 'partner2', 'F'],
    ['cousin03', 'parent0', 'partner0', 'F'],
    ['child23', null, 'cousin23', 'F'],
    ['child01', 'father', 'cousin01', 'F'],
    ['child00', 'cousin00', null, 'F']
  ];
  const base = new BaseGraph();
  const ids = new Map(people.map(([name, , , gender]) => [
    name, base._addVertex(null, BaseGraph.TYPE.PERSON, { externalID: name, gender }, base.defaultPersonNodeWidth)
  ]));
  const tracker = new RelationshipTracker(base, 1);
  for (const [name, father, mother] of people) {
    if (!father && !mother) continue;
    const hub = father && mother
      ? tracker.createOrGetChildhub(ids.get(mother), ids.get(father))
      : tracker.createOrGetSingleParentChildhub(ids.get(father || mother));
    base.addEdge(hub, ids.get(name), 1);
  }
  base.validate();

  return { pedigree: new DynamicPositionedGraph(new PositionedGraph(base)), ids };
}

function assertTerminalDescendantOrder(pedigree, ids) {
  assert.ok(pedigree.relayout().moved.length > 0);
  const { GG, order } = pedigree.DG;
  const singleChild = ids.get('singleChild');
  const coupleChild = ids.get('coupleChild');
  const father = ids.get('father');
  const couple = GG.getProducingRelationship(coupleChild);
  assert.ok(pedigree.getPosition(couple).x < pedigree.getPosition(father).x);
  assert.ok(pedigree.getPosition(coupleChild).x < pedigree.getPosition(singleChild).x);
  assert.ok(order.vOrder[coupleChild] < order.vOrder[singleChild]);
  assert.deepEqual(GG.getParents(singleChild), [father]);
  GG.validate();
}

test('keeps terminal descendants in the order of the visible descent stems after reorganizing', () => {
  const { pedigree, ids } = buildTerminalDescendantPedigree();
  assertTerminalDescendantOrder(pedigree, ids);
});

test('reorganizes visible descent stems after collapsing an unrelated branch in the same generation', () => {
  const { pedigree, ids } = buildTerminalDescendantPedigree();
  const anchor = ids.get('cousin21');
  const child = ids.get('child21');
  const relationship = pedigree.DG.GG.getProducingRelationship(child);
  const hiddenBefore = () => Object.keys(pedigree.DG.getHiddenNodes()).sort();

  pedigree.setProperties(anchor, { ...pedigree.getProperties(anchor), collapsed: true });
  assert.equal(pedigree.isHiddenBranch(anchor), false);
  assert.equal(pedigree.isHiddenBranch(child), true);
  assert.equal(pedigree.isHiddenBranch(relationship), true);
  const collapsedNodes = hiddenBefore();

  assertTerminalDescendantOrder(pedigree, ids);
  assert.deepEqual(hiddenBefore(), collapsedNodes);
  assert.equal(pedigree.getProperties(anchor).collapsed, true);
  assert.deepEqual(pedigree.DG.GG.getParents(child), [anchor]);

  pedigree.setProperties(anchor, { ...pedigree.getProperties(anchor), collapsed: false });
  assert.equal(pedigree.isHiddenBranch(child), false);
  assertTerminalDescendantOrder(pedigree, ids);
});

test('trying a compact couple layout leaves the original order and family connections intact', () => {
  const pedigree = buildPedigree(maternalFamily.concat(ancestors));
  const baseline = pedigree.DG;
  const relationship = baseline.GG.getProducingRelationship(0);
  const parents = baseline.GG.getParents(relationship);
  const orderBefore = baseline.order.order.map(row => row.slice());
  const edgesBefore = baseline.GG.v.map(edges => edges.slice());
  baseline.GG.vWidth[parents[0]] += 5;

  const candidate = pedigree.createCompactCoupleLayout(baseline, { relationship, parents }, parents[0]);
  assert.equal(pedigree.DG, baseline);
  assert.deepEqual(baseline.order.order, orderBefore);
  assert.deepEqual(baseline.GG.v, edgesBefore);
  assert.deepEqual(candidate.GG.getParents(relationship).slice().sort(), parents.slice().sort());
  assert.equal(candidate.GG.vWidth[parents[0]], baseline.GG.vWidth[parents[0]]);
  candidate.GG.validate();
});
