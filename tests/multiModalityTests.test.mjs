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
} else if (!globalThis.document.documentElement) {
  globalThis.document.documentElement = { getAttribute: () => 'en' };
}

function unescapeXml(s) {
  return String(s ?? '')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

class MiniXmlNode {
  constructor(tagName, attrs = {}) {
    this.tagName = tagName;
    this.attributes = attrs;
    this.children = [];
    this._text = '';
  }
  get textContent() {
    return this._text + this.children.map((c) => c.textContent).join('');
  }
  getAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attributes, name) ? this.attributes[name] : null;
  }
  hasAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attributes, name);
  }
  querySelectorAll(selector) {
    const sel = selector.trim();
    if (sel.startsWith(':scope')) {
      const chain = sel
        .replace(/^:scope\s*>\s*/, '')
        .split(/\s*>\s*/)
        .map((s) => s.trim())
        .filter(Boolean);
      let current = [this];
      for (const tag of chain) {
        const next = [];
        for (const node of current) {
          for (const ch of node.children) {
            if (tag === '*' || ch.tagName === tag) next.push(ch);
          }
        }
        current = next;
      }
      return current;
    }
    const out = [];
    const walk = (n) => {
      for (const ch of n.children) {
        if (ch.tagName === sel) out.push(ch);
        walk(ch);
      }
    };
    walk(this);
    return out;
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
}

function parseMiniXml(xmlText) {
  const root = new MiniXmlNode('#document');
  const stack = [root];
  const tokenRe = /<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<\/([A-Za-z0-9_:-]+)\s*>|<([A-Za-z0-9_:-]+)([^>]*?)(\/?)>|([^<]+)/g;
  let m;
  while ((m = tokenRe.exec(xmlText)) !== null) {
    if (m[1]) {
      if (stack.length > 1) stack.pop();
    } else if (m[2]) {
      const tag = m[2];
      const attrStr = m[3] || '';
      const selfClose = !!m[4];
      const attrs = {};
      const attrRe = /([A-Za-z0-9_:-]+)\s*=\s*"([^"]*)"/g;
      let am;
      while ((am = attrRe.exec(attrStr)) !== null) {
        attrs[am[1]] = unescapeXml(am[2]);
      }
      const node = new MiniXmlNode(tag, attrs);
      stack[stack.length - 1].children.push(node);
      if (!selfClose) stack.push(node);
    } else if (m[5]) {
      const txt = unescapeXml(m[5]);
      if (txt.trim()) stack[stack.length - 1]._text += txt;
    }
  }
  root.documentElement = root.children[0] || null;
  return root;
}

globalThis.DOMParser = class {
  parseFromString(xmlText) {
    return parseMiniXml(xmlText);
  }
};

globalThis.XMLSerializer = class {
  serializeToString(node) {
    return `<${node.tagName}/>`;
  }
};

const {
  normalizeTest,
  normalizeTests,
  testLabel,
  classificationsForTestType,
  isMitochondrialTest
} = await import('../src/script/model/clinicalData.js');
const { parseGeneticText } = await import('../src/script/model/geneticTextParser.js');
const { default: PedigreeImport } = await import('../src/script/model/import.js');
const { default: PositionedGraph } = await import('../src/script/model/positionedGraph.js');
const { default: DynamicPositionedGraph } = await import('../src/script/model/dynamicGraph.js');
const { default: InvitaeConverter } = await import('../src/script/InvitaeConverter.js');

