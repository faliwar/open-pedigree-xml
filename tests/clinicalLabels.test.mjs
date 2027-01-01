import assert from 'node:assert/strict';
import test from 'node:test';
import en from '../src/script/locales/ui/en.json' with { type: 'json' };
import {
  ANCESTRY_OPTIONS, CLASSIFICATIONS, DIAGNOSIS_TYPES, LATERALITY_VALUES,
  RECEPTOR_VALUES, TEST_TYPES, ZYGOSITIES, classificationsForTestType
} from '../src/script/model/clinicalData.ts';
import {
  ancestryLabel, chartAge, diagnosisLabel, iscnLabel, sexWarning, testOptionLabel
} from '../src/script/view/clinicalLabels.js';
import { formatSexDiscordanceWarning } from '../src/script/model/iscnLookup.js';

function language(ctx, lang) {
  const original = globalThis.document;
  ctx.after(() => { globalThis.document = original; });
  globalThis.document = { documentElement: { getAttribute: () => lang } };
}

test('the clinical catalogue covers the model presets without duplicate labels within a group', () => {
  const check = (group, options) => {
    const labels = Object.values(group);
    assert.equal(new Set(labels).size, labels.length);
    for (const value of options) assert.ok(labels.includes(value), value);
  };
  check(en.ancestryOption, ANCESTRY_OPTIONS);
  check(en.diagnosisOption, [...DIAGNOSIS_TYPES, ...LATERALITY_VALUES, ...RECEPTOR_VALUES].filter(Boolean));
  check(en.testOption, [...TEST_TYPES, ...CLASSIFICATIONS, ...ZYGOSITIES,
    ...classificationsForTestType('cytogenetics')].map(o => o.label).filter(label => label !== '—'));
});

test('clinical labels stay within their field and never translate fragments in other values', ctx => {
  language(ctx, 'pt-BR');
  assert.equal(testOptionLabel('Gene panel'), 'Painel gênico');
  assert.equal(diagnosisLabel('Left'), 'Esquerda');
  assert.equal(ancestryLabel('Ashkenazi Jewish'), 'Judaica asquenaze');
  assert.equal(iscnLabel('Trisomy 21 (Down syndrome)'), 'Trissomia 21 (Síndrome de Down)');
  for (const label of [ancestryLabel, testOptionLabel, diagnosisLabel, sexWarning, iscnLabel]) {
    for (const value of ['clinical.gene', 'Patient Positive test', 'Left arm', 'RecNciI',
      'HP:0001250', 'MONDO:0005148', 'GBA1 c.1448T>C', 'constructor', '__proto__']) {
      assert.equal(label(value), value);
    }
  }
  assert.equal(testOptionLabel('Left'), 'Left');
  assert.equal(ancestryLabel('Positive test'), 'Positive test');
  assert.equal(diagnosisLabel('Pathogenic'), 'Pathogenic');
  const warning = formatSexDiscordanceWarning({ sexToken: 'XY', chromosomalSex: 'M', bioSex: 'F' }, sexWarning);
  assert.match(warning, /^Discordância de sexo cromossômico: XY — com cromossomo Y/);
});

test('chart ages use localized units only for recognized complete values', ctx => {
  language(ctx, 'pt-BR');
  for (const [value, label] of [
    ['0 days', '0 dias'], ['1 day', '1 dia'], ['2 days', '2 dias'], ['1 weeks', '1 semana'],
    ['2 wk', '2 sem'], ['1 mo', '1 mês'], ['1 y', '1 ano'], ['72 yrs', '72 anos'],
    ['not born yet', 'não nascido'], ['after 3 days', 'after 3 days']
  ]) assert.equal(chartAge(value), label);
});
