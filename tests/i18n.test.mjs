import assert from 'node:assert/strict';
import test from 'node:test';

import catalogue from '../src/script/locales/pt-BR.json' with { type: 'json' };
import { getLanguage, toPortuguese, translate, translateChoice } from '../src/script/i18n.js';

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
