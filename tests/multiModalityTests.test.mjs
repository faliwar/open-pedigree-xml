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
  TEST_TYPES,
  splitTranscriptVariant,
  normalizeTest,
  normalizeTests,
  toShortProtein,
  extractStrAlleles,
  testLabel,
  formatPersonTestsForChart,
  formatPersonTestEntriesForChart,
  classificationsForTestType,
  isMitochondrialTest
} = await import('../src/script/model/clinicalData.ts');
const { parseGeneticText } = await import('../src/script/model/geneticTextParser.ts');
const { default: PedigreeImport } = await import('../src/script/model/import.js');
const { default: PositionedGraph } = await import('../src/script/model/positionedGraph.js');
const { default: DynamicPositionedGraph } = await import('../src/script/model/dynamicGraph.js');
const { default: InvitaeConverter } = await import('../src/script/InvitaeConverter.js');

test('clinicalData: exposes 3 Test types and formats molecular, mtDNA, and cytogenetics/ISCN labels', () => {
  assert.deepEqual(TEST_TYPES.map((t) => t.code), ['', 'targeted', 'cytogenetics']);

  // 1) Cytogenetics / Microarray (ISCN): gene is omitted, ISCN in variant, technique in protein, metaphases/state in zygosity
  const normalKar = normalizeTest({ testType: 'cytogenetics', gene: 'IGNORED', variant: '46,XX', protein: '550 bphs', method: 'G-banding', zygosity: '20 metaphases', classification: 'NEG' });
  assert.equal(normalKar.testType, 'cytogenetics');
  assert.equal(normalKar.gene, '');
  assert.equal(normalKar.zygosity, '20 metaphases');
  assert.equal(testLabel(normalKar), '46,XX');
  assert.equal(testLabel(normalizeTest({ testType: 'cytogenetics', variant: '47,XY,+21', classification: 'P' })), '47,XY,+21');
  assert.equal(testLabel(normalizeTest({ testType: 'cytogenetics', variant: '46,XX,t(11;22)(q23;q11.2)', zygosity: 'Balanced carrier', classification: 'BAL' })), '46,XX,t(11;22)(q23;q11.2) bal');

  // Microarray ISCN compacts nicely on chart
  const digeorge = normalizeTest({ testType: 'cytogenetics', variant: 'arr[GRCh38] 22q11.21(18912231_21465672)x1', protein: '2.5 Mb', method: 'SNP-array', zygosity: 'Non-mosaic', classification: 'P' });
  assert.equal(testLabel(digeorge), 'arr 22q11.21x1 P');
  assert.equal(testLabel(normalizeTest({ testType: 'cytogenetics', method: 'SNP-array', classification: 'NEG' })), 'SNP-array −');

  // 2) Molecular / Sequencing covers SNVs, single-gene CNVs, and repeat expansions in HGVS
  // Smart auto-split on transcript-prefixed HGVS (RefSeq & Ensembl) while keeping pedigree label clean
  assert.deepEqual(splitTranscriptVariant('NM_000492.4:c.1521_1523del'), { transcript: 'NM_000492.4', variant: 'c.1521_1523del' });
  assert.deepEqual(splitTranscriptVariant('ENST00000003084.11:c.1521_1523del'), { transcript: 'ENST00000003084.11', variant: 'c.1521_1523del' });
  const cftr = normalizeTest({ gene: 'CFTR', variant: 'NM_000492.4:c.1521_1523del', method: 'Gene panel', classification: 'P' });
  assert.equal(cftr.transcript, 'NM_000492.4');
  assert.equal(cftr.variant, 'c.1521_1523del');
  assert.equal(cftr.method, 'Gene panel');
  assert.equal(testLabel(cftr), 'CFTR c.1521_1523del P');

  const brca = normalizeTest({ gene: 'brca1', variant: 'c.181T>G', protein: 'p.Cys61Gly', zygosity: 'het', classification: 'P' });
  assert.equal(brca.testType, '');
  assert.equal(testLabel(brca), 'BRCA1 c.181T>G P');

  const dmd = normalizeTest({ gene: 'DMD', variant: 'c.6439_6614del', zygosity: 'hemi', classification: 'P' });
  assert.equal(testLabel(dmd), 'DMD c.6439_6614del P');

  const htt = normalizeTest({ testType: 'targeted', gene: 'HTT', variant: 'c.52CAG', classification: 'P' });
  assert.equal(htt.testType, 'targeted');
  assert.equal(testLabel(htt), 'HTT c.52CAG P');

  // Mitochondrial: heteroplasmy in zygosity, shown on the chart
  const melas = normalizeTest({ gene: 'MT-TL1', variant: 'm.3243A>G', zygosity: '65%', classification: 'P' });
  assert.ok(isMitochondrialTest(melas));
  assert.ok(isMitochondrialTest({ variant: 'm.8344A>G' }));
  assert.ok(!isMitochondrialTest({ gene: 'BRCA1', variant: 'c.68_69del' }));
  assert.ok(!isMitochondrialTest({ testType: 'cytogenetics', variant: '46,XX' }));
  assert.equal(testLabel(melas), 'MT-TL1 m.3243A>G (65%) P');

  // Legacy types normalize cleanly into the 3 options
  assert.equal(normalizeTest({ testType: 'karyotype', variant: '46,XY', classification: 'NEG' }).testType, 'cytogenetics');
  assert.equal(normalizeTest({ testType: 'array', variant: 'arr 22q11.21x1', classification: 'P' }).testType, 'cytogenetics');
  assert.equal(normalizeTest({ testType: 'cnv', gene: 'DMD', variant: 'del ex45-50', classification: 'P' }).testType, '');
  assert.equal(normalizeTest({ testType: 'repeat', gene: 'FMR1', variant: '29 / 85', classification: 'PRE' }).testType, '');

  // Blank rows are dropped
  const filtered = normalizeTests([
    { gene: '' },
    { testType: 'cytogenetics', variant: '', protein: '', classification: '' },
    normalKar, digeorge, brca, melas, htt
  ]);
  assert.equal(filtered.length, 5);

  // Result options depend on test type
  assert.ok(classificationsForTestType('cytogenetics').some((c) => c.code === 'BAL'));
  assert.ok(classificationsForTestType('').some((c) => c.code === 'PRE'));
  assert.ok(!classificationsForTestType('').some((c) => c.code === 'BAL'));
  assert.ok(classificationsForTestType('', 'BAL').some((c) => c.code === 'BAL'), 'keeps an existing value');
});

