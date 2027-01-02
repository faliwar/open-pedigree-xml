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
const { checkCanRiskReadiness, exportAsCanRisk, CANRISK_COLUMNS } = await import('../src/script/model/canRiskExport.js');
const { toPortuguese } = await import('../src/script/i18n.js');

function setupMockEditor(pedLines, nodeMetaByExt = {}) {
  const baseG = PedigreeImport.initFromPED(pedLines.join('\n'), true, false, true);
  const dg = new DynamicPositionedGraph(new PositionedGraph(baseG));
  const byExternalId = {};
  const nodes = {};

  for (let v = 0; v <= dg.getMaxNodeId(); v++) {
    if (!dg.isPerson(v)) continue;
    const props = dg.getProperties(v) || {};
    const ext = props.externalID || String(v);
    byExternalId[ext] = v;
    const meta = nodeMetaByExt[ext] || {};
    nodes[v] = {
      getID: () => v,
      getX: () => (dg.getPositionX ? dg.getPositionX(v) : v * 10),
      getY: () => (dg.getPositionY ? dg.getPositionY(v) : 0),
      isVirtual: () => false,
      isHiddenBranch: () => false,
      getName: () => meta.name || ext,
      getLifeStatus: () => meta.lifeStatus || 'alive',
      getBirthDate: () => meta.birthDate || null,
      getDeathDate: () => meta.deathDate || null,
      getAgeAtDeath: () => meta.ageAtDeath || '',
      getDisorders: () => meta.disorders || [],
      getDisorderDetail: (d) => (meta.disorderDetails && meta.disorderDetails[d]) || null,
      getGeneticTests: () => meta.geneticTests || [],
      getAshkenazi: () => !!meta.ashkenazi,
      isAdopted: () => !!meta.isAdopted
    };
  }

  globalThis.editor = {
    getGraph: () => dg,
    getNode: (id) => nodes[id] || null,
    getDisorderLegend: () => ({
      getDisorder: (id) => ({ getName: () => String(id).replace(/__/g, ' ') })
    })
  };
  return { dg, idOf: (ext) => byExternalId[ext] };
}

test('checkCanRiskReadiness reports missing target age, cancer diagnosis age, breast receptors, and relative ages', () => {
  const { idOf } = setupMockEditor(
    [
      'FAM prob dad mom 2 1',
      'FAM dad 0 0 1 1',
      'FAM mom 0 0 2 2'
    ],
    {
      mom: {
        disorders: ['Breast__cancer'],
        disorderDetails: {}
      }
    }
  );

  const report = checkCanRiskReadiness({ targetId: idOf('prob') });
  const keys = report.items.map((i) => i.key);
  assert.ok(keys.includes('target_missing_age'), 'flags missing target age as error');
  assert.equal(report.items.find((i) => i.key === 'target_missing_age').severity, 'error');
  assert.ok(keys.includes('missing_cancer_age'), 'flags breast cancer without diagnosis age');
  assert.ok(keys.includes('missing_breast_receptors'), 'flags breast cancer without ER/PR/HER2');
  assert.ok(keys.includes('missing_relative_ages'), 'flags relatives without age / birth date');
  assert.ok(keys.includes('target_ashkenazi_unrecorded'), 'shows the selected person’s default ancestry flag');
  assert.ok(keys.includes('genetic_tests_reminder'), 'separately reminds about genetic tests');
});

test('checkCanRiskReadiness reports ready (no errors or warnings) when key CanRisk data is complete', () => {
  const { idOf } = setupMockEditor(
    [
      'FAM prob dad mom 2 1',
      'FAM dad 0 0 1 1',
      'FAM mom 0 0 2 2'
    ],
    {
      prob: {
        birthDate: new Date(1990, 4, 10),
        ashkenazi: true,
        geneticTests: [{ gene: 'BRCA1', classification: 'NEG', testType: '' }]
      },
      dad: {
        lifeStatus: 'deceased',
        ageAtDeath: '72'
      },
      mom: {
        birthDate: new Date(1960, 2, 15),
        disorders: ['Breast__cancer'],
        disorderDetails: {
          Breast__cancer: {
            atdiag: '48',
            fields: [
              { name: 'ER', value: 'Negative' },
              { name: 'PR', value: 'Negative' },
              { name: 'HER2', value: 'Negative' }
            ]
          }
        }
      }
    }
  );

  const report = checkCanRiskReadiness({ targetId: idOf('prob') });
  const actionable = report.items.filter((i) => i.severity === 'error' || i.severity === 'warn');
  assert.deepEqual(actionable, [], 'no errors or warnings when ages, cancer ages, and receptors are filled in');
  assert.equal(report.items[0].key, 'canrisk_site_reminder');

  // Verify Portuguese translations exist
  assert.equal(toPortuguese('Before exporting to CanRisk, check these items:'), 'Antes de exportar para o CanRisk, confira estes itens:');
  assert.equal(toPortuguese('Ready for CanRisk export'), 'Pronto para exportação CanRisk');
  assert.equal(toPortuguese('Add breast tumor receptors (ER, PR, HER2) in Clinical details'), 'Informe os receptores do tumor de mama (ER, PR, HER2) em Detalhes clínicos');
});

