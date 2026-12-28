// Model files: settings of a disease exported and imported across pedigrees.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPreset, validatePreset, parsePreset, resolvePreset,
  BUILTIN_PRESETS, CATALOG_CATEGORIES, getBuiltInPreset, findMatchingPresets,
  carrierFreqFromPrevalence, maxCredibleAlleleFreq
} from '../src/script/model/cascadePresets.ts';

const hboc = buildPreset({
  name: 'HBOC - BRCA1', notes: 'Kuchenbaecker 2017', mode: 'AD', indexGenotype: 'het', carrierFreqN: 400,
  model: { deNovo: 2, penetrance: 70, unrecordedUnaffected: false, conditionParams: {
    Breast__cancer: { penetrance: 72, onsetFrom: 25, onsetTo: 80, phenocopy: 12 },
    Ovarian__cancer: { penetrance: 44, onsetFrom: 35, onsetTo: 80, phenocopy: 1.1 } } },
  conditionIds: ['Breast__cancer', 'Ovarian__cancer'],
  conditionNames: { Breast__cancer: 'Breast cancer', Ovarian__cancer: 'Ovarian cancer' },
  ascertainment: true
});

test('a model stores conditions by name with their own settings', () => {
  assert.deepEqual(validatePreset(hboc), []);
  assert.deepEqual(hboc.conditions.map((c) => c.name), ['Breast cancer', 'Ovarian cancer']);
  assert.equal(hboc.conditions[0].phenocopy, 12);
  assert.equal(hboc.model.unrecordedUnaffected, false);
  assert.equal(hboc.model.conditionParams, undefined);
});

test('a model survives a round trip through a JSON file', () => {
  const r = parsePreset(JSON.stringify(hboc, null, 2));
  assert.deepEqual(r.preset, hboc);
  assert.ok(parsePreset('not json').problems.length);
  assert.ok(parsePreset('{"format":"other"}').problems.length);
});

test('importing a model matches conditions by name in another pedigree', () => {
  const r = resolvePreset(hboc, [{ id: 'd7', name: 'breast  CANCER' }, { id: 'd8', name: 'Prostate cancer' }]);
  assert.deepEqual(r.condition, ['d7']);
  assert.deepEqual(r.unmatched, ['Ovarian cancer']);
  assert.equal(r.model.conditionParams.d7.penetrance, 72);
  assert.equal(r.mode, 'AD');
  assert.equal(r.carrierFreqN, 400);
});

test('alternative names written in a model file are matched', () => {
  const m = Object.assign({}, hboc, { conditions: [{ name: 'Spinocerebellar ataxia type 3', aliases: ['Machado-Joseph disease'] }] });
  const r = resolvePreset(m, [{ id: 'x1', name: 'Machado-Joseph disease' }]);
  assert.deepEqual(r.condition, ['x1']);
  assert.deepEqual(r.unmatched, []);
});

test('without matching conditions the index condition is used automatically', () => {
  assert.equal(resolvePreset(hboc, []).condition, null);
});

test('invalid files are rejected', () => {
  assert.ok(validatePreset({}).length > 0);
  assert.ok(validatePreset({ format: 'open-pedigree-x/cascade-model', name: 'x', mode: 'ZZ' }).length > 0);
  assert.ok(validatePreset(null).length > 0);
});

test('all built-in disease/gene presets are valid cascade models', () => {
  assert.ok(BUILTIN_PRESETS.length >= 40);
  assert.ok(CATALOG_CATEGORIES.length >= 7);
  for (const preset of BUILTIN_PRESETS) {
    assert.deepEqual(validatePreset(preset), [], `Preset ${preset.id} failed validation`);
    assert.equal(getBuiltInPreset(preset.id), preset);
  }
});

