// The cascade engine tracks copies inherited from the index, not every variant in a gene.
// Keep the interpretation of a molecular record separate from the pedigree likelihood engine.
import { computeVariantRisks, logAdd } from 'pedigree/model/inheritance';
import type { GenotypeLikelihood, RiskGraph, RiskOptions, VariantRisks } from './inheritance';
import type { CatalogModel, InheritanceMode } from './diseaseCatalog';
import type { GeneticTest, IndexGenotype, PersonId } from './types';

type TestRecord = Partial<GeneticTest>;
type TestRecords = readonly TestRecord[] | null | undefined;
type TestResult = 'positive' | 'negative';
type TestModel = Pick<CatalogModel, 'useTests' | 'testSensitivity' | 'testSpecificity'> & {
  useGeneScreening?: boolean;
  screenSensitivity?: number | null;
  screenSpecificity?: number | null;
};

export type FamilialScope =
  | { compound: false; alleles: readonly [TestRecord] }
  | { compound: true; alleles: readonly [TestRecord, TestRecord] };

export interface MolecularEvidence {
  likelihood: GenotypeLikelihood;
  used: boolean;
  complete: boolean;
  declined: boolean;
  conflict: boolean;
}

const text = (value: unknown) => String(value == null ? '' : value).trim();
const gene = (t: TestRecord) => text(t.gene).toUpperCase();
const classification = (t: TestRecord) => text(t.classification).toUpperCase();
const positive = (t: TestRecord) => ['P', 'LP', 'POS'].includes(classification(t));
const sequenceRecord = (t: TestRecord) => t && ['', 'targeted'].includes(text(t.testType).toLowerCase());
const variant = (t: TestRecord) => text(t.variant).replace(/\s+/g, '');
const transcript = (t: TestRecord) => text(t.transcript);
const key = (t: TestRecord) => gene(t) + '|' + transcript(t) + '|' + variant(t);
const hasIdentity = (t: TestRecord) => sequenceRecord(t) && gene(t) && /^[cmgnr]\.\S+$/i.test(variant(t));

// No fuzzy HGVS or protein-only matching: a different transcript or variant cannot establish
// the familial allele. A missing transcript is not silently equated to a specified transcript.
export function familialScope(indexTests: TestRecords, finding: string | null | undefined, biallelic: boolean): FamilialScope | null {
  let candidates = (indexTests || []).filter(t => positive(t) && hasIdentity(t));
  const words = text(finding).toUpperCase().split(/[^A-Z0-9-]+/);
  const named = candidates.filter(t => words.includes(gene(t)));
  // A nonempty finding must identify an index gene or exact variant. Otherwise
  // avoid silently using unrelated index tests for a manually chosen condition.
  const tokens = text(finding).split(/[\s,;]+/);
  const explicit = tokens.filter(v => /(?:^|:)[cmgnr]\./i.test(v));
  const matches = (t: TestRecord, v: string) => v === variant(t) || v === transcript(t) + ':' + variant(t);
  const exact = (t: TestRecord) => explicit.some(v => matches(t,v));
  if (named.length) candidates = named;
  else if (text(finding)) {
    // A bare HGVS can select a variant. Do not discard a conflicting gene label.
    if (tokens.length !== explicit.length) return null;
    const matched = candidates.filter(exact);
    if (!matched.length) return null;
    if (biallelic) {
      const genes = new Set(matched.map(gene));
      candidates = candidates.filter(t => genes.has(gene(t)));
    } else candidates = matched;
  }
  const unique = [...new Map(candidates.map(t => [key(t), t])).values()];
  if (explicit.some(v => !unique.some(t => matches(t,v)))) return null;
  if (!biallelic) {
    if (explicit.length) {
      const matched = unique.filter(exact);
      return matched.length === 1 ? { alleles: [matched[0]], compound: false } : null;
    }
    return unique.length === 1 ? { alleles: [unique[0]], compound: false } : null;
  }
  // Selecting the index as biallelic asserts two pathogenic copies in trans. Without two
  // identified variants or an explicit homozygous result, their identity is not established.
  if (unique.length === 1 && text(unique[0].zygosity) === 'hom') return { alleles: [unique[0]], compound: false };
  if (unique.length === 2 && gene(unique[0]) === gene(unique[1]) &&
      transcript(unique[0]) === transcript(unique[1]) && variant(unique[0]) !== variant(unique[1]) &&
      unique.every(t => !['hom', 'hemi', 'mosaic'].includes(text(t.zygosity)))) {
    return { alleles: [unique[0], unique[1]], compound: true };
  }
  return null;
}

const percent = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100;
const testLike = (result: TestResult, has: boolean, sensitivity: number, specificity: number) =>
  result === 'positive' ? (has ? sensitivity : 1 - specificity) : (has ? 1 - sensitivity : specificity);

