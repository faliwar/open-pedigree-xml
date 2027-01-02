import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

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

const {
  SYMBOL_CATALOG,
  collectUsedPedigreeSymbols,
  measureSymbolLegend,
  drawSymbolLegend
} = await import('../src/script/model/pdfSymbolLegend.ts');
const { toPortuguese } = await import('../src/script/i18n.js');
const { default: PedigreeImport } = await import('../src/script/model/import.js');
const { default: PositionedGraph } = await import('../src/script/model/positionedGraph.js');
const { default: DynamicPositionedGraph } = await import('../src/script/model/dynamicGraph.js');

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

test('PDF symbol legend option is unchecked by default in ExportSelector and exportAsPDF', () => {
  const exportSelectorJs = fs.readFileSync(new URL('../src/script/view/exportSelector.js', import.meta.url), 'utf8');
  const exportJs = fs.readFileSync(new URL('../src/script/model/export.js', import.meta.url), 'utf8');

  const inputMatch = exportSelectorJs.match(/new Element\('input',\s*\{[^}]*'name':\s*'pdf-symbol-legend'[^}]*\}\)/);
  assert.ok(inputMatch, 'pdf-symbol-legend checkbox exists in ExportSelector');
  assert.ok(!/checked/.test(inputMatch[0]), 'pdf-symbol-legend is unchecked by default');
  assert.match(exportJs, /includeSymbolLegend\s*=\s*false/, 'exportAsPDF defaults includeSymbolLegend to false');
});

test('collectUsedPedigreeSymbols returns only symbols present in a simple trio and ignores virtual single-parent placeholders', () => {
  const { dg: trio } = buildFromPED([
    'FAM p f m 2 1',
    'FAM f 0 0 1 1',
    'FAM m 0 0 2 1'
  ]);
  assert.deepEqual(
    collectUsedPedigreeSymbols(trio.DG).map((s) => s.id),
    ['male', 'female', 'proband']
  );

  // Single-parent family: addNewChildWithoutPartner inserts an internal isVirtualParent node with gender 'U';
  // it must NOT pollute the legend with 'unknown_sex'.
  const { dg: singleMom } = buildFromPED(['FAM mom 0 0 2 1']);
  singleMom.addNewChildWithoutPartner(0, { gender: 'F' }, 1);
  const singleParentIds = collectUsedPedigreeSymbols(singleMom.DG).map((s) => s.id);
  assert.deepEqual(singleParentIds, ['female', 'proband']);
  assert.ok(!singleParentIds.includes('unknown_sex'));
});

test('collectUsedPedigreeSymbols detects rich clinical, relationship, twin, and Bennett 2022 symbols dynamically and respects hidden branches', () => {
  // First-cousin consanguineous pedigree with MZ twins, carrier, pre-symptomatic, deceased, adopted-in, and AFAB
  const { dg, idOf } = buildFromPED([
    'FAM prob dad mom 1 2',
    'FAM twin2 dad mom 1 1',
    'FAM adop dad mom 2 1',
    'FAM dad pgf pgm 1 1',
    'FAM mom mgf mgm 2 1',
    'FAM pgf ggf ggm 1 1',
    'FAM mgm ggf ggm 2 1',
    'FAM pgm 0 0 2 1',
    'FAM mgf 0 0 1 1',
    'FAM ggf 0 0 1 1',
    'FAM ggm 0 0 2 1'
  ]);

  dg.setProperties(idOf('prob'), {
    ...dg.getProperties(idOf('prob')),
    probandFlag: true,
    sexAtBirth: 'AFAB',
    twinGroup: 0,
    monozygotic: true
  });
  dg.setProperties(idOf('twin2'), {
    ...dg.getProperties(idOf('twin2')),
    sexAtBirth: 'AFAB',
    carrierStatus: 'presymptomatic',
    twinGroup: 0,
    monozygotic: true
  });
  dg.setProperties(idOf('adop'), {
    ...dg.getProperties(idOf('adop')),
    isAdopted: true,
    evaluated: '*'
  });
  dg.setProperties(idOf('mom'), {
    ...dg.getProperties(idOf('mom')),
    carrierStatus: 'carrier'
  });
  dg.setProperties(idOf('mgf'), {
    ...dg.getProperties(idOf('mgf')),
    historyUnknown: true
  });
  dg.setProperties(idOf('ggf'), {
    ...dg.getProperties(idOf('ggf')),
    lifeStatus: 'deceased'
  });

  const syms = collectUsedPedigreeSymbols(dg.DG);
  const ids = syms.map((s) => s.id);
  assert.deepEqual(ids, [
    'male',
    'female',
    'affected',
    'carrier',
    'presymptomatic',
    'deceased',
    'proband',
    'evaluated',
    'consanguinity',
    'mz_twins',
    'adopted_in',
    'unknown_fhx',
    'sex_at_birth'
  ]);
  const sabEntry = syms.find((s) => s.id === 'sex_at_birth');
  assert.equal(sabEntry.codesText, 'AFAB');

  // Hiding mgf (the only node with historyUnknown) removes 'unknown_fhx' from the dynamic legend
  const mgfId = idOf('mgf');
  const withoutMgf = collectUsedPedigreeSymbols(dg.DG, { isHidden: (id) => id === mgfId }).map((s) => s.id);
  assert.ok(!withoutMgf.includes('unknown_fhx'));
});