test('Invitae/Progeny XML round-trip preserves the 3 test types and adaptive fields', () => {
  const inputTests = [
    { gene: 'BRCA2', transcript: 'NM_000059.4', variant: 'c.5946del', protein: 'p.Ser1982ArgfsTer22', zygosity: 'het', method: 'WES', classification: 'P', lab: 'Fleury', date: '2024-01-15' },
    { testType: 'targeted', gene: 'HTT', variant: 'c.52CAG', zygosity: 'het', classification: 'P', lab: 'DASA' },
    { testType: 'cytogenetics', variant: '46,XX,t(11;22)(q23;q11.2)', protein: 'G-banding', zygosity: 'Balanced carrier', classification: 'BAL', lab: 'DASA', date: '2023-11-10' },
    { testType: 'cytogenetics', variant: 'arr[GRCh38] 22q11.21(18912231_21465672)x1', protein: 'SNP-array', zygosity: 'Non-mosaic', classification: 'P', lab: 'Mendelics' },
    { gene: 'MT-TL1', variant: 'm.3243A>G', protein: 'tRNA-Leu', zygosity: '65%', classification: 'P' }
  ];

  const baseG = PedigreeImport.initFromPhenotipsInternal([
    { name: 'proband', properties: { fName: 'Clara', gender: 'F', geneticTests: normalizeTests(inputTests) } }
  ]);
  const dg = new DynamicPositionedGraph(new PositionedGraph(baseG));
  const xml = InvitaeConverter.exportAsInvitaeXML({ GG: dg.DG.GG.makeGWithCollapsedMultiRankEdges() }, 'all');

  assert.ok(xml.includes('testType="targeted"'));
  assert.ok(xml.includes('testType="cytogenetics"'));

  const imported = normalizeTests(InvitaeConverter.initFromInvitaeXML(xml).properties[0].geneticTests);
  assert.equal(imported.length, 5);
  const strip = (t) => ({ gene: t.gene, transcript: t.transcript, testType: t.testType, variant: t.variant, protein: t.protein, zygosity: t.zygosity, method: t.method, classification: t.classification });
  normalizeTests(inputTests).forEach((t, i) => assert.deepEqual(strip(imported[i]), strip(t), 'test ' + i));
});

