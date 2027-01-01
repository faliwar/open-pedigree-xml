import test from 'node:test';
import assert from 'node:assert/strict';
import { createHpoLink, createMondoLink } from '../src/script/view/ontologyLink.js';

test('coded phenotypes get a safe, localized link to their canonical HPO entry', () => {
  const original = globalThis.document;
  let lang = 'pt-BR';
  globalThis.document = {
    documentElement: { getAttribute: () => lang },
    createElement(tag) {
      return { tag, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } };
    }
  };

  try {
    for (const id of ['HP:0001250', 'HP_C_0001250', 'hp__0001250']) {
      const link = createHpoLink(id, 'Convulsão');
      assert.equal(link.tag, 'a');
      assert.equal(link.attrs['data-no-translate'], '1');
      assert.equal(link.href, 'https://monarchinitiative.org/HP%3A0001250');
      assert.equal(link.target, '_blank');
      assert.equal(link.rel, 'noopener noreferrer');
      assert.equal(link.title, 'Abrir ficha HPO: HP:0001250');
      assert.equal(link.textContent, 'Convulsão');
    }
    for (const value of ['Convulsões', 'HP:01250', 'MONDO:0001250', 'https://example.org/HP:0001250', null]) {
      assert.equal(createHpoLink(value), null);
    }
    lang = 'en';
    assert.equal(createHpoLink('HP:0001263').title, 'Open HPO term: HP:0001263');
  } finally {
    globalThis.document = original;
  }
});

test('a MONDO link keeps the display name and uses only a canonical ontology ID in its URL', () => {
  const original = globalThis.document;
  globalThis.document = {
    documentElement: { getAttribute: () => 'en' },
    createElement: tag => ({ tag, setAttribute(k, v) { this[k] = v; } })
  };
  try {
    const link = createMondoLink('MONDO__0005277', 'Enxaqueca');
    assert.equal(link.textContent, 'Enxaqueca');
    assert.equal(link['data-no-translate'], '1');
    assert.equal(link.href, 'https://monarchinitiative.org/MONDO%3A0005277');
    assert.equal(link.target, '_blank');
    assert.equal(link.rel, 'noopener noreferrer');
    assert.equal(link.title, 'Open MONDO term: MONDO:0005277');
    assert.equal(createMondoLink('Migraine'), null);
    assert.equal(createMondoLink('HP:0002076'), null);
  } finally {
    globalThis.document = original;
  }
});