test('clinicalData: every Test type shares one schema and formats its own chart label', () => {
  // Karyotype: ISCN in variant, banding in protein, cell count in zygosity
  const normalKar = normalizeTest({ testType: 'karyotype', variant: '46,XX', protein: 'G-banding', zygosity: '20 metaphases', classification: 'NEG' });
  assert.equal(normalKar.testType, 'karyotype');
  assert.equal(normalKar.zygosity, '20 metaphases');
  assert.equal(testLabel(normalKar), '46,XX');
  assert.equal(testLabel(normalizeTest({ testType: 'karyotype', variant: '47,XY,+21', classification: 'P' })), '47,XY,+21');
  assert.equal(testLabel(normalizeTest({ testType: 'karyotype', variant: '46,XX,t(11;22)(q23;q11.2)', classification: 'BAL' })), '46,XX,t(11;22)(q23;q11.2) bal');

  // Microarray: compact ISCN on the chart
  const digeorge = normalizeTest({ testType: 'array', gene: 'TBX1', variant: 'arr[GRCh38] 22q11.21(18912231_21465672)x1', protein: '2.5 Mb', zygosity: 'x1', classification: 'P' });
  assert.equal(testLabel(digeorge), 'TBX1 arr 22q11.21x1 (2.5 Mb) P');
  assert.equal(testLabel(normalizeTest({ testType: 'array', classification: 'NEG' })), 'CMA −');

  // CNV / dosage (MLPA)
  const dmd = normalizeTest({ testType: 'cnv', gene: 'DMD', variant: 'del ex45-50', protein: 'MLPA', zygosity: 'hemi', classification: 'P' });
  assert.equal(testLabel(dmd), 'DMD del ex45-50 P');

  // Repeat expansion: default motif filled for known loci
  const fmr1 = normalizeTest({ testType: 'repeat', gene: 'fmr1', variant: '29 / 85', classification: 'PRE' });
  assert.equal(fmr1.gene, 'FMR1');
  assert.equal(fmr1.protein, 'CGG');
  assert.equal(testLabel(fmr1), 'FMR1 (CGG) 29/85 premut');
  const c9 = normalizeTest({ testType: 'repeat', gene: 'c9orf72', variant: '2 / >60', classification: 'P' });
  assert.equal(c9.gene, 'C9orf72');
  assert.equal(testLabel(c9), 'C9orf72 (GGGGCC) 2/>60 P');

  // Southern blot
  const sb = normalizeTest({ testType: 'southern', gene: 'FMR1', variant: '>200', protein: 'EcoRI/EagI', zygosity: 'Methylated', classification: 'P' });
  assert.equal(sb.testType, 'southern');
  assert.equal(testLabel(sb), 'FMR1 >200 P');

  // Mitochondrial: heteroplasmy in zygosity, shown on the chart
  const melas = normalizeTest({ gene: 'MT-TL1', variant: 'm.3243A>G', zygosity: '65%', classification: 'P' });
  assert.ok(isMitochondrialTest(melas));
  assert.ok(isMitochondrialTest({ variant: 'm.8344A>G' }));
  assert.ok(!isMitochondrialTest({ gene: 'BRCA1', variant: 'c.68_69del' }));
  assert.ok(!isMitochondrialTest({ testType: 'karyotype', gene: 'MT-TL1' }));
  assert.equal(testLabel(melas), 'MT-TL1 m.3243A>G (65%) P');

  // Sequencing unchanged
  const brca = normalizeTest({ gene: 'brca1', variant: 'c.68_69del', classification: 'P' });
  assert.equal(brca.testType, '');
  assert.equal(testLabel(brca), 'BRCA1 c.68_69del P');

  // Legacy draft fields (category / karyotype / region / allele1) migrate into the unified schema
  const legacy = normalizeTest({ category: 'cnv', cnvType: 'del', region: '22q11.21', copyNumber: '1', size: '2.5 Mb' });
  assert.equal(legacy.testType, 'cnv');
  assert.equal(legacy.variant, 'del 22q11.21');
  assert.equal(legacy.zygosity, 'x1');

  // Blank rows are dropped
  const filtered = normalizeTests([
    { gene: '' },
    { testType: 'karyotype', variant: '', classification: '' },
    { testType: 'array', variant: '', gene: '', classification: '' },
    { testType: 'repeat', gene: '', variant: '' },
    normalKar, digeorge, fmr1, brca, melas
  ]);
  assert.equal(filtered.length, 5);

  // Result options depend on the test type
  assert.ok(classificationsForTestType('repeat').some((c) => c.code === 'PRE'));
  assert.ok(classificationsForTestType('southern').some((c) => c.code === 'INT'));
  assert.ok(classificationsForTestType('karyotype').some((c) => c.code === 'BAL'));
  assert.ok(!classificationsForTestType('').some((c) => c.code === 'BAL'));
  assert.ok(classificationsForTestType('', 'BAL').some((c) => c.code === 'BAL'), 'keeps an existing value');
});

test('Invitae/Progeny XML round-trip keeps testType and the adaptive fields', () => {
  const inputTests = [
    { gene: 'BRCA2', variant: 'c.5946del', protein: 'p.Ser1982ArgfsTer22', zygosity: 'het', classification: 'P', lab: 'Fleury', date: '2024-01-15', comment: 'NM_000059.4' },
    { testType: 'karyotype', variant: '46,XX,t(11;22)(q23;q11.2)', protein: 'G-banding', zygosity: '20 metaphases', classification: 'BAL', lab: 'DASA', date: '2023-11-10' },
    { testType: 'array', gene: 'TBX1', variant: 'arr[GRCh38] 22q11.21(18912231_21465672)x1', protein: '2.5 Mb', zygosity: 'x1', classification: 'P', lab: 'Mendelics' },
    { testType: 'repeat', gene: 'FMR1', variant: '29 / 88', protein: 'CGG', classification: 'PRE', lab: 'Invitae' },
    { testType: 'southern', gene: 'FMR1', variant: '>200', protein: 'EcoRI/EagI', zygosity: 'Methylated', classification: 'P' },
    { gene: 'MT-TL1', variant: 'm.3243A>G', protein: 'tRNA-Leu', zygosity: '65%', classification: 'P' }
  ];

  const baseG = PedigreeImport.initFromPhenotipsInternal([
    { name: 'proband', properties: { fName: 'Clara', gender: 'F', geneticTests: normalizeTests(inputTests) } }
  ]);
  const dg = new DynamicPositionedGraph(new PositionedGraph(baseG));
  const xml = InvitaeConverter.exportAsInvitaeXML({ GG: dg.DG.GG.makeGWithCollapsedMultiRankEdges() }, 'all');

  assert.ok(xml.includes('testType="karyotype"'));
  assert.ok(xml.includes('testType="array"'));
  assert.ok(xml.includes('testType="repeat"'));
  assert.ok(xml.includes('testType="southern"'));

  const imported = normalizeTests(InvitaeConverter.initFromInvitaeXML(xml).properties[0].geneticTests);
  assert.equal(imported.length, 6);
  const strip = (t) => ({ gene: t.gene, testType: t.testType, variant: t.variant, protein: t.protein, zygosity: t.zygosity, classification: t.classification });
  normalizeTests(inputTests).forEach((t, i) => assert.deepEqual(strip(imported[i]), strip(t), 'test ' + i));
});

