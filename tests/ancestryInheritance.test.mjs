import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.Class = globalThis.Class || {
  create(methods) {
    const fn = function () {
      if (this.initialize) {
        this.initialize.apply(this, arguments);
      }
    };
    fn.prototype = methods;
    return fn;
  }
};

if (typeof globalThis.document === 'undefined') {
  globalThis.document = {
    documentElement: { getAttribute: () => 'en' },
    observe() {},
    fire() {}
  };
}

const { default: PedigreeImport } = await import('../src/script/model/import.js');
const { default: PositionedGraph } = await import('../src/script/model/positionedGraph.js');
const { default: DynamicPositionedGraph } = await import('../src/script/model/dynamicGraph.js');
const {
  suggestAncestryFromAncestors,
  formatAncestrySuggestionHint
} = await import('../src/script/model/ancestryInheritance.ts');
const { ancestrySource } = await import('../src/script/view/clinicalLabels.js');
const { t: ui } = await import('../src/script/i18n.js');

function buildFromPED(pedLines) {
  const baseG = PedigreeImport.initFromPED(pedLines.join('\n'), true, false, true);
  const dg = new DynamicPositionedGraph(new PositionedGraph(baseG));
  const byExternalId = {};
  for (let v = 0; v <= dg.getMaxNodeId(); v++) {
    if (dg.isPerson(v) && dg.getProperties(v).externalID) {
      byExternalId[dg.getProperties(v).externalID] = v;
    }
  }
  return { dg, idOf: (ext) => byExternalId[ext] };
}

test('suggestAncestryFromAncestors collects missing ancestries from parents and grandparents in generation order', () => {
  const { dg, idOf } = buildFromPED([
    'FAM prob dad mom 2 1',
    'FAM dad pgf pgm 1 1',
    'FAM mom mgf mgm 2 1',
    'FAM pgf 0 0 1 1',
    'FAM pgm 0 0 2 1',
    'FAM mgf 0 0 1 1',
    'FAM mgm 0 0 2 1'
  ]);

  dg.setProperties(idOf('dad'), { ...dg.getProperties(idOf('dad')), ethnicities: ['Ashkenazi Jewish'] });
  dg.setProperties(idOf('mom'), { ...dg.getProperties(idOf('mom')), ethnicities: ['East Asian', 'European (non-Finnish)'] });
  dg.setProperties(idOf('pgf'), { ...dg.getProperties(idOf('pgf')), ethnicities: ['Ashkenazi Jewish', 'Polish'] });
  dg.setProperties(idOf('mgm'), { ...dg.getProperties(idOf('mgm')), ethnicities: ['Indigenous American'] });

  // Proband already has European (non-Finnish) -> excluded from suggestions
  dg.setProperties(idOf('prob'), { ...dg.getProperties(idOf('prob')), ethnicities: ['European (non-Finnish)'] });

  const suggestions = suggestAncestryFromAncestors(dg, idOf('prob'));
  assert.deepEqual(
    suggestions.map((s) => ({ ancestry: s.ancestry, minDistance: s.minDistance, side: s.side })),
    [
      { ancestry: 'Ashkenazi Jewish', minDistance: 1, side: 'paternal' },
      { ancestry: 'East Asian', minDistance: 1, side: 'maternal' },
      { ancestry: 'Polish', minDistance: 2, side: 'paternal' },
      { ancestry: 'Indigenous American', minDistance: 2, side: 'maternal' }
    ]
  );

  // Founders have no ancestors -> no suggestions
  assert.deepEqual(suggestAncestryFromAncestors(dg, idOf('pgf')), []);
});

test('suggestAncestryFromAncestors respects adoption boundaries (no suggestions from adoptive parents)', () => {
  const { dg, idOf } = buildFromPED([
    'FAM child dad mom 1 1',
    'FAM dad pgf pgm 1 1',
    'FAM mom 0 0 2 1',
    'FAM pgf 0 0 1 1',
    'FAM pgm 0 0 2 1'
  ]);

  dg.setProperties(idOf('pgf'), { ...dg.getProperties(idOf('pgf')), ethnicities: ['Finnish'] });
  dg.setProperties(idOf('dad'), { ...dg.getProperties(idOf('dad')), isAdopted: true, ethnicities: ['South Asian'] });
  dg.setProperties(idOf('mom'), { ...dg.getProperties(idOf('mom')), ethnicities: ['Middle Eastern'] });

  // Adopted-in dad should NOT receive Finnish from his adoptive father pgf
  assert.deepEqual(suggestAncestryFromAncestors(dg, idOf('dad')), []);

  // Biological child of adopted-in dad receives South Asian (dad) and Middle Eastern (mom),
  // but NOT Finnish from dad's adoptive father pgf
  const childSuggestions = suggestAncestryFromAncestors(dg, idOf('child'));
  assert.deepEqual(
    childSuggestions.map((s) => s.ancestry),
    ['South Asian', 'Middle Eastern']
  );
});

