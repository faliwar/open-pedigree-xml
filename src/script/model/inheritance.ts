/**
 * Inheritance-aware cascade risks.
 *
 * Given an index person who carries a familial variant, computes for every person in the
 * pedigree the prior probability of carrying it, following how the variant is transmitted
 * under each mode of inheritance:
 *
 *   AD   autosomal dominant         each parent passes one of two homologs (1/2)
 *   AR   autosomal recessive        same transmission; the index may carry one variant
 *                                   (heterozygous) or two (biallelic: one from each parent)
 *   XLR  X-linked recessive         a father passes his X to all daughters and to no son;
 *   XLD  X-linked dominant          a mother passes one of her two X (1/2)
 *   MT   mitochondrial              only mothers transmit, to all children
 *   YL   Y-linked                   only fathers transmit, to all sons
 *
 * Method: the variant is traced upwards from the index along every possible line of origin
 * (each weighted by its probability, ending in a de novo mutation or where a parent is missing
 * from the pedigree), then transmitted downwards from every carrier on that line. Each line is
 * then weighted by how well it explains the recorded phenotypes (with penetrance and age at
 * onset) and test results, and the evidence updates every person's genotype (peeling). Results
 * are summed over all lines (Bayes). Exact for pedigrees without loops. With consanguinity loops
 * the fast peeling is an approximation, so the transmissions are then enumerated completely
 * (exact) when that is small enough; otherwise the result is reported as approximate. Germline
 * mosaicism is not modelled. Monozygotic twins are treated as one genome.
 *
 * Biallelic AR tracks the dosage of each familial allele: A/A or B/B as well
 * as A/B. Public state 3 (and its evidence) includes any two familial homologs.
 */

import { makeTwinCanon, withMissingParents, getGeneticSex, getParentSlots as parentSlots } from './kinship.js';

import type { InheritanceMode } from './diseaseCatalog';
import type { GenotypeProbabilities, IndexGenotype, PedigreeGender, PersonId } from './types';

// The engine only needs this view of the editor's graph.
export interface RiskGraph {
  getMaxNodeId(): number;
  isPerson(id: PersonId): boolean;
  isAdopted(id: PersonId): boolean;
  isPlaceholder(id: PersonId): boolean;
  isVirtualDummyChild(id: PersonId): boolean;
  isVirtualParent(id: PersonId): boolean;
  getGender(id: PersonId): PedigreeGender;
  getProperties?(id: PersonId): object;
  getParentRelationship?(id: PersonId): number | string | null;
  DG: { GG: { getParents(id: PersonId): PersonId[] } };
}

// Six-state observations distinguish A/B, A/A and B/B. The public posterior
// always combines these in the fourth bin.
export type GenotypeLikelihood = readonly [none: number, a: number, b: number, two: number] |
  readonly [none: number, a: number, b: number, ab: number, aa: number, bb: number];

export interface RiskOptions {
  deNovo?: number;
  mutationRatio?: number;
  femaleFitness?: number;
  maleFitness?: number;
  likelihood?: Readonly<Record<PersonId, GenotypeLikelihood>> | null;
  likelihoodIsLog?: boolean;
  indexAllelesDistinct?: boolean;
  exact?: boolean;
  exactBudget?: number;
}

interface Limits {
  truncated: boolean;
  depthLimited: boolean;
  loop: boolean;
  exact: boolean;
}

export interface VariantRisks {
  probs: Partial<Record<PersonId, GenotypeProbabilities>>;
  warning: string;
  logEvidenceLikelihood: number;
  evidenceLikelihood: number;
  approximate: Limits;
  ibd?: number | null;
  deNovoIndex?: number | null;
}

type ParentSlot = 'f' | 'm';
type Origin = ParentSlot | 'dn';
type OriginWeights = Record<Origin, number>;
interface OriginLine {
  nodes: PersonId[];
  slots: Origin[];
  steps: number[];
  w: number;
  founder: string;
}
type Received = Record<PersonId, Partial<Record<Origin, { bit: 1 | 2; line: OriginLine; index: number }>>>;
type SlotSource =
  | { fixedBit: 1 | 2; none?: never; parent?: never }
  | { fixedBit?: never; none: true; parent?: never }
  | { fixedBit?: never; none?: never; parent: PersonId };
type ParentSlots = Record<ParentSlot, PersonId | null>;
type Parents = Record<PersonId, ParentSlots>;
type Sexes = Record<PersonId, PedigreeGender>;
type TwinCanon = (id: PersonId) => PersonId;
type StateCount = 4 | 6;
type Distributions = Record<PersonId, number[]>;
type LogEvidence = Record<PersonId, readonly number[]>;
type Budget = { left: number };

const getParentSlots: (graph: RiskGraph, id: PersonId) => ParentSlots = parentSlots;

var MODES: InheritanceMode[] = ['AD', 'AR', 'XLR', 'XLD', 'MT', 'YL'];

var MAX_DEPTH = 10;   // generations traced upwards
var MAX_PATHS = 512;  // per allele
// complete enumeration of transmissions (exact with loops): number of joint genotype
// configurations allowed, over all lines, before falling back to the approximation
var EXACT_BUDGET = 200000;
var EXACT_BUDGET_FORCED = 5000000;
var BUDGET_EXCEEDED = { budgetExceeded: true };

// The first four states retain the public meanings: none, A, B, A/B.
var AA = 4, BB = 5;

var externalState = function(s: number) { return s >= AA ? 3 : s; };

var emptyStates = function(numStates: StateCount) {
  return numStates === 6 ? [0, 0, 0, 0, 0, 0] : [0, 0, 0, 0];
};