test('findMatchingPresets matches genes, variants, and English/Portuguese disorder names', () => {
  // Match by gene in familial variant text
  const m1 = findMatchingPresets({ finding: 'BRCA2 c.5946delT' });
  assert.ok(m1.length > 0);
  assert.equal(m1[0].preset.id, 'brca2');

  // Match by gene list
  const m2 = findMatchingPresets({ genes: ['FGFR3'] });
  assert.ok(m2.length > 0);
  assert.equal(m2[0].preset.id, 'fgfr3');
  assert.equal(m2[0].preset.model.deNovo, 80);

  // Match by Portuguese disorder name (accent-insensitive)
  const m3 = findMatchingPresets({ disorders: [{ id: 'd1', name: 'Síndrome de Marfan' }] });
  assert.ok(m3.length > 0);
  assert.equal(m3[0].preset.id, 'fbn1');
  assert.equal(m3[0].preset.model.deNovo, 25);

  // Match by MONDO code
  const m4 = findMatchingPresets({ disorders: [{ id: 'MONDO:0009061', name: 'CF' }] });
  assert.ok(m4.length > 0);
  assert.equal(m4[0].preset.id, 'cftr');
  assert.equal(m4[0].preset.mode, 'AR');

  // Resolve multi-condition BRCA1 preset against Portuguese disorder names
  const brca1 = getBuiltInPreset('brca1');
  const resolved = resolvePreset(brca1, [{ id: 'c_mama', name: 'Câncer de mama' }]);
  assert.deepEqual(resolved.condition, ['c_mama']);
  assert.equal(resolved.model.penetrance, 72);
  assert.ok(resolved.model.curve.includes('80:72'));
});

test('ACMG v4 / Hardy-Weinberg population carrier frequency and max credible AF calculators', () => {
  // Disease prevalence 1 in 2,500 (e.g. Cystic Fibrosis in Europeans) -> q = 1/50 -> carrier freq ~ 1 in 26
  const nCarrier = carrierFreqFromPrevalence(2500, 100);
  assert.ok(nCarrier >= 25 && nCarrier <= 26);

  // Ultra-rare AR disease 1 in 1,000,000 -> q = 1/1000 -> carrier freq ~ 1 in 500
  const nUltraRare = carrierFreqFromPrevalence(1000000, 100);
  assert.ok(nUltraRare >= 500 && nUltraRare <= 501);

  // Whiffin/Ware max credible AF for AD disorder with prevalence 1 in 10,000, heterogeneity 0.5, penetrance 50%
  const af = maxCredibleAlleleFreq('AD', 10000, 0.5, 50);
  assert.ok(Math.abs(af - 0.00005) < 1e-9);
});


test('legacy v1 JSON preserves the original data and applies textual penetrance as a number', () => {
  const file = {
    format: 'open-pedigree-x/cascade-model',
    version: 1,
    name: 'Legacy preset',
    mode: 'AD',
    carrierFreqN: '100',
    model: { penetrance: '72', curve: '40:20 60:60', unrecordedUnaffected: false, unknownSetting: 10 },
    conditions: [{ name: 'Breast cancer', aliases: ['Câncer de mama'], onsetFrom: 0, onsetTo: 65, phenocopy: null }],
    legacyNote: 'preserved on import'
  };
  const { preset, problems } = parsePreset(JSON.stringify(file));
  assert.equal(problems, undefined);
  assert.deepEqual(preset, file);

  const result = resolvePreset(preset, [{ id: 'mama', name: 'Cancer de mama bilateral' }]);
  assert.deepEqual(result.condition, ['mama']);
  assert.equal(result.indexGenotype, 'het');
  assert.equal(result.carrierFreqN, 100);
  assert.deepEqual(result.model, {
    penetrance: 72,
    unrecordedUnaffected: false,
    onsetFrom: 0,
    onsetTo: 65,
    conditionParams: { mama: { onsetFrom: 0, onsetTo: 65 } }
  });
});

test('legacy files without version, model or condition list retain defaults', () => {
  const { preset } = parsePreset('{"format":"open-pedigree-x/cascade-model","name":"Minimal","mode":"AR","ascertainment":false}');
  assert.deepEqual(resolvePreset(preset, []), {
    mode: 'AR',
    indexGenotype: 'het',
    carrierFreqN: 100,
    model: { conditionParams: {} },
    condition: null,
    ascertainment: false,
    unmatched: []
  });
});