// Return only results with an explicit allele identity or a deliberately enabled same-gene
// full screen. Generic pedigree evaluation/carrier symbols never establish molecular scope.
export function molecularEvidence(tests: TestRecords, scope: FamilialScope | null, model: TestModel): MolecularEvidence {
  const neutral: GenotypeLikelihood = scope && scope.compound ? [1,1,1,1,1,1] : [1,1,1,1];
  if (!scope || !model.useTests) return { likelihood: neutral, used: false, complete: false, declined: false, conflict: false };
  const alleleResults = scope.alleles.map(a => {
    const records = (tests || []).filter(t => hasIdentity(t) && key(t) === key(a));
    const pos = records.some(positive), neg = records.some(t => classification(t) === 'NEG');
    return { result: pos === neg ? null : (pos ? 'positive' : 'negative'), conflict: pos && neg,
      declined: records.some(t => classification(t) === 'DECLINED') } as const;
  });
  // Same-gene negative screens cannot establish coverage on their own. The user must confirm
  // coverage for the selected familial variants and supply both performance parameters.
  const { screenSensitivity, screenSpecificity } = model;
  const canScreen = model.useGeneScreening && percent(screenSensitivity) && percent(screenSpecificity);
  const screenRecords = canScreen
    ? (tests || []).filter(t => t && !text(t.testType) &&
        gene(t) === gene(scope.alleles[0]) && !variant(t) && classification(t) === 'NEG') : [];
  const conflict = alleleResults.some(a => a.conflict) ||
    (screenRecords.length > 0 && alleleResults.some(a => a.result === 'positive'));
  if (conflict) return { likelihood: neutral, used: false, complete: false, declined: false, conflict: true };
  const L: [...GenotypeLikelihood] = [...neutral];
  let used = false;
  const sens = percent(model.testSensitivity) ? model.testSensitivity / 100 : 0.9999;
  const spec = percent(model.testSpecificity) ? model.testSpecificity / 100 : 0.9999;
  // Public states: 0, paternal A, maternal B, AB; internal 4=AA, 5=BB.
  const has = scope.compound ? [[false,true,false,true,true,false],[false,false,true,true,false,true]] :
    [[false,true,true,true]];
  // Do not count an identical record twice; do not double count a screening record together
  // with a targeted result unless the screening is the sole conclusive evidence.
  alleleResults.forEach(({result},i) => {
    if (!result) return;
    used = true;
    L.forEach((v,s) => { L[s] *= testLike(result, has[i][s], sens, spec); });
  });
  let screenUsed = false;
  if (!used && canScreen && screenRecords.length) {
    used = screenUsed = true;
    L.forEach((v,s) => { L[s] *= testLike('negative', s > 0, screenSensitivity/100, screenSpecificity/100); });
  }
  return { likelihood: L, used, complete: screenUsed || alleleResults.every(a => !!a.result),
    declined: !used && alleleResults.some(a => a.declined), conflict: false };
}

const swapPhase = (L: GenotypeLikelihood): GenotypeLikelihood =>
  L.length === 6 ? [L[0],L[2],L[1],L[3],L[5],L[4]] : [L[0],L[2],L[1],L[3]];
// A compound index has known distinct alleles but no known parent of origin. Integrate over the
// two possible phases jointly (not independently per person), using pedigree evidence weights.
// Do not count IBD origin pairs for distinct sequence variants.
export function computeScopedVariantRisks(
  graph: RiskGraph, index: PersonId, mode: InheritanceMode, genotype: IndexGenotype,
  q?: number, options: RiskOptions = {}, scope: FamilialScope | null = null
): VariantRisks {
  if (!(scope && scope.compound && mode === 'AR' && genotype === 'biallelic'))
    return computeVariantRisks(graph,index,mode,genotype,q,options);
  const first = computeVariantRisks(graph,index,mode,genotype,q,{...options,indexAllelesDistinct: true});
  const likelihood: Readonly<Record<string, GenotypeLikelihood>> | null | undefined = options.likelihood;
  if (!likelihood) return first;
  const alternate = Object.fromEntries(Object.entries(likelihood).map(([id,L]) => [id,swapPhase(L)]));
  if (Object.entries(alternate).every(([id,L]) => L.every((v,s) => v === likelihood[id][s]))) return first;
  const second = computeVariantRisks(graph,index,mode,genotype,q,{...options,indexAllelesDistinct: true,likelihood: alternate});
  const total = logAdd(first.logEvidenceLikelihood, second.logEvidenceLikelihood);
  if (total === -Infinity) return first;
  const a = Math.exp(first.logEvidenceLikelihood - total);
  const b = Math.exp(second.logEvidenceLikelihood - total);
  const logEvidenceLikelihood = total - Math.LN2;
  const probs: VariantRisks['probs'] = {};
  for (const key of new Set([...Object.keys(first.probs),...Object.keys(second.probs)])) {
    const id = Number(key);
    const mix = (s: number) => (first.probs[id]?.[s] || 0)*a + (second.probs[id]?.[s] || 0)*b;
    probs[id] = [mix(0), mix(1), mix(2), mix(3)];
  }
  return {...first, probs, logEvidenceLikelihood, evidenceLikelihood: Math.exp(logEvidenceLikelihood), warning: '', ibd: 0,
    approximate: {truncated: first.approximate.truncated || second.approximate.truncated,
      depthLimited: first.approximate.depthLimited || second.approximate.depthLimited,
      loop: first.approximate.loop || second.approximate.loop, exact: first.approximate.exact && second.approximate.exact}};
}
