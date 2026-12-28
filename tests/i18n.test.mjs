import assert from 'node:assert/strict';
import test from 'node:test';

import { translate } from '../src/script/i18n.js';

test('Portuguese lookup messages remain unchanged when the DOM observer translates them again', () => {
  globalThis.document = { documentElement: { getAttribute: () => 'pt-BR' } };

  try {
    for (const [english, portuguese] of [
      ['Looking up ClinVar & MyVariant.info…', 'Consultando ClinVar e MyVariant.info…'],
      ['Looking up ISCN, ClinGen & UCSC…', 'Consultando ISCN, ClinGen e UCSC…'],
      ['Consultand', 'Consultando(a)'],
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