test('CanRisk retains the diagnosis age and receptor warning while a MONDO label is unavailable', () => {
  const id = 'MONDO__0007254';
  const { idOf } = setupMockEditor(['FAM prob dad mom 2 1', 'FAM dad 0 0 1 1', 'FAM mom 0 0 2 1'], {
    prob: {
      birthDate: new Date(1960, 2, 15),
      disorders: [id],
      disorderDetails: { [id]: { ontologyLabel: 'Breast cancer', atdiag: '48' } }
    }
  });
  const targetId = idOf('prob');
  for (const name of ['loading...', null, 'MONDO:0007254', 'Breast cancer']) {
    editor.getDisorderLegend = () => ({ getDisorder: () => ({ getName: () => name }) });
    const row = exportAsCanRisk({ targetId }).text.trimEnd().split('\n')
      .slice(2).map(line => line.split('\t')).find(r => r[2] === '1');
    assert.equal(row[CANRISK_COLUMNS.indexOf('BC1')], '48');
    const { items } = checkCanRiskReadiness({ targetId });
    assert.ok(items.some(item => item.key === 'missing_breast_receptors'));
    assert.ok(!items.some(item => item.key === 'missing_cancer_age'));
  }
});

test('CanRisk warns about a biological ancestor without changing the selected target row', () => {
  const ped = [
    'FAM prob dad mom 2 1',
    'FAM dad 0 0 1 1',
    'FAM mom grandpa grandma 2 1',
    'FAM grandpa 0 0 1 1',
    'FAM grandma 0 0 2 1'
  ];
  const birthDate = new Date(1960, 2, 15);
  const meta = {
    prob: { birthDate: new Date(1990, 4, 10) },
    dad: { birthDate, geneticTests: [{ gene: 'BRCA1', classification: 'NEG', testType: '' }] },
    mom: { birthDate },
    grandpa: { birthDate: new Date(1930, 2, 15) },
    grandma: { birthDate: new Date(1930, 2, 15), ashkenazi: true }
  };
  const ashknIndex = CANRISK_COLUMNS.indexOf('Ashkn');
  const targetFlag = (targetId) => exportAsCanRisk({ targetId }).text.trimEnd().split('\n')
    .slice(2).map(row => row.split('\t')).find(row => row[2] === '1')[ashknIndex];

  let { idOf } = setupMockEditor(ped, meta);
  for (const name of ['prob', 'mom']) {
    const targetId = idOf(name);
    const report = checkCanRiskReadiness({ targetId });
    const warning = report.items.find(item => item.key === 'target_ashkenazi_ancestor');
    assert.equal(warning?.severity, 'warn', 'a negative BRCA1 result must not hide the ancestry warning');
    const ancestorLabel = checkCanRiskReadiness({ targetId: idOf('grandma') }).targetLabel;
    assert.deepEqual(warning.people, [ancestorLabel]);
    assert.equal(targetFlag(targetId), '0', 'review never changes the exported flag');
    assert.equal(editor.getNode(targetId).getAshkenazi(), false, 'review never changes the record');
  }
  assert.equal(targetFlag(idOf('grandma')), '1');

  const unrelated = checkCanRiskReadiness({ targetId: idOf('dad') }).items;
  assert.ok(!unrelated.some(item => item.key === 'target_ashkenazi_ancestor'));
  assert.equal(unrelated.find(item => item.key === 'target_ashkenazi_unrecorded')?.severity, 'info');

  delete meta.dad.geneticTests;
  assert.ok(checkCanRiskReadiness({ targetId: idOf('prob') }).items
    .some(item => item.key === 'target_ashkenazi_ancestor'));

  meta.prob.ashkenazi = true;
  const targetId = idOf('prob');
  assert.ok(!checkCanRiskReadiness({ targetId }).items.some(item => item.key.startsWith('target_ashkenazi')));
  assert.equal(targetFlag(targetId), '1');
});

test('CanRisk localizes only the warnings and preserves literal diagnoses and file data', async t => {
  const { t: ui } = await import('../src/script/i18n.js');
  const diagnosis = 'Consultand cancer $& {person} {{count}}';
  const { idOf } = setupMockEditor(['FAM prob dad mom 2 1', 'FAM dad 0 0 1 1', 'FAM mom 0 0 2 2'], {
    mom: { disorders: [diagnosis, 'Breast cancer in situ'] }
  });
  const targetId = idOf('prob');
  const english = exportAsCanRisk({ targetId });
  t.mock.method(document.documentElement, 'getAttribute', () => 'pt-BR');
  const localize = key => ui('canRiskWarning.' + key);
  const portuguese = exportAsCanRisk({ targetId, message: localize });
  assert.equal(portuguese.text, english.text);
  assert.equal(portuguese.count, english.count);
  assert.ok(english.warnings.some(w => w.startsWith(diagnosis + ': not one of the cancers')));
  assert.ok(portuguese.warnings.some(w => w.startsWith(diagnosis + ': não é um dos cânceres')));
  assert.ok(portuguese.warnings.some(w => w.endsWith('Breast cancer in situ é in situ e não foi contabilizado.')));
  assert.throws(() => exportAsCanRisk({ targetId: -1, message: localize }), /A pessoa escolhida/);
});