test('measureSymbolLegend and drawSymbolLegend render all catalog symbols in PDFKit (color, B&W, and pt-BR) on a single page', async () => {
  const { default: PDFDocument } = await import('pdfkit');

  for (const blackAndWhite of [false, true]) {
    const doc = new PDFDocument({
      compress: false,
      size: 'A4',
      layout: 'landscape',
      bufferPages: true,
      margins: { top: 0, bottom: 0, left: 0, right: 0 }
    });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    const done = new Promise((resolve) => doc.on('end', resolve));

    const contentWidth = doc.page.width - 56;
    const allItems = SYMBOL_CATALOG.map((c) => (
      c.id === 'sex_at_birth' ? { ...c, codeSample: 'AFAB', codesText: 'AMAB/AFAB' } : { ...c }
    ));

    const layout = measureSymbolLegend(doc, allItems, contentWidth, toPortuguese);
    assert.ok(layout.height > 20, 'reserves positive height');
    assert.ok(layout.rows.length >= 2, 'wraps all 29 symbols cleanly across multiple rows');
    assert.equal(layout.titleText, 'Símbolos:');

    const y = doc.page.height - 48 - layout.height;
    drawSymbolLegend(doc, layout, 28, y, contentWidth, { blackAndWhite });
    assert.equal(doc.bufferedPageRange().count, 1, 'never spills onto an extra blank page');
    doc.end();
    await done;

    const cellTexts = layout.rows.flat().map((c) => c.text);
    assert.ok(cellTexts.includes('Feminino'), 'translates Female -> Feminino');
    assert.ok(cellTexts.includes('Consanguinidade'), 'translates Consanguinity -> Consanguinidade');
    assert.ok(cellTexts.includes('Sexo designado ao nascer (AMAB/AFAB)'), 'includes dynamic AMAB/AFAB codes');

    const rawPdf = Buffer.concat(chunks).toString('latin1').toLowerCase();
    const hexOf = (s) => Buffer.from(s, 'latin1').toString('hex').toLowerCase();
    assert.ok(rawPdf.includes(hexOf('Consanguinidade')), 'renders translated Portuguese labels into PDF stream');
    assert.ok(rawPdf.includes(hexOf('Símbolos:')), 'renders accented Portuguese title in WinAnsi hex');
  }
});

test('the PDF symbol catalogue matches the i18next labels and preserves unknown values', async t => {
  const { presetLabels } = await import('../src/script/i18n.js');
  const label = presetLabels('pdfSymbol');
  t.mock.method(document.documentElement, 'getAttribute', () => 'pt-BR');
  for (const symbol of SYMBOL_CATALOG) {
    assert.equal(label(symbol.label), toPortuguese(symbol.label), symbol.id);
  }
  assert.equal(label('Symbols'), 'Símbolos');
  assert.equal(label('Consultand - AMAB'), 'Consultand - AMAB');
});