// In log space only -Infinity denotes zero. Factor out the larger term before
// exponentiating so even evidence below Number.MIN_VALUE can be compared.
var logAdd = function(a: number, b: number) {
  if (a === -Infinity) return b;
  if (b === -Infinity) return a;
  return Math.max(a, b) + Math.log1p(Math.exp(-Math.abs(a - b)));
};

var isXLinked = function(mode: InheritanceMode) {
  return mode === 'XLR' || mode === 'XLD';
};

/**
 * How a carrier of the given sex came to carry the variant: de novo ('dn') or from the father
 * ('f') or mother ('m'). d is the de novo proportion entered by the user.
 *
 * Autosomal, mitochondrial, Y-linked: de novo with probability d at every person, otherwise
 * inherited through the transmitting parent(s).
 *
 * X-linked: with normal female fitness (femaleFitness = 1, default, maleFitness omitted), d is the
 * de novo share among (isolated) hemizygous males. At classical mutation-selection equilibrium
 * (Haldane), with k = male / female mutation rate and fitness f of affected males,
 * d = (1 - f) / (2 + k), and a carrier female received the variant from her mother in 1/2 of
 * cases, de novo (in either parent's germ cell) in (1 + k) d / (2 (1 - d)), and from an affected
 * father in the rest. With k = 1 this is d / (1 - d): the textbook 2/3 for the mother and 1/3 for
 * the maternal grandmother of an isolated case with d = 1/3. The de novo share is capped at 1/2
 * (d at or above 1 / (2 + k): affected males do not reproduce).
 *
 * With reduced heterozygous female fitness (0 <= femaleFitness < 1) or explicit maleFitness:
 * at 2-sex mutation-selection equilibrium,
 *   qM = u + (fF / 2) * qF
 *   qF = (1 + k) * u + fM * qM + (fF / 2) * qF
 * so a carrier female received the variant from her mother in wm = fF / 2, de novo in
 * dF = (1 + k) * (1 - 0.5 * fF * (1 + fM)) / (1 + k + fM), and from her father in wf = 1 - wm - dF.
 * - Female-limited cellular interference (e.g. PCDH19: fF = 0, fM = 1): wm = 0, wf = 1 / (2 + k),
 *   wdn = (1 + k) / (2 + k) (~1/3 father and ~2/3 de novo for k = 1).
 * - Male- and female-lethal XLD (e.g. MECP2 / Rett: fF = 0, fM = 0): wm = 0, wf = 0, wdn = 1.
 */
var originWeights = function(
  mode: InheritanceMode, sex: PedigreeGender, d: number, k = 1,
  femaleFitness?: number, maleFitness?: number
): OriginWeights {
  k = (k > 0) ? k : 1;
  const hasFF = typeof femaleFitness === 'number' && isFinite(femaleFitness);
  const hasFM = typeof maleFitness === 'number' && isFinite(maleFitness);
  var fF = hasFF ? Math.max(0, Math.min(1, femaleFitness)) : 1;

  var xLinkedCustom = (mode === 'XLR' || mode === 'XLD') && (fF < 1 || hasFM);
  var xMale: OriginWeights | null = null, xFemale: OriginWeights | null = null;
  if (xLinkedCustom) {
    var wm = fF / 2;
    var dFMin = (1 + k) * (1 - fF) / (2 + k);
    var dFMax = 1 - wm;
    var dF;
    if (hasFM) {
      var fM = Math.max(0, Math.min(1, maleFitness));
      if (fF === 1 && fM === 1 && !(d > 0)) {
        dF = 0;
      } else if (fF === 1 && fM === 1) {
        dF = d < 1 ? Math.min(0.5, (1 + k) * d / (2 * (1 - d))) : 0.5;
      } else {
        dF = (1 + k) * (1 - 0.5 * fF * (1 + fM)) / (1 + k + fM);
      }
    } else if (mode === 'XLR') {
      var rawDF = d < 1 ? (0.5 * (1 + k) * fF * d / (1 - d)) : dFMax;
      dF = Math.max(dFMin, Math.min(dFMax, rawDF));
    } else {
      dF = Math.max(dFMin, Math.min(dFMax, d));
    }
    var wf = Math.max(0, dFMax - dF);
    var denomM = dF + 0.5 * (1 + k) * fF;
    var dM = denomM > 0 ? Math.max(0, Math.min(1, dF / denomM)) : (fF === 0 ? 1 : d);
    xFemale = { dn: dF, f: wf, m: wm };
    xMale = { dn: dM, f: 0, m: 1 - dM };
  }

  var male = function() {
    if (xMale) return xMale;
    if (mode === 'XLR' || mode === 'XLD' || mode === 'MT') return { dn: d, f: 0, m: 1 - d };
    if (mode === 'YL') return { dn: d, f: 1 - d, m: 0 };
    return { dn: d, f: (1 - d) / 2, m: (1 - d) / 2 };
  };
  var female = function() {
    if (xFemale) return xFemale;
    if (mode === 'XLR' || mode === 'XLD') {
      var e = d < 1 ? Math.min(0.5, (1 + k) * d / (2 * (1 - d))) : 0.5;
      return { dn: e, f: 0.5 - e, m: 0.5 };
    }
    if (mode === 'MT') return { dn: d, f: 0, m: 1 - d };
    if (mode === 'YL') return { dn: 0, f: 0, m: 0 };
    return { dn: d, f: (1 - d) / 2, m: (1 - d) / 2 };
  };
  if (sex === 'M') return male();
  if (sex === 'F') return female();
  var a = male(), b = female();
  return { dn: (a.dn + b.dn) / 2, f: (a.f + b.f) / 2, m: (a.m + b.m) / 2 };
};