test('resolves textual penetrance for single and multiple conditions without changing the preset', () => {
  const preset = {
    mode: 'XLD',
    model: { penetrance: '80', femalePen: '60.5' },
    conditions: [
      { name: 'Condition one', penetrance: '0', femalePen: ' 37,5 ' },
      { name: 'Condition two', penetrance: '42.25', femalePen: '100' }
    ]
  };
  const first = { id: 'one', name: 'Condition one' };
  const second = { id: 'two', name: 'Condition two' };
  const single = resolvePreset(preset, [first]).model;
  assert.equal(single.penetrance, 0);
  assert.equal(single.femalePen, 37.5);
  const multiple = resolvePreset(preset, [first, second]).model;
  assert.equal(multiple.penetrance, 80);
  assert.equal(multiple.femalePen, 60.5);
  assert.deepEqual(multiple.conditionParams, {
    one: { penetrance: 0, femalePen: 37.5 },
    two: { penetrance: 42.25, femalePen: 100 }
  });
  assert.equal(preset.conditions[0].femalePen, ' 37,5 ');
});

test('does not coerce malformed or out-of-range penetrance text into a number', () => {
  for (const input of ['', '   ', '-1', '100,01', '0x64', 'Infinity', '70abc', '2e1']) {
    assert.equal(resolvePreset({ mode: 'AD', model: { penetrance: input } }).model.penetrance, input);
  }
  assert.equal(resolvePreset({ mode: 'AD', model: { penetrance: 73 } }).model.penetrance, 73);
});

test('PCDH19 and MECP2 presets preserve femaleFitness and match specific aliases ahead of SCN1A', () => {
  const pcdh19 = getBuiltInPreset('pcdh19');
  assert.ok(pcdh19);
  assert.equal(getBuiltInPreset('PCDH19'), pcdh19);
  assert.equal(pcdh19.mode, 'XLD');
  assert.equal(pcdh19.model.penetrance, 0);
  assert.equal(pcdh19.model.femalePen, 90);
  assert.equal(pcdh19.model.deNovo, 60);
  assert.equal(pcdh19.model.femaleFitness, 10);

  const mecp2 = getBuiltInPreset('mecp2');
  assert.ok(mecp2);
  assert.equal(mecp2.mode, 'XLD');
  assert.equal(mecp2.model.deNovo, 99);
  assert.equal(mecp2.model.femaleFitness, 2);

  for (const ctx of [
    { genes: ['PCDH19'] },
    { finding: 'PCDH19 c.1091dup' },
    { disorders: [{ id: 'MONDO:0010246', name: 'DEE9' }] },
    { disorders: [{ id: 'd1', name: 'Developmental and epileptic encephalopathy, 9' }] },
    { disorders: [{ id: 'd2', name: 'Developmental and epileptic encephalopathy 9, severe' }] },
    { disorders: [{ id: 'd3', name: 'EFMR' }] },
    { disorders: [{ id: 'd4', name: 'Epilepsia relacionada ao PCDH19' }] }
  ]) {
    const matches = findMatchingPresets(ctx);
    assert.ok(matches.length > 0);
    assert.equal(matches[0].preset.id, 'pcdh19', JSON.stringify(ctx));
  }

  // Round-trip femaleFitness through buildPreset -> JSON -> parsePreset -> resolvePreset
  const built = buildPreset({
    name: 'PCDH19 custom',
    mode: 'XLD',
    model: { deNovo: 60, femaleFitness: 10, penetrance: 0, femalePen: 90 }
  });
  assert.equal(built.model.femaleFitness, 10);
  const parsed = parsePreset(JSON.stringify(built));
  assert.equal(parsed.problems, undefined);
  assert.equal(resolvePreset(parsed.preset, []).model.femaleFitness, 10);

  // Legacy textual femaleFitness normalizes to a number
  const legacy = resolvePreset({ mode: 'XLD', model: { femaleFitness: '10' } }, []);
  assert.equal(legacy.model.femaleFitness, 10);
});