test('parseGeneticText extracts cytogenetics/ISCN, single-gene CNV/repeats, and mtDNA into the 3 test types', () => {
  const kar1 = parseGeneticText('Cariótipo banda G: 47,XY,+21. 20 metáfases analisadas. Laboratório: Fleury, 10/05/2024.');
  assert.equal(kar1.length, 1);
  assert.equal(kar1[0].testType, 'cytogenetics');
  assert.equal(kar1[0].gene, '');
  assert.equal(kar1[0].variant, '47,XY,+21');
  assert.equal(kar1[0].method, 'G-banding');
  assert.equal(kar1[0].zygosity, '20 metaphases');
  assert.equal(kar1[0].classification, 'P');

  const kar2 = parseGeneticText('Karyotype: 46,XX,t(11;22)(q23;q11.2)');
  assert.equal(kar2[0].testType, 'cytogenetics');
  assert.equal(kar2[0].classification, 'BAL');
  assert.equal(kar2[0].zygosity, 'Balanced carrier');

  const cnv1 = parseGeneticText('CGH-array: arr[GRCh38] 22q11.21(18912231_21465672)x1, deleção de 2,5 Mb, patogênica.');
  assert.equal(cnv1.length, 1);
  assert.equal(cnv1[0].testType, 'cytogenetics');
  assert.equal(cnv1[0].gene, '');
  assert.equal(cnv1[0].variant, 'arr[GRCh38] 22q11.21(18912231_21465672)x1');
  assert.equal(cnv1[0].classification, 'P');

  const cnv2 = parseGeneticText('CMA sem alterações patogênicas.');
  assert.equal(cnv2[0].testType, 'cytogenetics');
  assert.equal(cnv2[0].classification, 'NEG');

  const mlpa = parseGeneticText('MLPA: microdeleção em 17p12 envolvendo PMP22, patogênica.');
  assert.equal(mlpa[0].testType, '');
  assert.equal(mlpa[0].gene, 'PMP22');
  assert.equal(mlpa[0].variant, 'del 17p12');

  const rep1 = parseGeneticText('Pesquisa de X Frágil (FMR1): 29 / 85 repetições CGG (pré-mutação).');
  assert.equal(rep1[0].testType, '');
  assert.equal(rep1[0].gene, 'FMR1');
  assert.equal(rep1[0].variant, '29 / 85');
  assert.equal(rep1[0].classification, 'PRE');

  const mt = parseGeneticText('MT-TL1 m.3243A>G em heteroplasmia de 65% no sangue, patogênica.');
  assert.equal(mt[0].testType, '');
  assert.equal(mt[0].gene, 'MT-TL1');
  assert.equal(mt[0].variant, 'm.3243A>G');
  assert.equal(mt[0].zygosity, '65%');

  const sca3 = parseGeneticText('ATXN3 60/35');
  assert.equal(sca3.length, 1);
  assert.equal(sca3[0].gene, 'ATXN3');
  assert.equal(sca3[0].variant, '60 / 35');
  assert.equal(testLabel(normalizeTest(sca3[0])), 'ATXN3 60/35');

  const sca3Alias = parseGeneticText('SCA3 60/35');
  assert.equal(sca3Alias.length, 1);
  assert.equal(sca3Alias[0].gene, 'ATXN3');
  assert.equal(testLabel(normalizeTest(sca3Alias[0])), 'ATXN3 60/35');
});

test('toShortProtein converts 3-letter HGVS protein changes to 1-letter notation (e.g. W402X) and ignores non-protein strings', () => {
  assert.equal(toShortProtein('p.Trp402Ter'), 'W402X');
  assert.equal(toShortProtein('p.(Trp402*)'), 'W402X');
  assert.equal(toShortProtein('p.W402*'), 'W402X');
  assert.equal(toShortProtein('W402X'), 'W402X');
  assert.equal(toShortProtein('p.Cys61Gly'), 'C61G');
  assert.equal(toShortProtein('p.(Phe508del)'), 'F508del');
  assert.equal(toShortProtein('p.Glu23ValfsTer17'), 'E23Vfs*17');
  assert.equal(toShortProtein('p.(Ser1982Argfs*22)'), 'S1982Rfs*22');
  assert.equal(toShortProtein('p.Lys28_Ala30del'), 'K28_A30del');
  assert.equal(toShortProtein('p.Thr125='), 'T125=');
  // Intronic/unknown, repeat motifs, and tRNA annotations return '' so chart falls back to c./m. variant
  assert.equal(toShortProtein('p.?'), '');
  assert.equal(toShortProtein('CAG'), '');
  assert.equal(toShortProtein('tRNA-Leu'), '');
  assert.equal(toShortProtein('Exon5'), '');

  const idua = normalizeTest({ gene: 'IDUA', variant: 'c.1205G>A', protein: 'p.Trp402Ter', classification: 'P' });
  assert.equal(testLabel(idua), 'IDUA c.1205G>A P');
  assert.equal(testLabel(idua, { shortProtein: true }), 'IDUA W402X P');

  const splice = normalizeTest({ gene: 'BRCA1', variant: 'c.5152+1G>T', protein: 'p.?', classification: 'P' });
  assert.equal(testLabel(splice, { shortProtein: true }), 'BRCA1 c.5152+1G>T P');
  const short = { shortProtein: true };
  assert.equal(testLabel({ ...splice, protein: 'p.(?)' }, short), 'BRCA1 c.5152+1G>T P');
  assert.equal(testLabel({ gene: 'MT-TL1', variant: 'm.3243A>G', protein: 'tRNA-Leu', zygosity: '65%', classification: 'P' }, short), 'MT-TL1 m.3243A>G (65%) P');
  assert.equal(testLabel({ gene: 'HTT', variant: 'c.52CAG', protein: 'CAG', classification: 'P' }, short), 'HTT c.52CAG P');
});

