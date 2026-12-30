import { hpoId, mondoId } from 'pedigree/model/conditionIds';
import type { MondoId } from 'pedigree/model/types';
import { parseGeneticText } from 'pedigree/model/geneticTextParser';
import { curveLifetime, parsePenetranceCurve } from 'pedigree/model/penetrance';
import { sexAtBirthFor } from 'pedigree/model/twinSex';

// Compile-only assertions. Do not execute this file.
const acceptMondo = (_id: MondoId | null): void => {};
acceptMondo(mondoId('MONDO:0005277'));
// @ts-expect-error A phenotype code cannot be used as a MONDO diagnosis ID.
acceptMondo(hpoId('HP:0002076'));
// @ts-expect-error The parser returns a typed genetic test with a defined set of modalities.
parseGeneticText('BRCA1 c.68_69del')[0].testType = 'unknown-modality';

const curve = parsePenetranceCurve('40:10');
if (curve) curveLifetime(curve);
// @ts-expect-error An unparsed curve may be null.
curveLifetime(curve);
// @ts-expect-error A birthday string is not a pedigree sex code.
sexAtBirthFor('2000-01-01');

// Built-in catalogs cannot introduce misspelled condition keys or inheritance modes.
import type { CatalogModel, InheritanceMode } from 'pedigree/model/diseaseCatalog';
import type { PdfSymbolId } from 'pedigree/model/pdfSymbolLegend';
const model: CatalogModel = { penetrance: 50 };
const inheritance: InheritanceMode = 'AR';
const symbol: PdfSymbolId = 'proband';
void [model, inheritance, symbol];
// @ts-expect-error Built-in presets use penetrance, not penetrence.
const misspelledModel: CatalogModel = { penetrence: 50 };
// @ts-expect-error The legend knows about proband, not index_patient.
const notASymbol: PdfSymbolId = 'index_patient';
// @ts-expect-error Unknown modes are not valid for the built-in catalog.
const notAMode: InheritanceMode = 'recessive';
void [misspelledModel, notASymbol, notAMode];

import { buildPreset, parsePreset } from 'pedigree/model/cascadePresets';
buildPreset({ mode: 'AD', model: { penetrance: 72 } });
buildPreset({ mode: 'XLD', model: { femaleFitness: 10 } });
// @ts-expect-error Newly built trusted presets use numeric penetrance.
buildPreset({ mode: 'AD', model: { penetrance: '72' } });
// @ts-expect-error Newly built trusted presets use numeric femaleFitness.
buildPreset({ mode: 'XLD', model: { femaleFitness: '10' } });
const importedPreset = parsePreset('{}');
if (importedPreset.preset) {
  const mode: InheritanceMode = importedPreset.preset.mode;
  void mode;
  // @ts-expect-error Nested data from a legacy JSON is not validated as a CatalogModel.
  const importedModel: CatalogModel = importedPreset.preset.model;
  void importedModel;
}

import { mergePedigrees, splitPedigree } from 'pedigree/model/pedigreeSplitMerge';
const serializedFamily = [{ id: 0, prop: { externalId: 'legacy-id' } }];
splitPedigree(serializedFamily, 'origin', 0);
mergePedigrees(serializedFamily, serializedFamily, { type: 'same', baseId: 0, incomingId: 0 });
// @ts-expect-error A split mode must be one of the supported operations.
splitPedigree(serializedFamily, 'ancestors', 0);
// @ts-expect-error The merge requires a numeric node ID from the incoming pedigree.
mergePedigrees(serializedFamily, serializedFamily, { type: 'same', baseId: 0, incomingId: 'legacy-id' });
// @ts-expect-error Serialized edge targets are numeric node IDs.
splitPedigree([{ id: 0, outedges: [{ to: '1' }] }], 'origin', 0);

import { computeVariantRisks } from 'pedigree/model/inheritance';
import type { RiskGraph, RiskOptions } from 'pedigree/model/inheritance';
import { familialScope, molecularEvidence } from 'pedigree/model/cascadeMolecularEvidence';
import type { FamilialScope } from 'pedigree/model/cascadeMolecularEvidence';

declare const graph: RiskGraph;
const variant = { gene: 'CFTR', variant: 'c.200C>T', classification: 'P' };
const scope = familialScope([variant], 'CFTR', false);
const evidence = molecularEvidence([], scope, { useTests: true, screenSensitivity: null });
const options: RiskOptions = { likelihood: { 1: evidence.likelihood, 2: [1, 0, 1, 0, 0, 1] } };
const risks = computeVariantRisks(graph, 1, 'AR', 'biallelic', 0.005, options);
// @ts-expect-error Compound heterozygosity requires two distinct allele records.
const missingAllele: FamilialScope = { compound: true, alleles: [variant] };
// @ts-expect-error Evidence has either four or six genotype states.
computeVariantRisks(graph, 1, 'AD', 'het', 0.005, { likelihood: { 2: [1, 0, 1, 0, 0] } });
// @ts-expect-error The public posterior has four bins even for six-state evidence.
risks.probs[2]?.[4];
// @ts-expect-error A sensitivity is numeric, including when supplied as zero.
molecularEvidence([], scope, { useTests: true, testSensitivity: '0' });
void missingAllele;

import { describeKinship, getParentSlots, relationshipName } from 'pedigree/model/kinship';
import { formatPersonTestsForChart, normalizeDetail, normalizeTest } from 'pedigree/model/clinicalData';

const relative = describeKinship(graph, 1, 2, {});
if (relative) relationshipName(relative, 'U', 'pt-BR');
// @ts-expect-error A pair of people may have no biological relationship.
relationshipName(relative, 'F');
// @ts-expect-error A biological parent slot can be empty.
const father: number = getParentSlots(graph, 1).f;
void father;
const legacyArray = normalizeTest({ category: 'array', region: '22q11.21', copyNumber: 1 });
formatPersonTestsForChart([legacyArray], { gender: 'F', sexAtBirth: 'AFAB' });
// @ts-expect-error Legacy categories are normalized before chart rendering.
formatPersonTestsForChart([{ testType: 'array' }]);
// @ts-expect-error Normalized diagnosis field values are strings.
const numericField: number = normalizeDetail({ fields: [{ name: 'Grade', value: 2 }] }).fields[0].value;
void numericField;