/**
 * Distribution of the allele set a parent passes to a child, as an array indexed by bitmask.
 */
var transmit = function(mode: InheritanceMode, parentState: number, slot: ParentSlot, childSex: PedigreeGender) {
  var none = [1, 0, 0, 0];
  if (parentState === 0) {
    return none;
  }
  // Two physical copies of the same familial allele: either homolog gives it.
  // In X-linked modes a paternal transmission is still sex-dependent.
  if (parentState === AA || parentState === BB) {
    var same = parentState === AA ? [0, 1, 0, 0] : [0, 0, 1, 0];
    if (isXLinked(mode) && slot === 'f') {
      if (childSex === 'M') return none;
      if (childSex !== 'F') return same.map(function(p, i) { return (p + none[i]) / 2; });
    }
    return same;
  }
  var whole = [0, 0, 0, 0];
  whole[parentState] = 1;

  // a parent has two homologs: two different familial alleles sit on different homologs
  var homolog = function() {
    var d = [0, 0, 0, 0];
    if (parentState === 3) {
      d[1] = 0.5;
      d[2] = 0.5;
    } else {
      d[parentState] = 0.5;
      d[0] = 0.5;
    }
    return d;
  };
  var mix = function(a: number[], b: number[]) {
    return a.map(function(v, i) { return (v + b[i]) / 2; });
  };

  switch (mode) {
    case 'AD':
    case 'AR':
      return homolog();
    case 'XLR':
    case 'XLD':
      if (slot === 'm') return homolog();
      if (childSex === 'F') return whole;
      if (childSex === 'M') return none;
      return mix(whole, none);
    case 'MT':
      return slot === 'm' ? whole : none;
    case 'YL':
      if (slot === 'm') return none;
      if (childSex === 'M') return whole;
      if (childSex === 'F') return none;
      return mix(whole, none);
  }
  return none;
};

/**
 * Lines of origin of the variant copy in `start`. Each line is
 *   { nodes: [start, parent, grandparent, ...], slots: ['f'|'m' per node], w, founder }
 * where slots[i] is the parent slot through which nodes[i] received the copy, and
 * founder ('node:slot') identifies the founder allele the copy descends from (the copy
 * entered the pedigree through a parent who is not recorded).
 * forcedSlot restricts the first step (biallelic AR: one allele from each parent).
 * deNovo is the probability that a carrier's copy arose as a new mutation in that person
 * (slot 'dn', founder 'dn:node') instead of being inherited; it applies at every person
 * along the line, so the parent of an isolated case carries it with probability 1 - deNovo.
 */
var enumerateOrigins = function(
  graph: RiskGraph, mode: InheritanceMode, start: PersonId, forcedSlot: ParentSlot | null,
  deNovo: number, mutationRatio: number | undefined, limits: Limits, femaleFitness?: number, maleFitness?: number
) {
  var result: OriginLine[] = [];
  var d = (deNovo > 0 && deNovo < 1) ? deNovo : (deNovo >= 1 ? 1 : 0);
  var walk = function(
    v: PersonId, nodes: PersonId[], slotsTaken: Origin[], steps: number[], w: number, depth: number, firstStep: boolean
  ): void {
    if (result.length >= MAX_PATHS) {
      limits.truncated = true;
      return;
    }
    var parents = getParentSlots(graph, v);
    var sex = getGeneticSex(graph, v);
    var ow = (firstStep && forcedSlot) ? null : originWeights(mode, sex, d, mutationRatio, femaleFitness, maleFitness);
    if (ow && ow.dn > 0) {
      // the copy arose de novo in v
      result.push({ nodes: nodes.concat([v]), slots: slotsTaken.concat(['dn']), steps: steps.concat([ow.dn]), w: w * ow.dn, founder: 'dn:' + v });
    }
    (['f', 'm'] as const).forEach(function(slot) {
      var wt = ow ? ow[slot] : (slot === forcedSlot ? 1 : 0);
      if (wt === 0) {
        return;
      }
      var parent = parents[slot];
      var lineNodes = nodes.concat([v]);
      var lineSlots = slotsTaken.concat([slot]);
      var lineSteps = steps.concat([wt]);
      if (parent !== null && depth >= MAX_DEPTH) {
        limits.depthLimited = true;
      }
      if (parent === null || depth >= MAX_DEPTH || lineNodes.indexOf(parent) !== -1) {
        // the variant entered the pedigree here (parent not recorded)
        result.push({ nodes: lineNodes, slots: lineSlots, steps: lineSteps, w: w * wt, founder: v + ':' + slot });
      } else {
        walk(parent, lineNodes, lineSlots, lineSteps, w * wt, depth + 1, false);
      }
    });
  };
  walk(start, [], [], [], 1, 0, true);
  return result;
};

// Probability of the first i steps of a line (steps[k] = how nodes[k] got the copy)
var weightBelow = function(line: OriginLine, i: number) {
  var w = 1;
  for (var k = 0; k < i; k++) {
    w *= line.steps[k];
  }
  return w;
};

/**
 * Records which familial copy (bit) each person on a line of origin received, and through
 * which parent slot. Two lines may run through the same person and slot only if they carry
 * the very same copy, i.e. they coincide from there up to the founder; otherwise the
 * combination is impossible (a parent passes a single homolog) and -1 is returned.
 * Otherwise returns the position where the line joins an already marked copy (from there up
 * it is the same copy, so its probability is already counted), or the line length.
 */