test('suggestAncestryFromAncestors follows linked ART gamete donors and supports legacy ashkenazi flag', () => {
  const { dg, idOf } = buildFromPED([
    'FAM child dad mom 2 1',
    'FAM dad gf gm 1 1',
    'FAM donor gf gm 1 1',
    'FAM mom 0 0 2 1',
    'FAM gf 0 0 1 1',
    'FAM gm 0 0 2 1'
  ]);

  dg.setProperties(idOf('donor'), {
    ...dg.getProperties(idOf('donor')),
    artRole: 'donor',
    artKey: 1,
    ashkenazi: true
  });
  dg.setProperties(idOf('dad'), {
    ...dg.getProperties(idOf('dad')),
    ethnicities: ['Finnish'] // social father; donor fills biological paternal slot
  });
  dg.setProperties(idOf('mom'), {
    ...dg.getProperties(idOf('mom')),
    ethnicities: ['East Asian']
  });
  dg.setProperties(idOf('child'), {
    ...dg.getProperties(idOf('child')),
    artLinks: [1]
  });

  const suggestions = suggestAncestryFromAncestors(dg, idOf('child'));
  assert.deepEqual(
    suggestions.map((s) => ({ ancestry: s.ancestry, side: s.side })),
    [
      { ancestry: 'Ashkenazi Jewish', side: 'paternal' },
      { ancestry: 'East Asian', side: 'maternal' }
    ]
  );
});

test('suggestAncestryFromAncestors handles consanguinity (shared ancestor on both sides) without duplicates', () => {
  // First-cousin parents sharing grandparents ggf & ggm
  const { dg, idOf } = buildFromPED([
    'FAM child dad mom 1 1',
    'FAM dad pgf pgm 1 1',
    'FAM mom mgf mgm 2 1',
    'FAM pgf ggf ggm 1 1',
    'FAM mgm ggf ggm 2 1',
    'FAM pgm 0 0 2 1',
    'FAM mgf 0 0 1 1',
    'FAM ggf 0 0 1 1',
    'FAM ggm 0 0 2 1'
  ]);

  dg.setProperties(idOf('ggf'), { ...dg.getProperties(idOf('ggf')), ethnicities: ['Sephardic or Mizrahi Jewish'] });

  const suggestions = suggestAncestryFromAncestors(dg, idOf('child'));
  assert.equal(suggestions.length, 1);
  assert.equal(suggestions[0].ancestry, 'Sephardic or Mizrahi Jewish');
  assert.equal(suggestions[0].minDistance, 3);
  assert.equal(suggestions[0].side, 'both');
});

test('formatAncestrySuggestionHint produces English and Portuguese provenance tooltips', t => {
  assert.equal(formatAncestrySuggestionHint({ minDistance: 1, side: 'paternal' }), 'From father');
  assert.equal(formatAncestrySuggestionHint({ minDistance: 1, side: 'maternal' }), 'From mother');
  assert.equal(formatAncestrySuggestionHint({ minDistance: 1, side: 'both' }), 'From both parents');
  assert.equal(formatAncestrySuggestionHint({ minDistance: 2, side: 'paternal' }), 'From paternal grandparent');
  assert.equal(formatAncestrySuggestionHint({ minDistance: 3, side: 'both' }), 'From paternal and maternal ancestors');

  t.mock.method(document.documentElement, 'getAttribute', () => 'pt-BR');
  assert.equal(formatAncestrySuggestionHint({ minDistance: 1, side: 'paternal' }, ancestrySource), 'Do pai');
  assert.equal(formatAncestrySuggestionHint({ minDistance: 1, side: 'maternal' }, ancestrySource), 'Da mãe');
  assert.equal(formatAncestrySuggestionHint({ minDistance: 2, side: 'maternal' }, ancestrySource), 'De avô/avó materno(a)');
  assert.equal(formatAncestrySuggestionHint({ minDistance: 3, side: 'both' }, ancestrySource), 'De ancestrais paternos e maternos');
  assert.equal(ui('person.ancestors'), 'Dos ancestrais:');
  assert.equal(ui('person.importAll'), 'Importar tudo');
});