test('CascadeTestingDialog ranks asymptomatic father above mother for PCDH19 and flags normal-fitness XLD', async () => {
  const { dialog } = await import('./cascadeMolecularFixture.mjs');
  const { P } = await import('./helpers.mjs');
  const trio = { 1: P('M'), 2: P('F'), 3: P('F', 1, 2) };
  const fixture = dialog(trio, 3, {}, { mode: 'XLD', affected: { 3: true } });
  const baseGetNode = globalThis.editor.getNode;
  globalThis.editor.getNode = (id) => {
    const node = baseGetNode(id);
    if (!node) return node;
    return Object.assign({}, node, {
      getX: () => id * 100,
      getY: () => (id === 3 ? 200 : 100)
    });
  };
  const d = fixture.d;
  d._pedigreeDisorders = () => [];
  d._saveSettings = () => {};
  d._rankModes = () => ({ ranking: [], informative: false });

  // Manual XLD with default femaleFitness = 100% triggers the warning flag
  d._model.XLD = { deNovo: 60, penetrance: 0, femalePen: 90, femaleFitness: 100, usePhenotypes: false, useTests: false };
  d._computeRows();
  assert.equal(d._xldFitnessFlag, true);

  // Applying PCDH19 clears the warning and ranks asymptomatic father (35%) above mother (5%)
  d._applyPreset(getBuiltInPreset('pcdh19'));
  d._model.XLD.usePhenotypes = false;
  d._model.XLD.useTests = false;
  d._computeRows();
  assert.equal(d._xldFitnessFlag, false);
  assert.ok(Math.abs(d._deNovoIndex - 0.6) < 1e-12);
  assert.equal(d._rows.length, 2);
  assert.equal(d._rows[0].id, 1);
  assert.ok(Math.abs(d._rows[0].chance - 0.35) < 1e-12);
  assert.equal(d._rows[0].meaning, 'Hemizygous: typically unaffected (transmitting male)');
  assert.equal(d._rows[1].id, 2);
  assert.ok(Math.abs(d._rows[1].chance - 0.05) < 1e-12);
  assert.equal(d._rows[1].meaning, 'Heterozygous: at risk');

  // Applying MECP2 clears the warning, gives 99% de novo, 1% mother, and excludes father
  d._applyPreset(getBuiltInPreset('mecp2'));
  d._model.XLD.usePhenotypes = false;
  d._model.XLD.useTests = false;
  d._computeRows();
  assert.equal(d._xldFitnessFlag, false);
  assert.ok(Math.abs(d._deNovoIndex - 0.99) < 1e-12);
  assert.equal(d._rows.length, 1);
  assert.equal(d._rows[0].id, 2);
  assert.ok(Math.abs(d._rows[0].chance - 0.01) < 1e-12);
  assert.equal(d._notAtRisk, 1);
});

test('dismissed Gaucher preset stays hidden for this pedigree until reapplied', async () => {
  const { dialog, childPed } = await import('./cascadeMolecularFixture.mjs');
  const { d } = dialog(childPed, 3, {});
  const preset = getBuiltInPreset('gba1');
  d._pedigreeDisorders = () => [];
  d._finding = 'GBA1';
  assert.equal(d._presetSuggestion().preset.id, 'gba1');
  d._applyPreset(preset);
  const initial = structuredClone(d.getPedigreeState());
  d._dismissPreset();
  d._mode = 'AD';
  const manual = d.getPedigreeState();
  assert.equal(manual.presetName, null);
  assert.equal(manual.presetNotes, '');
  assert.deepEqual(manual.model.AR, initial.model.AR);
  d.loadPedigreeState(manual);
  assert.equal(d._presetSuggestion(), null);
  d._finding = 'PCDH19';
  assert.equal(d._presetSuggestion().preset.id, 'pcdh19');

  // A file saved before this fix can pair an AD selection with the AR catalog label.
  d.loadPedigreeState({...initial, mode:'AD'});
  assert.equal(d.getPedigreeState().presetName, null);
  assert.equal(d._presetSuggestion(), null);
  d._applyPreset(preset);
  assert.equal(d.getPedigreeState().presetName, preset.name);
  assert.equal(d._mode, 'AR');
  assert.equal(d._presetSuggestion().preset.id, 'gba1');
});