var markLine = function(received: Received, line: OriginLine, bit: 1 | 2) {
  for (var i = 0; i < line.nodes.length; i++) {
    var v = line.nodes[i];
    var s = line.slots[i];
    received[v] = received[v] || {};
    if (received[v].hasOwnProperty(s)) {
      var existing = received[v][s]!;
      if (existing.line !== line && !sameAbove(existing.line, existing.index, line, i)) {
        return -1;
      }
      return i; // joins the same physical copy: everything above is shared
    }
    received[v][s] = { bit: bit, line: line, index: i };
  }
  return line.nodes.length;
};

var sameAbove = function(lineA: OriginLine, ia: number, lineB: OriginLine, ib: number) {
  if (lineA.nodes.length - ia !== lineB.nodes.length - ib) {
    return false;
  }
  for (var k = 0; ia + k < lineA.nodes.length; k++) {
    if (lineA.nodes[ia + k] !== lineB.nodes[ib + k] || lineA.slots[ia + k] !== lineB.slots[ib + k]) {
      return false;
    }
  }
  return true;
};

/**
 * Persons ordered parents-before-children.
 */
var topologicalPersons = function(graph: RiskGraph) {
  var depth: Record<PersonId, number> = {};
  var visiting: Record<PersonId, boolean> = {};
  var getDepth = function(id: PersonId): number {
    if (depth.hasOwnProperty(id)) return depth[id];
    if (visiting[id]) return 0;
    visiting[id] = true;
    var slots = getParentSlots(graph, id);
    var d = 0;
    (['f', 'm'] as const).forEach(function(s) {
      if (slots[s] !== null) d = Math.max(d, getDepth(slots[s]) + 1);
    });
    depth[id] = d;
    return d;
  };
  var ids = [];
  for (var id = 0; id <= graph.getMaxNodeId(); id++) {
    if (graph.isPerson(id)) {
      getDepth(id);
      ids.push(id);
    }
  }
  ids.sort(function(a, b) { return depth[a] - depth[b]; });
  return ids;
};

/**
 * @param {DynamicPositionedGraph} graph
 * @param {Number} indexId
 * @param {String} mode one of MODES
 * @param {String} indexGenotype 'het' (one physical copy, including hemizygosity) or
 *   'biallelic' (biallelic only applies to AR)
 * @param {Number} [alleleFrequency] population frequency q of the variant. With a biallelic
 *   index it weighs a single ancestral copy inherited through both parents (identity by
 *   descent, prior q) against two copies of independent origin (prior q^2): in consanguineous
 *   families with a rare variant the common-ancestor explanation dominates.
 * @param {Object} [options]
 *   deNovo     probability that a carrier's copy is a new mutation (single-allele modes only)
 *   mutationRatio  male / female mutation rate k for X-linked modes (default 1, see originWeights)
 *   femaleFitness  relative reproductive fitness (0-1) of heterozygous females in X-linked modes
 *                  (default 1, normal fitness; lower for XLD cellular interference / Rett)
 *   maleFitness    optional relative reproductive fitness (0-1) of hemizygous males in X-linked modes
 *   likelihood {id: [L0, L1, L2, L3]} probability of what is observed in each person (phenotype,
 *              test result) for each state; persons left out carry no evidence. In biallelic AR,
 *              six-state likelihoods optionally distinguish AA and BB (states 4 and 5).
 *   likelihoodIsLog: likelihood vectors already contain natural logarithms.
 *   indexAllelesDistinct: condition a biallelic index on distinct molecular alleles, excluding IBD.
 * @return {Object} { probs: {id: [p0, p1, p2, p3]}, warning: '', ibd: probability that the
 *   index's two copies descend from one ancestral copy (biallelic only), deNovoIndex: probability
 *   that the variant arose de novo in the index, evidenceLikelihood: probability of the evidence
 *   under this mode given that the index carries the variant (1 without evidence),
 *   logEvidenceLikelihood: natural log of this probability, finite even on underflow,
 *   approximate: { truncated, depthLimited, loop, exact } (loop: an approximation was used for a
 *   consanguinity loop; exact: complete enumeration was used instead) }
 *   options.exact: true to always enumerate (within options.exactBudget), false never; by
 *   default only when a loop would otherwise make the result approximate.
 *   p(any) = p1 + p2 + p3 is the chance of carrying at least one familial allele;
 *   p3 is the chance of carrying two familial copies, including homozygotes in diploid modes.
 *   All probabilities are conditioned on the evidence given in options.likelihood.
 */
