// Independent reference: exhaustively gene-drop labelled founder homologs.
// No OPX pedigree traversal, recurrence, origin solver or transmission helper
// is used to calculate the expected values.
import test from 'node:test';
import assert from 'node:assert/strict';
import { P, makeGraph, close } from './helpers.mjs';
import { describeKinship, makeInbreeding } from '../src/script/model/kinship.js';
import { computeVariantRisks } from '../src/script/model/inheritance.js';

// Two founders, full siblings 3/4, their children 5/6, then multiple
// overlapping loops: 5 x 4 -> 7, 5 x 6 -> 8/9, and 9 x 7 -> 10.
// 10 is both descended from an inbred sibling pair and from their ancestor 4.
const pedigree = {
  1: P('M'), 2: P('F'), 3: P('M', 1, 2), 4: P('F', 1, 2),
  5: P('M', 3, 4), 6: P('F', 3, 4), 7: P('F', 5, 4),
  8: P('F', 5, 6), 9: P('M', 5, 6), 10: P('M', 9, 7)
};

function geneDrop(people, visit) {
  const order = Object.keys(people).map(Number); // fixtures list parents before children
  const genotype = {};
  const next = (position, weight) => {
    if (position === order.length) { visit(genotype, weight); return; }
    const id = order[position], { f, m } = people[id];
    const fathers = f === null ? [id + ':p'] : genotype[f];
    const mothers = m === null ? [id + ':m'] : genotype[m];
    const meiosisWeight = weight / (fathers.length * mothers.length);
    for (const paternal of fathers) {
      for (const maternal of mothers) {
        genotype[id] = [paternal, maternal];
        next(position + 1, meiosisWeight);
      }
    }
  };
  next(0, 1);
}

test('overlapping consanguinity: kinship, Wright F and normalized r agree with founder-copy counting', () => {
  const expectedF = {};
  const expectedPhi = {};
  const pairs = [[5, 6], [5, 7], [7, 9], [8, 10], [9, 10], [1, 10]];
  geneDrop(pedigree, (copies, weight) => {
    for (const id of [5, 7, 8, 10]) {
      expectedF[id] = (expectedF[id] || 0) + (copies[id][0] === copies[id][1] ? weight : 0);
    }
    for (const [a, b] of pairs) {
      // Sampling one of the two homologs from each individual gives four
      // equally likely pairs, even if one individual has identical homologs.
      const matches = copies[a].flatMap(x => copies[b].map(y => x === y)).filter(Boolean).length;
      const key = a + ':' + b;
      expectedPhi[key] = (expectedPhi[key] || 0) + weight * matches / 4;
    }
  });
  assert.equal(expectedF[8], 3 / 8, 'sanity check on the two successive full-sibling unions');
  const graph = makeGraph(pedigree), actual = makeInbreeding(graph);
  for (const id of [5, 7, 8, 10]) close(assert, actual.inbreeding(id), expectedF[id], 1e-14, 'F of ' + id);
  for (const [a, b] of pairs) {
    const phi = expectedPhi[a + ':' + b];
    close(assert, actual.kinship(a, b), phi, 1e-14, 'kinship ' + a + ':' + b);
    close(assert, actual.kinship(b, a), phi, 1e-14, 'reverse kinship ' + b + ':' + a);
  }
  const r = 2 * expectedPhi['8:10'] / Math.sqrt((1 + expectedF[8]) * (1 + expectedF[10]));
  close(assert, describeKinship(graph, 8, 10, {}).r, r, 1e-14, 'normalized relationship for two inbred individuals');
});

// Condition on the index having two pathogenic copies, no de novo mutation,
// and independent founder homologs at frequency q. Unique founder labels
// determine IBD; a drop with one such label has weight q, two labels q².
// Follow only familial copies shared with the index, not incidental founder
// variants. Count *physical homologs*, even when both have the same label.
function recessiveReference(people, index, q, evidence = {}) {
  const histogram = Object.fromEntries(Object.keys(people).map(id => [id, [0, 0, 0]]));
  let total = 0, ibd = 0, prior = 0;
  geneDrop(people, (copies, weight) => {
    const source = new Set(copies[index]);
    const dosage = id => +source.has(copies[id][0]) + +source.has(copies[id][1]);
    const priorWeight = weight * q ** source.size;
    prior += priorWeight;
    const w = Object.entries(evidence).reduce((p, [id, byDosage]) => p * byDosage[dosage(id)], priorWeight);
    total += w;
    if (source.size === 1) ibd += w;
    for (const id of Object.keys(people)) histogram[id][dosage(id)] += w;
  });
  return { ibd: ibd / total, evidenceLikelihood: total / prior,
    dosage: id => histogram[id].map(x => x / total) };
}