test('parseGeneticText fills the same fields for karyotype, array, CNV, repeat, Southern blot and mtDNA reports', () => {
  const kar1 = parseGeneticText('Cariótipo banda G: 47,XY,+21. 20 metáfases analisadas. Laboratório: Fleury, 10/05/2024.');
  assert.equal(kar1.length, 1);
  assert.equal(kar1[0].testType, 'karyotype');
  assert.equal(kar1[0].variant, '47,XY,+21');
  assert.equal(kar1[0].protein, 'G-banding');
  assert.equal(kar1[0].zygosity, '20 metaphases');
  assert.equal(kar1[0].classification, 'P');
  assert.equal(kar1[0].lab, 'Fleury');
  assert.equal(kar1[0].date, '2024-05-10');

  const kar2 = parseGeneticText('Karyotype: 46,XX,t(11;22)(q23;q11.2)');
  assert.equal(kar2[0].testType, 'karyotype');
  assert.equal(kar2[0].classification, 'BAL');

  const kar3 = parseGeneticText('Cariótipo 46,XX normal.');
  assert.equal(kar3[0].variant, '46,XX');
  assert.equal(kar3[0].classification, 'NEG');

  const mos = parseGeneticText('Cariótipo: mos 45,X[15]/46,XX[15]');
  assert.equal(mos[0].testType, 'karyotype');
  assert.equal(mos[0].zygosity, 'mos [15]/[15]');

  const cnv1 = parseGeneticText('CGH-array: arr[GRCh38] 22q11.21(18912231_21465672)x1, deleção de 2,5 Mb envolvendo TBX1, patogênica.');
  assert.equal(cnv1.length, 1);
  assert.equal(cnv1[0].testType, 'array');
  assert.equal(cnv1[0].variant, 'arr[GRCh38] 22q11.21(18912231_21465672)x1');
  assert.equal(cnv1[0].protein, '2.5 Mb');
  assert.equal(cnv1[0].zygosity, 'x1');
  assert.equal(cnv1[0].gene, 'TBX1');
  assert.equal(cnv1[0].classification, 'P');

  const cnv2 = parseGeneticText('CMA sem alterações patogênicas.');
  assert.equal(cnv2.length, 1);
  assert.equal(cnv2[0].testType, 'array');
  assert.equal(cnv2[0].classification, 'NEG');

  const mlpa = parseGeneticText('MLPA: microdeleção em 17p12 envolvendo PMP22, patogênica.');
  assert.equal(mlpa[0].testType, 'cnv');
  assert.equal(mlpa[0].variant, 'del 17p12');
  assert.equal(mlpa[0].protein, 'MLPA');
  assert.equal(mlpa[0].zygosity, 'x1');

  const rep1 = parseGeneticText('Pesquisa de X Frágil (FMR1): 29 / 85 repetições CGG (pré-mutação).');
  assert.equal(rep1.length, 1);
  assert.equal(rep1[0].testType, 'repeat');
  assert.equal(rep1[0].gene, 'FMR1');
  assert.equal(rep1[0].protein, 'CGG');
  assert.equal(rep1[0].variant, '29 / 85');
  assert.equal(rep1[0].classification, 'PRE');

  const rep2 = parseGeneticText('FXN: 80 e 120 repetições GAA, expansão patogênica.');
  assert.equal(rep2[0].gene, 'FXN');
  assert.equal(rep2[0].protein, 'GAA');
  assert.equal(rep2[0].variant, '80 / 120');
  assert.equal(rep2[0].classification, 'P');

  const sb = parseGeneticText('Southern blot FMR1: alelo >200 repetições CGG, metilado (mutação completa).');
  assert.equal(sb[0].testType, 'southern');
  assert.equal(sb[0].gene, 'FMR1');
  assert.equal(sb[0].zygosity, 'Methylated');
  assert.equal(sb[0].classification, 'P');

  const mt = parseGeneticText('MT-TL1 m.3243A>G em heteroplasmia de 65% no sangue, patogênica.');
  assert.equal(mt.length, 1);
  assert.equal(mt[0].gene, 'MT-TL1');
  assert.equal(mt[0].variant, 'm.3243A>G');
  assert.equal(mt[0].zygosity, '65%');
  assert.equal(mt[0].classification, 'P');

  const homo = parseGeneticText('MT-ND4 m.11778G>A em homoplasmia, patogênica (LHON).');
  assert.equal(homo[0].zygosity, 'Homoplasmy (100%)');
});