var computeVariantRisks = function(
  fullGraph: RiskGraph, indexId: PersonId, mode: InheritanceMode, indexGenotype: IndexGenotype,
  alleleFrequency = 0.005, inputOptions?: RiskOptions
): VariantRisks {
  const options = inputOptions || {};
  // siblings of one sibship share both parents, also when a parent is not drawn
  fullGraph = withMissingParents(fullGraph);
  // monozygotic twins are one genome: only one member of each twin group takes part, and the
  // co-twins' evidence and results are merged into it
  var canon: TwinCanon = makeTwinCanon(fullGraph);
  var graph = twinMergedGraph(fullGraph, canon);
  var fullIndexId = indexId;
  indexId = canon(indexId);
  var biallelic = (mode === 'AR' && indexGenotype === 'biallelic');
  // Even a single familial variant can occur on both homologs in inbred
  // descendants. Keep dosage internally in all diploid modes; the public
  // four-bin API still projects both same-allele and distinct-allele pairs to p3.
  var numStates: StateCount = (mode === 'AD' || mode === 'AR' || isXLinked(mode)) ? 6 : 4;
  var oneCopyIndex = numStates === 6 && !biallelic;
  var q = (alleleFrequency > 0 && alleleFrequency < 1) ? alleleFrequency : 0.005;
  var deNovo = biallelic ? 0 : (options.deNovo || 0);
  var likelihood = mergeTwinEvidence(options.likelihood || null, canon, options.likelihoodIsLog);
  var indexSex = getGeneticSex(graph, indexId);
  var warning = '';
  var limits = { truncated: false, depthLimited: false, loop: false, exact: false };

  if (mode === 'YL' && indexSex === 'F') {
    return { probs: {}, evidenceLikelihood: 0, logEvidenceLikelihood: -Infinity, warning: 'Y-linked variants are only carried by males: choose a male index person.', approximate: limits };
  }

  var origins1 = enumerateOrigins(graph, mode, indexId, biallelic ? 'f' : null, deNovo, options.mutationRatio, limits, options.femaleFitness, options.maleFitness);
  var origins2 = biallelic ? enumerateOrigins(graph, mode, indexId, 'm', 0, options.mutationRatio, limits, options.femaleFitness, options.maleFitness) : [null];
  var order = topologicalPersons(graph);
  var slotsOf: Parents = {};
  var sexOf: Sexes = {};
  order.forEach(function(id) {
    slotsOf[id] = getParentSlots(graph, id);
    sexOf[id] = getGeneticSex(graph, id);
  });

  // runLines initializes all accumulators before the first line of each pass.
  var totals: Record<PersonId, [...GenotypeProbabilities]>;
  var logTotalWeight!: number, logPriorWeight!: number, logIbdWeight!: number, logDeNovoIndexWeight!: number;
  var exactCost = 0; // estimated number of configurations for complete enumeration (fast pass)

  // Add a line of origin (or a pair for biallelic inheritance) to the totals.
  // Only exact enumeration receives a budget, shared across all lines.
  var solveLine = function(o1: OriginLine, o2: OriginLine | null, budget?: Budget) {
    const useExact = !!budget;
    // which familial copy each person on the lines received, and through which parent
    var received: Received = {};
    markLine(received, o1, 1);
    var logW = Math.log(o1.w);
    var ibd = !!(o2 && o1.founder === o2.founder);
    if (ibd && options.indexAllelesDistinct) return;
    if (o2) {
      // Both branches of an IBD line carry the same allele identity (A);
      // a person may nevertheless receive it on two physical homologs.
      var join = markLine(received, o2, ibd ? 1 : 2);
      if (join < 0) {
        return; // impossible combination
      }
      // Where the lines meet, the ancestor passes that same copy in two separate meioses
      // (counted for each line); above it the two copies are one, so count that part once.
      logW += Math.log((join < o2.nodes.length) ? weightBelow(o2, join + 1) : o2.w);
    }
    if (logW === -Infinity) return;
    if (o2) {
      // prior of the founder alleles carrying the variant: one copy (q) or two (q^2)
      logW += (ibd ? 1 : 2) * Math.log(q);
    }

    var post: Distributions;
    // A single-copy index is heterozygous (or hemizygous), not just
    // positive. One origin homolog is fixed on this line; in a loop the
    // other gamete can also carry that same familial copy. The marginal
    // probability of that other transmission is exact even when parental
    // genotypes are correlated: Mendelian gamete probability is linear in
    // parental allele dosage. Thus its forward first moment gives the
    // correct normalization for conditioning on exactly one index copy.
    var prior = (!useExact || oneCopyIndex) ?
      forwardPrior(mode, order, slotsOf, sexOf, received, useExact ? null : limits, numStates) : null;
    var indexMass = oneCopyIndex && prior ? prior[indexId][1] + prior[indexId][2] : 1;
    if (!(indexMass > 0)) return;
    var lineEvidence = likelihood;
    if (oneCopyIndex && indexMass < 1 - 1e-15) {
      var il = (likelihood && likelihood[indexId]) || [0, 0, 0, 0];
      lineEvidence = Object.assign({}, likelihood || {});
      lineEvidence[indexId] = [-Infinity, il[1], il[2], -Infinity, -Infinity, -Infinity];
    }
    logPriorWeight = logAdd(logPriorWeight, logW + Math.log(indexMass));
    if (budget) {
      var solved = exactLine(mode, order, slotsOf, sexOf, received, lineEvidence, budget, numStates);
      logW += solved.logLikelihood;
      post = solved.posterior;
    } else {
      post = prior!; // The fast pass always computes the forward prior.
      // size of a complete enumeration of this line: about 2 outcomes per uncertain person
      var uncertain = 0;
      order.forEach(function(id) { if (isCertain(post[id]) < 0) uncertain++; });
      exactCost += Math.pow(2, uncertain);
      if (lineEvidence) {
        // condition on index genotype, phenotypes and test results
        var peeled = peelEvidence(mode, order, slotsOf, sexOf, received, post, lineEvidence, limits, numStates);
        logW += peeled.logLikelihood;
        post = peeled.posterior;
      }
    }
    if (logW === -Infinity) return;

    logTotalWeight = logAdd(logTotalWeight, logW);
    if (ibd) logIbdWeight = logAdd(logIbdWeight, logW);
    if (o1.founder === 'dn:' + indexId) logDeNovoIndexWeight = logAdd(logDeNovoIndexWeight, logW);
    order.forEach(function(id) {
      var d = post[id];
      for (var s = 0; s < numStates; s++) {
        var bin = externalState(s);
        totals[id][bin] = logAdd(totals[id][bin], logW + Math.log(d[s]));
      }
    });
  };

  var runLines = function(budget?: Budget) {
    exactCost = 0;
    totals = {};
    order.forEach(function(id) { totals[id] = [-Infinity, -Infinity, -Infinity, -Infinity]; });
    logTotalWeight = -Infinity;
    logPriorWeight = -Infinity;   // the same sum without the evidence, to normalize it
    logIbdWeight = -Infinity;
    logDeNovoIndexWeight = -Infinity;
    try {
      origins1.forEach(function(o1) {
        origins2.forEach(function(o2) { solveLine(o1, o2, budget); });
      });
    } catch (e) {
      if (e === BUDGET_EXCEEDED) return false;
      throw e;
    }
    return true;
  };

  // exact: true always enumerates (within options.exactBudget), false never; by default the
  // approximation is replaced by complete enumeration when a loop makes it approximate and the
  // enumeration fits in the budget
  var exactOpt = options.exact;
  if (exactOpt === true) {
    if (runLines({ left: options.exactBudget || EXACT_BUDGET_FORCED })) {
      limits.exact = true;
    } else {
      runLines();
    }
  } else {
    runLines();
    var budgetLeft = options.exactBudget || EXACT_BUDGET;
    // try complete enumeration only when its estimated size fits the budget
    if (exactOpt !== false && limits.loop && exactCost <= budgetLeft) {
      if (runLines({ left: budgetLeft })) {
        limits.loop = false;
        limits.exact = true;
      } else {
        runLines(); // too large to enumerate: keep the (labeled) approximation
      }
    }
  }

  var probs: Record<PersonId, GenotypeProbabilities> = {};
  if (logTotalWeight > -Infinity) {
    order.forEach(function(id) {
      probs[id] = totals[id].map(function(v) { return Math.exp(v - logTotalWeight); }) as [...GenotypeProbabilities];
    });
    // co-twins share the representative's genotype
    for (var id = 0; id <= fullGraph.getMaxNodeId(); id++) {
      if (canon(id) !== id && probs.hasOwnProperty(canon(id))) probs[id] = [...probs[canon(id)]];
    }
    if (fullIndexId !== indexId && probs[indexId]) probs[fullIndexId] = [...probs[indexId]];
  } else {
    warning = 'The recorded phenotypes and test results contradict each other under this mode of inheritance.';
  }
  var logEvidence = logPriorWeight > -Infinity ? logTotalWeight - logPriorWeight : -Infinity;
  var hasDeNovoOrigin = deNovo > 0 || origins1.some(function(o) { return o.founder === 'dn:' + indexId; });
  return {
    approximate: limits,
    probs: probs,
    warning: warning,
    // P(evidence | mode, the index carries the variant): compares how well modes explain the pedigree
    logEvidenceLikelihood: logEvidence,
    evidenceLikelihood: Math.exp(logEvidence),
    ibd: (biallelic && logTotalWeight > -Infinity) ? Math.exp(logIbdWeight - logTotalWeight) : null,
    deNovoIndex: (hasDeNovoOrigin && logTotalWeight > -Infinity) ? Math.exp(logDeNovoIndexWeight - logTotalWeight) : null
  };
};