test('compound recessive index: the sibling’s positive test and their child’s negative test update genotype probabilities jointly', () => {
  const outbred = {
    1: P('M'), 2: P('F'), 3: P('M'), 4: P('F'), 5: P('M', 1, 2), 6: P('F', 3, 4),
    7: P('F', 5, 6), 8: P('M', 5, 6), 9: P('F'), 10: P('F', 8, 9)
  };
  // The sibling inherits exactly one of the two variants in 1/2 of meiosis
  // combinations, and then does not pass it on in 1/2 of transmissions.
  const expected = recessiveReference(outbred, 7, 1 / 64, { 8: [0, 1, 1], 10: [1, 0, 0] });
  assert.equal(expected.evidenceLikelihood, 1 / 4);
  assert.deepEqual(expected.dosage(8), [0, 1, 0]);
  for (const exact of [false, true]) {
    const actual = computeVariantRisks(makeGraph(outbred), 7, 'AR', 'biallelic', 1 / 64, {
      exact, likelihood: { 8: [0, 1, 1, 1], 10: [1, 0, 0, 0] }
    });
    close(assert, actual.evidenceLikelihood, expected.evidenceLikelihood, 1e-12, 'joint evidence');
    for (const id of [1, 5, 6, 7, 8, 9, 10]) compareDosage(actual, expected, id);
  }
});

function compareDosage(actual, expected, id) {
  const [zero, paternal, maternal, two] = actual.probs[id];
  const expectedDosage = expected.dosage(id);
  [zero, paternal + maternal, two].forEach((p, n) => close(assert, p, expectedDosage[n], 1e-12, id + ' dosage ' + n));
}

test('biallelic recessive index: exact probabilities over overlapping consanguinity', () => {
  const graph = makeGraph(pedigree);
  const q = 1 / 64;
  // Fully penetrant model, no phenocopies: an unaffected sibling excludes
  // exactly two physical familial copies (and does not exclude a carrier).
  for (const unaffectedSibling of [false, true]) {
    const expected = recessiveReference(pedigree, 8, q, unaffectedSibling ? { 9: [1, 1, 0] } : {});
    // Cover both explicit enumeration and the default automatic solver.
    for (const exact of [true, undefined]) {
      const actual = computeVariantRisks(graph, 8, 'AR', 'biallelic', q, {
        exact, likelihood: unaffectedSibling ? { 9: [1, 1, 1, 0] } : null
      });
      assert.equal(actual.approximate.exact, true);
      assert.equal(actual.approximate.loop, false);
      close(assert, actual.ibd, expected.ibd, 1e-12, 'conditional index autozygosity');
      close(assert, actual.evidenceLikelihood, expected.evidenceLikelihood, 1e-12, 'unaffected sibling likelihood');
      for (const id of [4, 5, 7, 9, 10]) compareDosage(actual, expected, id);
    }
  }
});

test('biallelic recessive loop retains a labelled approximation when enumeration exceeds its budget', () => {
  const graph = makeGraph(pedigree);
  const likelihood = { 9: [1, 1, 1, 0] };
  const fast = computeVariantRisks(graph, 8, 'AR', 'biallelic', 1 / 64, { exact: false, likelihood });
  const fallback = computeVariantRisks(graph, 8, 'AR', 'biallelic', 1 / 64, { exact: true, exactBudget: 1, likelihood });
  assert.deepEqual(fallback, fast, 'the budget fallback uses the same labelled approximation');
  assert.equal(fallback.approximate.exact, false);
  assert.equal(fallback.approximate.loop, true);
  assert.ok(fallback.evidenceLikelihood > 0 && fallback.evidenceLikelihood <= 1);
  assert.ok(fallback.ibd > 0 && fallback.ibd <= 1);
  for (const p of Object.values(fallback.probs)) {
    assert.equal(p.length, 4, 'internal states remain hidden from API consumers');
    assert.ok(p.every(x => x >= 0 && x <= 1));
    close(assert, p.reduce((sum, x) => sum + x, 0), 1, 1e-12);
  }
  assert.equal(fallback.probs[9][3], 0, 'even the fallback excludes unaffected biallelic genotypes');
});
