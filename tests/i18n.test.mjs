import assert from 'node:assert/strict';
import test from 'node:test';

import en from '../src/script/locales/ui/en.json' with { type: 'json' };
import ptBR from '../src/script/locales/ui/pt-BR.json' with { type: 'json' };
import { getLanguage, importError, t as uiText, presetLabels, fileMessage } from '../src/script/i18n.js';

test('only supported language parameters override the host page language', t => {
  const original = globalThis.document;
  t.after(() => { globalThis.document = original; });
  for (const host of ['en', 'pt-BR']) {
    globalThis.document = { documentElement: { getAttribute: () => host } };
    assert.equal(getLanguage('pt-BR'), 'pt-BR');
    assert.equal(getLanguage('pt-br'), 'pt-BR');
    assert.equal(getLanguage('en'), 'en');
    for (const value of [undefined, null, '', 'fr', 'pt-invalid', 'en-US', '__proto__']) {
      assert.equal(getLanguage(value), host);
    }
  }
});

test('Portuguese lookup, credit and risk messages resolve by key', ctx => {
  const original = globalThis.document;
  ctx.after(() => { globalThis.document = original; });
  globalThis.document = { documentElement: { getAttribute: () => 'pt-BR' } };
  for (const [key, expected] of [
    ['variantCard.lookingUpVariant', 'Consultando ClinVar e MyVariant.info…'],
    ['variantCard.lookingUpIscn', 'Consultando ISCN, ClinGen e UCSC…'],
    ['pdfSymbol.consultand', 'Consultando(a)'],
    ['credits.maintainedBy', 'Mantido por '],
    ['credits.basedOn', 'Baseado no '],
    ['credits.byPhenoTips', ' da PhenoTips'],
    ['credits.openSource', 'Software livre e de código aberto'],
    ['cascade.femaleFitness', 'Fitness reprodutiva em mulheres heterozigotas (%)'],
    ['cascade.normalFitness', 'O modelo XLD assume fitness feminina normal (100%): seleção contra mulheres heterozigotas não está aplicada'],
    ['cascade.setFitness', 'Ajustar fitness feminina…'],
    ['cascade.fitnessTerm', 'fitness feminina'],
    ['cascadeMeaning.transmittingMale', 'Hemizigoto: geralmente não afetado (homem transmissor)'],
    ['cascadeMeaning.atRiskFemale', 'Heterozigota: em risco']
  ]) {
    assert.equal(uiText(key), expected);
  }
});

test('preset labels only translate complete options belonging to the field', () => {
  const diagnosis = presetLabels('diagnosisOption', 'pt-BR');
  const ancestry = presetLabels('ancestryOption', 'pt-BR');
  assert.equal(diagnosis('Left'), 'Esquerda');
  assert.equal(ancestry('Left'), 'Left');
  assert.equal(diagnosis('Positive test'), 'Positivo');
  for (const literal of ['constructor', 'toString', '__proto__', 'RecNciI', 'HP:0001250',
    'Consultand', 'Left breast', 'Positive test $&', 'person.male', 'Esquerda']) {
    assert.equal(diagnosis(literal), literal);
    assert.equal(ancestry(literal), literal);
  }
});

test('English and Portuguese UI catalogues resolve the same keys and placeholders', ctx => {
  const original = globalThis.document;
  ctx.after(() => { globalThis.document = original; });
  let lang;
  globalThis.document = { documentElement: { getAttribute: () => lang } };
  assert.deepEqual(Object.keys(ptBR).sort(), Object.keys(en).sort());
  for (const [group, messages] of Object.entries(en)) {
    assert.deepEqual(Object.keys(ptBR[group]).sort(), Object.keys(messages).sort(), group);
    for (const [name, english] of Object.entries(messages)) {
      const key = group + '.' + name.replace(/_(zero|one|other)$/, '');
      const count = name.endsWith('_zero') ? 0 : name.endsWith('_one') ? 1 : 2;
      const portuguese = ptBR[group][name];
      assert.deepEqual(english.match(/{{?\w+}}?/g), portuguese.match(/{{?\w+}}?/g), key);
      for (const [locale, value] of [['en', english], ['pt-BR', portuguese]]) {
        lang = locale;
        assert.ok(value.trim(), key);
        assert.equal(uiText(key, { count }), value.replaceAll('{{count}}', String(count)), key);
      }
    }
  }
});

test('file names are inserted literally after translation', ctx => {
  const original = globalThis.document;
  ctx.after(() => { globalThis.document = original; });
  globalThis.document = { documentElement: { getAttribute: () => 'pt-BR' } };
  const name = 'Positive test · Consultand $& {file} menu.tools.xml';
  assert.equal(fileMessage('drive.overwrite', name), 'Substituir o arquivo "' + name + '" no Google Drive?');
});

test('import and merge translate only known diagnostic messages or prefixes', ctx => {
  const original = globalThis.document;
  ctx.after(() => { globalThis.document = original; });
  let lang = 'en';
  globalThis.document = { documentElement: { getAttribute: () => lang } };
  const literal = 'Consultand $& Positive test <tree> menu.search';
  for (const [key, prefix] of Object.entries(en.importPrefix)) {
    lang = 'en';
    assert.equal(importError(prefix + literal), prefix + literal);
    lang = 'pt-BR';
    assert.equal(importError(prefix + literal), ptBR.importPrefix[key] + literal);
    assert.equal(importError(literal + prefix), literal + prefix);
  }
  for (const [key, message] of Object.entries(en.importError)) {
    assert.equal(importError(message), ptBR.importError[key]);
    assert.equal(importError(message + literal), message + literal);
  }
  assert.equal(importError('Positive test'), 'Positive test');
});