/**
 * A view of the graph in which each monozygotic twin group is a single person (its
 * representative): the other twins are hidden and their children descend from the representative.
 */
var twinMergedGraph = function(graph: RiskGraph, canon: TwinCanon): RiskGraph {
  var merged = false;
  for (var id = 0; id <= graph.getMaxNodeId(); id++) {
    if (canon(id) !== id) { merged = true; break; }
  }
  if (!merged) return graph;
  return {
    isPerson: function(v) { return graph.isPerson(v) && canon(v) === v; },
    isAdopted: function(v) { return graph.isAdopted(v); },
    getGender: function(v) { return graph.getGender(v); },
    getProperties: function(v) { return graph.getProperties ? graph.getProperties(v) : {}; },
    isPlaceholder: function(v) { return graph.isPlaceholder ? graph.isPlaceholder(v) : false; },
    isVirtualDummyChild: function(v) { return graph.isVirtualDummyChild ? graph.isVirtualDummyChild(v) : false; },
    isVirtualParent: function(v) { return graph.isVirtualParent ? graph.isVirtualParent(v) : false; },
    getMaxNodeId: function() { return graph.getMaxNodeId(); },
    DG: { GG: { getParents: function(v) {
      var seen: Record<PersonId, boolean> = {};
      return graph.DG.GG.getParents(v).map(canon).filter(function(p) {
        if (seen[p]) return false;
        seen[p] = true;
        return true;
      });
    } } }
  };
};

// Evidence on co-twins applies to their shared genotype
var mergeTwinEvidence = function(likelihood: RiskOptions['likelihood'], canon: TwinCanon, isLog?: boolean) {
  if (!likelihood) return null;
  var out: LogEvidence = {};
  Object.entries(likelihood).forEach(function([key, evidence]) {
    var id = canon(parseInt(key, 10));
    var l: readonly number[] = isLog ? evidence : evidence.map(Math.log);
    // Expand four-state evidence before merging twins when another record has six states.
    if (out[id] && out[id].length !== l.length) {
      if (l.length === 4) l = l.concat([l[3], l[3]]);
      if (out[id].length === 4) out[id] = out[id].concat([out[id][3], out[id][3]]);
    }
    out[id] = out[id] ? out[id].map(function(v, s) { return v + l[s]; }) : l;
  });
  return out;
};

// ---------------------------------------------------------------------------------------------
// Genotype distributions for one line of origin

// What a person gets through a parent slot: the copy on the line (fixed), nothing (no parent),
// or a transmission from the parent.
var slotSource = function(id: PersonId, slot: ParentSlot, slotsOf: Parents, received: Received): SlotSource {
  if (received[id] && received[id].hasOwnProperty(slot)) {
    return { fixedBit: received[id][slot]!.bit };
  }
  var parent = slotsOf[id][slot];
  return parent === null ? { none: true } : { parent: parent };
};

