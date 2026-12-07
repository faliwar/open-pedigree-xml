import assert from 'node:assert/strict';
import test from 'node:test';

import { translate } from '../src/script/i18n.js';

test('Portuguese lookup messages remain unchanged when the DOM observer translates them again', () => {
  globalThis.document = { documentElement: { getAttribute: () => 'pt-BR' } };

  try {
    for (const [english, portuguese] of [
      ['Looking up ClinVar & MyVariant.info…', 'Consultando ClinVar e MyVariant.info…'],
      ['Looking up ISCN, ClinGen & UCSC…', 'Consultando ISCN, ClinGen e UCSC…'],
      ['Consultand', 'Consultando(a)']
    ]) {
      assert.equal(translate(english), portuguese);
      assert.equal(translate(portuguese), portuguese);
    }
  } finally {
    delete globalThis.document;
  }
});