test('STR repeat allele counts render compactly with HGNC gene symbol as e.g. ATXN3 60/35', () => {
  assert.equal(extractStrAlleles('60/35'), '60/35');
  assert.equal(extractStrAlleles('60 / 35'), '60/35');
  assert.equal(extractStrAlleles('(CAG) 60/35'), '60/35');
  assert.equal(extractStrAlleles('c.276CAG[60];[35]'), '60/35');
  assert.equal(extractStrAlleles('c.52CAG'), '');

  assert.equal(testLabel(normalizeTest({ gene: 'ATXN3', variant: '60 / 35', classification: 'P' })), 'ATXN3 60/35');
  assert.equal(testLabel(normalizeTest({ gene: 'SCA3', variant: '60/35', classification: 'P' })), 'ATXN3 60/35');
  assert.equal(testLabel(normalizeTest({ gene: 'ATXN3', variant: 'c.276CAG[60];[35]', classification: 'P' })), 'ATXN3 60/35');
  assert.equal(testLabel(normalizeTest({ gene: 'ATXN3', variant: '23/14', classification: 'NEG' })), 'ATXN3 23/14');
  assert.equal(testLabel(normalizeTest({ gene: 'FMR1', variant: '29 / 85', classification: 'PRE' })), 'FMR1 29/85 premut');
  assert.equal(testLabel(normalizeTest({ gene: 'CACNA1A', variant: '22/13', classification: 'P' })), 'CACNA1A 22/13');
  assert.equal(testLabel(normalizeTest({ gene: 'CACNA1A', variant: 'c.1997C>T', classification: 'P' })), 'CACNA1A c.1997C>T P');
});

test('formatPersonTestsForChart groups variants in the same gene as variant 1 / variant 2', () => {
  const gba = normalizeTests([
    { gene: 'GBA1', variant: 'c.[1448T>C;1483G>C;1497G>C]', protein: 'RecNciI', classification: 'P' },
    { gene: 'GBA1', variant: 'c.1226A>G', protein: 'p.Asn409Ser', classification: 'P' }
  ]);
  const short = { shortProtein: true };
  assert.equal(testLabel(gba[0], short), 'GBA1 RecNciI P');
  assert.deepEqual(formatPersonTestsForChart(gba, short), ['GBA1 RecNciI / N409S P']);
  assert.deepEqual(formatPersonTestsForChart(gba), ['GBA1 c.[1448T>C;1483G>C;1497G>C] / c.1226A>G P']);
  assert.equal(testLabel({ ...gba[0], variant: '', protein: 'complex allele A' }, short), 'GBA1 complex allele A P');

  const compoundCftr = normalizeTests([
    { gene: 'CFTR', variant: 'c.1521_1523del', protein: 'p.Phe508del', zygosity: 'het', classification: 'P' },
    { gene: 'BRCA1', classification: 'NEG' },
    { gene: 'CFTR', variant: 'c.1624G>T', protein: 'p.Gly542Ter', zygosity: 'het', classification: 'P' },
    { testType: 'cytogenetics', variant: '46,XX', classification: 'NEG' }
  ]);

  assert.deepEqual(formatPersonTestsForChart(compoundCftr), [
    'CFTR c.1521_1523del / c.1624G>T P',
    'BRCA1 −',
    '46,XX'
  ]);

  assert.deepEqual(formatPersonTestsForChart(compoundCftr, { shortProtein: true }), [
    'CFTR F508del / G542X P',
    'BRCA1 −',
    '46,XX'
  ]);

  const iduaPair = normalizeTests([
    { gene: 'IDUA', variant: 'c.1205G>A', protein: 'p.(Trp402*)', zygosity: 'het', classification: 'P' },
    { gene: 'IDUA', variant: 'c.208C>T', protein: 'p.Gln70Ter', zygosity: 'het', classification: 'P' }
  ]);
  assert.deepEqual(formatPersonTestsForChart(iduaPair, { shortProtein: true }), [
    'IDUA W402X / Q70X P'
  ]);

  // Mixed classifications in the same gene keep per-allele classification tags
  const mixedCftr = normalizeTests([
    { gene: 'CFTR', variant: 'c.1521_1523del', protein: 'p.Phe508del', classification: 'P' },
    { gene: 'CFTR', variant: 'c.350G>A', protein: 'p.Arg117His', classification: 'VUS' }
  ]);
  assert.deepEqual(formatPersonTestsForChart(mixedCftr), [
    'CFTR c.1521_1523del P / c.350G>A VUS'
  ]);
  assert.deepEqual(formatPersonTestsForChart(mixedCftr, { shortProtein: true }), [
    'CFTR F508del P / R117H VUS'
  ]);
});