var deNovoBits = function(id: PersonId, received: Received) {
  return (received[id] && received[id].dn) ? received[id].dn.bit : 0;
};

var transmittedFrom = function(mode: InheritanceMode, parentDist: number[], slot: ParentSlot, childSex: PedigreeGender) {
  var out = [0, 0, 0, 0];
  parentDist.forEach(function(pp, ps) {
    if (pp === 0) return;
    transmit(mode, ps, slot, childSex).forEach(function(tp, ts) {
      out[ts] += pp * tp;
    });
  });
  return out;
};

var sourceDist = function(
  mode: InheritanceMode, src: SlotSource, slot: ParentSlot, childSex: PedigreeGender, dist: Distributions
) {
  if (src.fixedBit) {
    var copy = [0, 0, 0, 0];
    copy[src.fixedBit] = 1;
    return copy;
  }
  if (src.none || !dist[src.parent]) return [1, 0, 0, 0];
  return transmittedFrom(mode, dist[src.parent], slot, childSex);
};

var childState = function(sf: number, sm: number, extraBits: number, numStates: StateCount) {
  // Positive gametes with the same familial allele form a homozygote, not a carrier.
  if (numStates === 6 && sf !== 0 && sf === sm) return sf === 1 ? AA : BB;
  return sf | sm | extraBits;
};

var combine = function(df: number[], dm: number[], extraBits: number, numStates: StateCount) {
  var d = emptyStates(numStates);
  df.forEach(function(pf, sf) {
    if (pf === 0) return;
    dm.forEach(function(pm, sm) {
      d[childState(sf, sm, extraBits, numStates)] += pf * pm;
    });
  });
  return d;
};

/**
 * Marginal genotype distribution of every person, parents before children (the two parents of
 * a child are treated as independent, which is exact without consanguinity loops).
 */
var forwardPrior = function(
  mode: InheritanceMode, order: PersonId[], slotsOf: Parents, sexOf: Sexes, received: Received,
  limits: Limits | null, numStates: StateCount
) {
  var dist: Distributions = {};
  order.forEach(function(id) {
    var sex = sexOf[id];
    var srcF = slotSource(id, 'f', slotsOf, received);
    var srcM = slotSource(id, 'm', slotsOf, received);
    if (limits && srcF.parent !== undefined && srcM.parent !== undefined && dist[srcF.parent] && dist[srcM.parent] &&
        isCertain(dist[srcF.parent]) < 0 && isCertain(dist[srcM.parent]) < 0) {
      limits.loop = true; // both parents uncertain: treated as independent (approximation)
    }
    var df = sourceDist(mode, srcF, 'f', sex, dist);
    var dm = sourceDist(mode, srcM, 'm', sex, dist);
    dist[id] = combine(df, dm, deNovoBits(id, received), numStates);
  });
  return dist;
};

/**
 * Exact solution for one line of origin: enumerates every joint configuration of genotypes,
 * parents before children, with each child's state drawn from the transmissions of its parents'
 * actual states (so related parents in a loop are handled correctly). Weighted by the evidence.
 * Throws BUDGET_EXCEEDED when more than budget.left configurations would be needed.
 *
 * @return {Object} { logLikelihood: log P(evidence | line), posterior: probabilities over the internal genotype states }
 */
var exactLine = function(
  mode: InheritanceMode, order: PersonId[], slotsOf: Parents, sexOf: Sexes, received: Received,
  likelihood: LogEvidence | null, budget: Budget, numStates: StateCount
) {
  var n = order.length;
  var state: Record<PersonId, number> = {};
  var post: Distributions = {};
  order.forEach(function(id) { post[id] = emptyStates(numStates).fill(-Infinity); });
  var logTotal = -Infinity;
  var neutral = [0, 0, 0, 0];
  var NONE = [1, 0, 0, 0];
  var sourceOf = function(id: PersonId, slot: ParentSlot, sex: PedigreeGender) {
    var src = slotSource(id, slot, slotsOf, received);
    if (src.fixedBit) {
      var copy = [0, 0, 0, 0];
      copy[src.fixedBit] = 1;
      return copy;
    }
    if (src.none) return NONE;
    return transmit(mode, state[src.parent], slot, sex);
  };
  var visit = function(i: number, logW: number): void {
    if (i === n) {
      if (--budget.left < 0) throw BUDGET_EXCEEDED;
      logTotal = logAdd(logTotal, logW);
      for (var k = 0; k < n; k++) {
        var person = order[k];
        var genotype = state[person];
        post[person][genotype] = logAdd(post[person][genotype], logW);
      }
      return;
    }
    var id = order[i];
    var sex = sexOf[id];
    var df = sourceOf(id, 'f', sex);
    var dm = sourceOf(id, 'm', sex);
    var extra = deNovoBits(id, received);
    var L = (likelihood && likelihood[id]) || neutral;
    for (var sf = 0; sf < 4; sf++) {
      if (!(df[sf] > 0)) continue;
      for (var sm = 0; sm < 4; sm++) {
        if (!(dm[sm] > 0)) continue;
        var s = childState(sf, sm, extra, numStates);
        var wi = logW + Math.log(df[sf]) + Math.log(dm[sm]) + (L.length === 6 ? L[s] : L[externalState(s)]);
        if (wi === -Infinity) continue;
        state[id] = s;
        visit(i + 1, wi);
      }
    }
  };
  visit(0, 0);
  if (logTotal > -Infinity) order.forEach(function(id) {
    post[id] = post[id].map(function(v) { return Math.exp(v - logTotal); });
  });
  return { logLikelihood: logTotal, posterior: post };
};

