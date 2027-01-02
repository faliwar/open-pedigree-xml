import assert from 'node:assert/strict';
import test from 'node:test';

import catalogue from '../src/script/locales/pt-BR.json' with { type: 'json' };
import en from '../src/script/locales/ui/en.json' with { type: 'json' };
import ptBR from '../src/script/locales/ui/pt-BR.json' with { type: 'json' };
import { getLanguage, importError, t as uiText, toPortuguese, translate, translateChoice } from '../src/script/i18n.js';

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

test('Portuguese lookup messages remain unchanged when the DOM observer translates them again', () => {
  globalThis.document = { documentElement: { getAttribute: () => 'pt-BR' } };

  try {
    for (const [english, portuguese] of [
      ['Looking up ClinVar & MyVariant.info…', 'Consultando ClinVar e MyVariant.info…'],
      ['Looking up ISCN, ClinGen & UCSC…', 'Consultando ISCN, ClinGen e UCSC…'],
      ['Consultand', 'Consultando(a)'],
      ['Maintained by Fabiano Poswar', 'Mantido por Fabiano Poswar'],
      ['Based on ', 'Baseado no '],
      [' by PhenoTips', ' da PhenoTips'],
      ['Free and open-source', 'Software livre e de código aberto'],
      ['Reproductive fitness in heterozygous females (%)', 'Fitness reprodutiva em mulheres heterozigotas (%)'],
      ['XLD model assumes normal female fitness (100%): selection against heterozygous females is not applied', 'O modelo XLD assume fitness feminina normal (100%): seleção contra mulheres heterozigotas não está aplicada'],
      ['Set female fitness…', 'Ajustar fitness feminina…'],
      ['female fitness', 'fitness feminina'],
      ['Hemizygous: typically unaffected (transmitting male)', 'Hemizigoto: geralmente não afetado (homem transmissor)'],
      ['Heterozygous: at risk', 'Heterozigota: em risco']
    ]) {
      assert.equal(translate(english), portuguese);
      assert.equal(translate(portuguese), portuguese);
    }
  } finally {
    delete globalThis.document;
  }
});

test('translations are stable after a second pass and English preserves every key', t => {
  let lang = 'en';
  const original = globalThis.document;
  t.after(() => { globalThis.document = original; });
  globalThis.document = { documentElement: { getAttribute: () => lang } };
  for (const [key, value] of Object.entries(catalogue)) {
    assert.equal(typeof value, 'string', key);
    assert.ok(value.trim(), key);
    assert.equal(translate(key), key);
    assert.equal(toPortuguese(key), value);
  }

  lang = 'pt-BR';
  for (const [key, value] of Object.entries(catalogue)) {
    assert.equal(translate(key), value, key);
    assert.equal(translate(value), value, key);
  }
  for (const literal of ['constructor', 'toString', '__proto__', 'RecNciI', 'HP:0001250']) {
    assert.equal(translate(literal), literal);
    assert.equal(toPortuguese(literal), literal);
  }
  assert.equal(translateChoice('Left', ['Left', 'Right']), 'Esquerda');
  assert.equal(translateChoice('Left', ['Positive test', 'Negative test']), 'Left');
  assert.equal(translateChoice('Consultand'), 'Consultand');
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

test('semantic keys never trigger legacy fragment replacement or translate data as labels', ctx => {
  const original = globalThis.document;
  ctx.after(() => { globalThis.document = original; });
  globalThis.document = { documentElement: { getAttribute: () => 'pt-BR' } };
  assert.equal(uiText('menu.tools'), 'Ferramentas');
  assert.equal(uiText('draft.people', { count: 1 }), '1 pessoa');
  assert.equal(uiText('draft.people', { count: 3 }), '3 pessoas');
  for (const text of ['Left', 'Positive test', 'family - Consultand', 'Patient menu.tools']) {
    assert.equal(uiText(text), text);
  }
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
  assert.equal(importError(en.importError.noData), ptBR.importError.noData);
  assert.equal(importError('Positive test'), 'Positive test');
});