test('formatPersonTestEntriesForChart separates HGNC gene symbols for italic chart rendering while keeping ISCN gene empty', () => {
  const entries = formatPersonTestEntriesForChart(normalizeTests([
    { gene: 'CFTR', variant: 'c.1521_1523del', protein: 'p.Phe508del', classification: 'P' },
    { gene: 'CFTR', variant: 'c.1624G>T', protein: 'p.Gly542Ter', classification: 'P' },
    { gene: 'SCA3', variant: '60 / 35', classification: 'P' },
    { gene: 'MT-TL1', variant: 'm.3243A>G', zygosity: '65%', classification: 'P' },
    { gene: 'BRCA1', classification: 'NEG' },
    { testType: 'cytogenetics', variant: '46,XX', classification: 'NEG' },
    { testType: 'cytogenetics', variant: 'arr[GRCh38] 22q11.21(18912231_21465672)x1', classification: 'P' }
  ]), { shortProtein: true });

  assert.deepEqual(entries, [
    { gene: 'CFTR', text: 'CFTR F508del / G542X P' },
    { gene: 'ATXN3', text: 'ATXN3 60/35' },
    { gene: 'MT-TL1', text: 'MT-TL1 m.3243A>G (65%) P' },
    { gene: 'BRCA1', text: 'BRCA1 −' },
    { gene: '', text: '46,XX' },
    { gene: '', text: 'arr 22q11.21x1 P' }
  ]);
});

test('chart can summarize multiple negative tests while keeping findings and discordant ISCN visible', () => {
  const tests = normalizeTests([
    { testType: 'cytogenetics', variant: 'arr(1-22,X)x2', classification: 'NEG' },
    { testType: 'cytogenetics', variant: '46,XX', classification: 'NEG' },
    { gene: 'MECP2', classification: 'NEG' },
    { testType: 'cytogenetics', variant: '46,XY', classification: 'NEG' },
    { gene: 'CFTR', variant: 'c.1521_1523del', classification: 'P' },
    { gene: 'CFTR', variant: 'c.350G>A', classification: 'VUS' },
    { gene: 'BRCA1', classification: 'DECLINED' }
  ]);
  const before = structuredClone(tests);
  const options = { summarizeNegativeTests: true, gender: 'M', sexAtBirth: 'AFAB' };

  assert.deepEqual(formatPersonTestsForChart(tests, options), [
    '46,XY', 'CFTR c.1521_1523del P / c.350G>A VUS', 'BRCA1 declined', '3 normal/negative tests'
  ]);
  assert.deepEqual(tests, before);
  assert.deepEqual(formatPersonTestsForChart(tests.slice(2, 3), options), ['MECP2 −']);
  assert.deepEqual(formatPersonTestsForChart(tests.slice(0, 3)), ['arr(1-22,X)x2 −', '46,XX', 'MECP2 −']);
});

test('partial cytogenetic records keep the negative summary and respect recorded sex at birth', () => {
  const tests = [
    { testType: 'cytogenetics', classification: 'NEG' },
    { testType: 'cytogenetics', classification: 'NEG', variant: '46,XY' },
    { gene: 'CFTR', classification: 'NEG' }
  ];
  const options = { summarizeNegativeTests: true };
  assert.deepEqual(formatPersonTestsForChart(tests, options), ['3 normal/negative tests']);
  assert.deepEqual(formatPersonTestsForChart(tests, { ...options, sexAtBirth: 'AFAB' }),
    ['46,XY', '2 normal/negative tests']);
});