var isCertain = function(d: number[]) {
  for (var s = 0; s < d.length; s++) {
    if (d[s] > 1 - 1e-12) return s;
  }
  return -1;
};

/**
 * Conditions one line of origin on the evidence by peeling: persons whose genotype is uncertain
 * form a forest hanging from the carriers on the line (each uncertain person is attached to one
 * uncertain parent). Upward messages give the likelihood of the evidence, downward messages the
 * posterior of each person. Exact without consanguinity loops; a child with two uncertain
 * parents uses the prior of the second one (approximation).
 *
 * @return {Object} { logLikelihood: log P(evidence | line), posterior: probabilities over the internal genotype states }
 */
var peelEvidence = function(
  mode: InheritanceMode, order: PersonId[], slotsOf: Parents, sexOf: Sexes, received: Received,
  prior: Distributions, likelihood: LogEvidence, limits: Limits, numStates: StateCount
) {
  var L = function(id: PersonId) {
    var observed = likelihood[id] || [0, 0, 0, 0];
    return numStates === 6 && observed.length !== 6 ? observed.slice(0, 4).concat([observed[3], observed[3]]) : observed;
  };
  var certain: Record<PersonId, number> = {};
  order.forEach(function(id) { certain[id] = isCertain(prior[id]); });

  var primary: Record<PersonId, { parent: PersonId; slot: ParentSlot }> = {};
  var cond: Record<PersonId, number[][]> = {};  // matrix P(child state | primary parent state)
  var children: Record<PersonId, PersonId[]> = {};  // id -> uncertain children attached to it
  var roots: PersonId[] = [];
  var logLik = 0;

  order.forEach(function(id) {
    if (certain[id] >= 0) {
      logLik += L(id)[certain[id]];
      return;
    }
    var sex = sexOf[id];
    var srcF = slotSource(id, 'f', slotsOf, received);
    var srcM = slotSource(id, 'm', slotsOf, received);
    var uncertainF = srcF.parent !== undefined && certain[srcF.parent] < 0;
    var uncertainM = srcM.parent !== undefined && certain[srcM.parent] < 0;
    if (!uncertainF && !uncertainM) {
      roots.push(id);
      return;
    }
    if (uncertainF && uncertainM && limits) {
      limits.loop = true; // the second parent enters through its prior (approximation)
    }
    var pSlot: ParentSlot = uncertainF ? 'f' : 'm';
    var oSlot: ParentSlot = uncertainF ? 'm' : 'f';
    var parent = (uncertainF ? srcF : srcM).parent!; // At least one parent is uncertain.
    var oSrc = uncertainF ? srcM : srcF;
    var other = sourceDist(mode, oSrc, oSlot, sex, prior); // fixed, certain or (approx.) prior
    var extra = deNovoBits(id, received);
    var matrix = [];
    for (var ps = 0; ps < numStates; ps++) {
      var t = emptyStates(numStates);
      t[ps] = 1;
      matrix.push(combine(pSlot === 'f' ? transmittedFrom(mode, t, 'f', sex) : other,
                          pSlot === 'f' ? other : transmittedFrom(mode, t, 'm', sex), extra, numStates));
    }
    primary[id] = { parent: parent, slot: pSlot };
    cond[id] = matrix;
    (children[parent] = children[parent] || []).push(id);
  });

  // upward pass (children before parents)
  var beta: Distributions = {};
  var msg: Distributions = {};  // msg[child][parentState] = sum over child states
  for (var i = order.length - 1; i >= 0; i--) {
    var id = order[i];
    if (certain[id] >= 0) continue;
    var b = L(id).slice();
    (children[id] || []).forEach(function(c) {
      for (var s = 0; s < numStates; s++) b[s] += msg[c][s];
    });
    beta[id] = b;
    if (primary[id]) {
      var m = emptyStates(numStates).fill(-Infinity);
      for (var ps = 0; ps < numStates; ps++) {
        for (var cs = 0; cs < numStates; cs++) m[ps] = logAdd(m[ps], Math.log(cond[id][ps][cs]) + b[cs]);
      }
      msg[id] = m;
    }
  }

  var posterior: Distributions = {};
  roots.forEach(function(r) {
    var p = prior[r].map(function(v, s) { return Math.log(v) + beta[r][s]; });
    var z = p.reduce(logAdd, -Infinity);
    logLik += z;
    if (z > -Infinity) posterior[r] = p.map(function(v) { return Math.exp(v - z); });
  });
  if (logLik === -Infinity) return { logLikelihood: -Infinity, posterior: {} };

  // downward pass (parents before children)
  order.forEach(function(id) {
    if (certain[id] >= 0) {
      var e = emptyStates(numStates);
      e[certain[id]] = 1;
      posterior[id] = e;
      return;
    }
    if (!primary[id]) return; // root, done above
    var par = primary[id].parent;
    var pp = posterior[par];
    var out = emptyStates(numStates);
    var z = 0;
    for (var ps = 0; ps < numStates; ps++) {
      if (!(pp[ps] > 0) || msg[id][ps] === -Infinity) continue;
      for (var cs = 0; cs < numStates; cs++) {
        out[cs] += pp[ps] * Math.exp(Math.log(cond[id][ps][cs]) + beta[id][cs] - msg[id][ps]);
      }
    }
    for (var s = 0; s < numStates; s++) z += out[s];
    posterior[id] = z > 0 ? out.map(function(v) { return v / z; }) : prior[id];
  });

  return { logLikelihood: logLik, posterior: posterior };
};

export { logAdd, MODES, computeVariantRisks, originWeights, isXLinked, getParentSlots };
