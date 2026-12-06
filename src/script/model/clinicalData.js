import { translate } from 'pedigree/i18n';

/**
 * Structured clinical data of a person: genetic/cytogenetic test results and diagnosis details.
 *
 *   geneticTests: [{
 *     gene,
 *     testType ('' | 'targeted' | 'karyotype' | 'array' | 'cnv' | 'repeat' | 'southern'),
 *     variant  (HGVS c./m., ISCN karyotype, microarray/CNV ISCN or exons, repeat alleles, or Southern fragment),
 *     protein  (HGVS p., banding/resolution, CNV size/method, repeat motif, or Southern probe/enzyme),
 *     zygosity (zygosity code 'het'|'hom'|'hemi'|'compound'|'mosaic', mtDNA heteroplasmy e.g. '65%'|'Homoplasmy',
 *               karyotype cell count e.g. '20 cells', CNV copy number e.g. 'x1'|'x3', or methylation state),
 *     classification ('P'|'LP'|'POS'|'BAL'|'PRE'|'INT'|'VUS'|'LB'|'B'|'NEG'|'DECLINED'|''),
 *     lab, date, comment,
 *     invitaeName, invitaeValue   (kept from imported Invitae/Progeny XML for round trips)
 *   }]
 *
 *   disorderDetails: { disorderName: {
 *     type (basis of diagnosis), onset (age at onset), atdiag (age at diagnosis), note,
 *     fields: [{name, value}]  (e.g. laterality, histology, ER/PR/HER2, grade, stage),
 *     code, shortTitle, status (kept from imported Invitae/Progeny XML)
 *   } }
 */

// How the test was performed: sequencing (panel vs targeted familial variant) or cytogenetic / CNV / repeat / Southern blot
var TEST_TYPES = [
  { code: '',          label: 'Panel / full gene (mutation search)',      short: '' },
  { code: 'targeted',  label: 'Targeted (known familial variant)',        short: 'Targeted' },
  { code: 'karyotype', label: 'Karyotype',                                short: 'Karyotype' },
  { code: 'array',     label: 'Chromosomal microarray (CMA / SNP-array)', short: 'Array' },
  { code: 'cnv',       label: 'CNV / Dosage (MLPA / qPCR)',               short: 'CNV' },
  { code: 'repeat',    label: 'Repeat expansion (STR / RP-PCR)',          short: 'STR' },
  { code: 'southern',  label: 'Southern blot',                            short: 'Southern' }
];

var VALID_TEST_TYPES = ['', 'targeted', 'karyotype', 'array', 'cnv', 'repeat', 'southern'];

var CLASSIFICATIONS = [
  { code: 'P',        label: 'Pathogenic',                       short: 'P',        result: 'positive' },
  { code: 'LP',       label: 'Likely pathogenic',                short: 'LP',       result: 'positive' },
  { code: 'POS',      label: 'Positive (class not specified)',   short: '+',        result: 'positive' },
  { code: 'BAL',      label: 'Balanced rearrangement (carrier)', short: 'bal',      result: 'positive' },
  { code: 'PRE',      label: 'Premutation / reduced penetrance', short: 'premut',   result: 'positive' },
  { code: 'INT',      label: 'Intermediate (gray zone)',         short: 'int',      result: 'vus' },
  { code: 'VUS',      label: 'Uncertain significance (VUS)',     short: 'VUS',      result: 'vus' },
  { code: 'LB',       label: 'Likely benign',                    short: 'LB',       result: 'negative' },
  { code: 'B',        label: 'Benign',                           short: 'B',        result: 'negative' },
  { code: 'NEG',      label: 'Negative (no variant found)',      short: '−',        result: 'negative' },
  { code: 'DECLINED', label: 'Declined testing',                 short: 'declined', result: 'declined' },
  { code: '',         label: 'Unknown / pending',                short: '?',        result: '' }
];

var _TYPE_CLASSIFICATIONS = {
  seq: [
    { code: 'P',        label: 'Pathogenic' },
    { code: 'LP',       label: 'Likely pathogenic' },
    { code: 'POS',      label: 'Positive (class not specified)' },
    { code: 'VUS',      label: 'Uncertain significance (VUS)' },
    { code: 'LB',       label: 'Likely benign' },
    { code: 'B',        label: 'Benign' },
    { code: 'NEG',      label: 'Negative (no variant found)' },
    { code: 'DECLINED', label: 'Declined testing' },
    { code: '',         label: 'Unknown / pending' }
  ],
  karyotype: [
    { code: 'NEG',      label: 'Normal karyotype' },
    { code: 'P',        label: 'Abnormal (unbalanced / aneuploidy)' },
    { code: 'BAL',      label: 'Balanced rearrangement (carrier)' },
    { code: 'B',        label: 'Polymorphism / heteromorphism' },
    { code: 'VUS',      label: 'Uncertain significance (VUS)' },
    { code: 'DECLINED', label: 'Declined testing' },
    { code: '',         label: 'Unknown / pending' }
  ],
  cnv: [
    { code: 'P',        label: 'Pathogenic' },
    { code: 'LP',       label: 'Likely pathogenic' },
    { code: 'VUS',      label: 'Uncertain significance (VUS)' },
    { code: 'LB',       label: 'Likely benign' },
    { code: 'B',        label: 'Benign' },
    { code: 'NEG',      label: 'Normal (no pathogenic CNV)' },
    { code: 'DECLINED', label: 'Declined testing' },
    { code: '',         label: 'Unknown / pending' }
  ],
  repeat: [
    { code: 'P',        label: 'Full mutation / pathogenic expansion' },
    { code: 'PRE',      label: 'Premutation / reduced penetrance' },
    { code: 'INT',      label: 'Intermediate (gray zone)' },
    { code: 'NEG',      label: 'Normal range' },
    { code: 'VUS',      label: 'Uncertain significance (VUS)' },
    { code: 'DECLINED', label: 'Declined testing' },
    { code: '',         label: 'Unknown / pending' }
  ]
};

var classificationsForTestType = function(testType, currentCode) {
  var key = 'seq';
  if (testType === 'karyotype') key = 'karyotype';
  else if (testType === 'array' || testType === 'cnv') key = 'cnv';
  else if (testType === 'repeat' || testType === 'southern') key = 'repeat';
  var list = _TYPE_CLASSIFICATIONS[key].slice(0);
  if (currentCode && !list.some(function(o) { return o.code === currentCode; })) {
    var extra = classificationInfo(currentCode);
    if (extra && extra.code === currentCode) {
      list.unshift({ code: extra.code, label: extra.label });
    }
  }
  return list;
};

var testTypeInfo = function(code) {
  var c = str(code).toLowerCase();
  for (var i = 0; i < TEST_TYPES.length; i++) {
    if (TEST_TYPES[i].code === c) return TEST_TYPES[i];
  }
  return TEST_TYPES[0];
};

/**
 * Ancestry choices: the gnomAD genetic ancestry groups plus founder populations that matter for
 * carrier frequencies and risk models. Stored in English (shown translated); any other text can be
 * typed. A person can have several (mixed ancestry). CanRisk's Ashkenazi flag is derived from it.
 */
var ANCESTRY_OPTIONS = [
  'African / African American',
  'Admixed American / Latino',
  'Amish',
  'Ashkenazi Jewish',
  'East Asian',
  'European (non-Finnish)',
  'Finnish',
  'French Canadian',
  'Indigenous American',
  'Middle Eastern',
  'North African',
  'Pacific Islander',
  'Sephardic or Mizrahi Jewish',
  'South Asian',
  'Southeast Asian'
];

var normalizeAncestry = function(list) {
  var out = [];
  (Array.isArray(list) ? list : (list ? [list] : [])).forEach(function(v) {
    var s = str(v);
    // older files (BOADICEA import) used "Ashkenazi Jews"
    if (/^ashkenazi/i.test(s)) s = 'Ashkenazi Jewish';
    if (s && out.indexOf(s) === -1) out.push(s);
  });
  return out;
};

var hasAshkenaziAncestry = function(list) {
  return normalizeAncestry(list).some(function(a) { return /ashkenazi/i.test(a); });
};

// detail field holding the age at a second (contralateral) breast cancer
var CONTRALATERAL_FIELD = 'Contralateral age';

var ZYGOSITIES = [
  { code: '', label: '—' },
  { code: 'het', label: 'Heterozygous' },
  { code: 'hom', label: 'Homozygous' },
  { code: 'hemi', label: 'Hemizygous' },
  { code: 'compound', label: 'Compound heterozygous' },
  { code: 'mosaic', label: 'Mosaic' }
];

var CNV_COPY_STATES = [
  { code: '',        label: '—' },
  { code: 'x1',      label: 'x1 (heterozygous deletion)' },
  { code: 'x0',      label: 'x0 (homozygous deletion)' },
  { code: 'x3',      label: 'x3 (duplication)' },
  { code: 'x4+',     label: 'x4+ (triplication / amp)' },
  { code: 'x2 ROH',  label: 'x2 (ROH / UPD)' },
  { code: 'het',     label: 'Heterozygous' },
  { code: 'hom',     label: 'Homozygous' },
  { code: 'hemi',    label: 'Hemizygous' },
  { code: 'mosaic',  label: 'Mosaic' }
];

var HETEROPLASMY_SUGGESTIONS = [
  'Homoplasmy (100%)',
  'Heteroplasmy',
  '90%',
  '75%',
  '50%',
  '25%',
  '10%'
];

var CELL_COUNT_SUGGESTIONS = [
  '20 metaphases',
  '30 metaphases',
  '50 metaphases',
  '100 interphase nuclei (FISH)',
  'mos [10]/[20]'
];

var REPEAT_ZYG_SUGGESTIONS = [
  'Heterozygous',
  'Homozygous',
  'Hemizygous',
  'Mosaic',
  'Methylated',
  'Partially methylated',
  'Unmethylated'
];

// Classic tandem repeat / Southern blot loci with default motif and clinical reference ranges
var REPEAT_LOCI = {
  FMR1:    { motif: 'CGG',    disorder: 'Fragile X syndrome',                 hint: 'Normal <45 · Int 45–54 · Premut 55–200 · Full >200' },
  AFF2:    { motif: 'CCG',    disorder: 'FRAXE intellectual disability',      hint: 'Normal <40 · Premut 40–200 · Full >200' },
  HTT:     { motif: 'CAG',    disorder: 'Huntington disease',                 hint: 'Normal ≤26 · Int 27–35 · Red. pen. 36–39 · Full ≥40' },
  DMPK:    { motif: 'CTG',    disorder: 'Myotonic dystrophy type 1',          hint: 'Normal 5–34 · Premut 35–49 · Pathogenic ≥50' },
  CNBP:    { motif: 'CCTG',   disorder: 'Myotonic dystrophy type 2',          hint: 'Normal ≤26 · Pathogenic ≥75' },
  C9ORF72: { motif: 'GGGGCC', disorder: 'FTD / ALS (C9orf72)',                hint: 'Normal ≤24 · Int 25–30 · Pathogenic >30–60+' },
  FXN:     { motif: 'GAA',    disorder: 'Friedreich ataxia (AR)',             hint: 'Normal 5–33 · Premut 34–65 · Pathogenic ≥66' },
  ATXN1:   { motif: 'CAG',    disorder: 'Spinocerebellar ataxia 1 (SCA1)',    hint: 'Normal ≤35 · Int 36–38 · Pathogenic ≥39' },
  ATXN2:   { motif: 'CAG',    disorder: 'Spinocerebellar ataxia 2 (SCA2)',    hint: 'Normal ≤31 · Int 32 · Pathogenic ≥33' },
  ATXN3:   { motif: 'CAG',    disorder: 'Machado-Joseph disease (SCA3)',      hint: 'Normal 12–44 · Int 45–59 · Pathogenic ≥60' },
  CACNA1A: { motif: 'CAG',    disorder: 'Spinocerebellar ataxia 6 (SCA6)',    hint: 'Normal ≤18 · Int 19 · Pathogenic ≥20' },
  ATXN7:   { motif: 'CAG',    disorder: 'Spinocerebellar ataxia 7 (SCA7)',    hint: 'Normal 4–19 · Int 28–33 · Pathogenic ≥34' },
  TBP:     { motif: 'CAG',    disorder: 'Spinocerebellar ataxia 17 (SCA17)',  hint: 'Normal 25–40 · Int 41–48 · Pathogenic ≥49' },
  ATN1:    { motif: 'CAG',    disorder: 'DRPLA',                              hint: 'Normal 6–35 · Pathogenic ≥48' },
  AR:      { motif: 'CAG',    disorder: 'Spinal and bulbar muscular atrophy', hint: 'Normal ≤34 · Int 35–37 · Pathogenic ≥38' },
  PABPN1:  { motif: 'GCN',    disorder: 'Oculopharyngeal muscular dystrophy', hint: 'Normal 10 · Pathogenic 11–17' },
  RFC1:    { motif: 'AAGGG',  disorder: 'CANVAS (AR)',                        hint: 'Biallelic pathogenic AAGGG ≥400' },
  D4Z4:    { motif: 'D4Z4',   disorder: 'Facioscapulohumeral dystrophy (FSHD1)', hint: 'Normal 11–100 units · Contracted 1–10 units (4qA)' }
};

// Basis of diagnosis, as written in Invitae/Progeny files ("type" attribute); free text allowed
var DIAGNOSIS_TYPES = [
  'Clinical Diagnosis', 'Confirmed Genetically', 'Confirmed by Pathology',
  'Confirmed Enzymatically', 'Self-reported', 'Unconfirmed'
];

var RECEPTOR_VALUES = ['', 'Positive test', 'Negative test', 'Equivocal', 'Not done'];
var LATERALITY_VALUES = ['', 'Left', 'Right', 'Bilateral'];

var str = function(v) {
  return (v === undefined || v === null) ? '' : String(v).trim();
};

/**
 * Returns true when a test targets the mitochondrial genome (MT-* gene symbol or HGVS m. notation).
 */
var isMitochondrialTest = function(t) {
  if (!t) return false;
  var tt = str(t.testType).toLowerCase();
  if (tt && tt !== 'targeted') return false;
  var g = str(t.gene).toUpperCase();
  var v = str(t.variant);
  if (/^MT[-_][A-Z0-9]+$/.test(g) || /^MT(?:ND[1-6]|ND4L|CO[1-3]|ATP[68]|CYB|RNR[12]|T[A-Z][12]?)$/.test(g)) {
    return true;
  }
  if (/^(?:NC_012920(?:\.\d+)?:)?m\.\d+/i.test(v)) {
    return true;
  }
  return false;
};

var classificationInfo = function(code) {
  for (var i = 0; i < CLASSIFICATIONS.length; i++) {
    if (CLASSIFICATIONS[i].code === (code || '')) return CLASSIFICATIONS[i];
  }
  return CLASSIFICATIONS[CLASSIFICATIONS.length - 1];
};

/** 'positive' | 'negative' | 'vus' | 'declined' | '' */
var testResult = function(test) {
  return classificationInfo(test && test.classification).result;
};

var _normGeneSymbol = function(g) {
  var s = str(g).toUpperCase();
  return s.replace(/^C(\d+)ORF/, 'C$1orf');
};

var normalizeTest = function(t) {
  t = t || {};
  var rawType = str(t.testType || t.category).toLowerCase();
  if (rawType === 'gene') rawType = '';
  if (rawType === 'str') rawType = 'repeat';
  if (rawType === 'southern_blot' || rawType === 'southern blot') rawType = 'southern';
  if (rawType === 'cma' || rawType === 'microarray') rawType = 'array';
  var testType = VALID_TEST_TYPES.indexOf(rawType) !== -1 ? rawType : '';

  var gene = _normGeneSymbol(t.gene);
  var variant = str(t.variant);
  var protein = str(t.protein);
  var zygosity = str(t.zygosity);

  // Migrate legacy category-specific fields smoothly if present
  if (!testType && str(t.karyotype)) {
    testType = 'karyotype';
  }
  if (testType === 'karyotype') {
    if (!variant && str(t.karyotype)) variant = str(t.karyotype);
    if (!protein && str(t.method)) protein = str(t.method);
  } else if (testType === 'array' || testType === 'cnv') {
    if (!variant && str(t.region)) {
      variant = (str(t.cnvType) ? str(t.cnvType) + ' ' : '') + str(t.region);
    }
    if (!protein && str(t.size)) protein = str(t.size);
    if (!zygosity && str(t.copyNumber)) zygosity = 'x' + str(t.copyNumber).replace(/^x/i, '');
  } else if (testType === 'repeat' || testType === 'southern') {
    if (!variant && (str(t.allele1) || str(t.allele2))) {
      variant = [str(t.allele1), str(t.allele2)].filter(Boolean).join(' / ');
    }
    if (!protein && str(t.motif)) protein = str(t.motif).toUpperCase();
    if (!protein && gene && REPEAT_LOCI[gene.toUpperCase()]) {
      protein = REPEAT_LOCI[gene.toUpperCase()].motif;
    }
  }

  var out = {
    gene: gene,
    variant: variant,
    protein: protein,
    zygosity: zygosity,
    testType: testType,
    classification: classificationInfo(t.classification).code,
    lab: str(t.lab),
    date: str(t.date),
    comment: str(t.comment)
  };
  if (t.invitaeName) out.invitaeName = str(t.invitaeName);
  if (t.invitaeValue !== undefined && t.invitaeValue !== null && t.invitaeValue !== '') out.invitaeValue = str(t.invitaeValue);
  return out;
};

var isNonEmptyTest = function(t) {
  if (!t) return false;
  var tt = str(t.testType).toLowerCase();
  if (tt === 'karyotype' || tt === 'array' || tt === 'cnv' || tt === 'southern') {
    return !!(str(t.variant) || str(t.gene) || str(t.classification));
  }
  if (tt === 'repeat') {
    return !!(str(t.gene) || str(t.variant));
  }
  return !!(str(t.gene) || (isMitochondrialTest(t) && str(t.variant)));
};

var normalizeTests = function(tests) {
  if (!Array.isArray(tests)) return [];
  return tests.map(normalizeTest).filter(isNonEmptyTest);
};

var normalizeDetail = function(d) {
  d = d || {};
  var out = {
    type: str(d.type),
    onset: str(d.onset),
    atdiag: str(d.atdiag),
    note: str(d.note),
    fields: (Array.isArray(d.fields) ? d.fields : [])
      .map(function(f) { return { name: str(f && f.name), value: str(f && f.value) }; })
      .filter(function(f) { return f.name !== ''; })
  };
  ['code', 'shortTitle', 'status'].forEach(function(k) {
    if (str(d[k]) !== '') out[k] = str(d[k]);
  });
  return out;
};

var isEmptyDetail = function(d) {
  return !d || (!d.type && !d.onset && !d.atdiag && !d.note && !d.code && !d.shortTitle && !d.status &&
    !(d.fields || []).some(function(f) { return f.value !== ''; }));
};

/** Normalized copy without empty entries */
var normalizeDetails = function(details) {
  var out = {};
  if (!details || typeof details !== 'object') return out;
  Object.keys(details).forEach(function(name) {
    var d = normalizeDetail(details[name]);
    if (!isEmptyDetail(d)) out[name] = d;
  });
  return out;
};

var clone = function(obj) {
  return JSON.parse(JSON.stringify(obj));
};

// "51", "51y", "51 yrs" -> "51 yrs" (Invitae style); other text is kept as typed
var toInvitaeAge = function(value) {
  var v = str(value);
  var m = v.match(/^(\d{1,3})\s*(y|yr|yrs|years?|a|anos?)?$/i);
  return m ? m[1] + ' yrs' : v;
};

// "51 yrs" -> "51y" for compact chart labels
var compactAge = function(value) {
  var v = str(value);
  var m = v.match(/^(\d{1,3})\s*(y|yr|yrs|years?|a|anos?)?$/i);
  return m ? m[1] + 'y' : v;
};

var CANCER_PATTERN = /cancer|carcinoma|\bca\b|tumou?r|neoplas|sarcoma|lymphoma|leuka?emia|melanoma|glioma|blastoma|myeloma|adenoma|mesothelioma/i;

var isCancer = function(name) {
  return CANCER_PATTERN.test(str(name));
};

/**
 * Suggested detail fields for a condition. Breast cancer uses the field names found in
 * Invitae/Progeny files ("Breast" holds the laterality).
 * @return [{name, options?}]
 */
var suggestedFields = function(name) {
  var n = str(name);
  if (!isCancer(n)) return [];
  var fields = [];
  if (/breast|mama/i.test(n)) {
    fields.push({ name: 'Breast', options: LATERALITY_VALUES });
    fields.push({ name: CONTRALATERAL_FIELD });
  } else if (/ovar|kidney|renal|lung|eye|retino|testi|adrenal/i.test(n)) {
    fields.push({ name: 'Laterality', options: LATERALITY_VALUES });
  }
  fields.push({ name: 'Histology' });
  if (/breast|mama/i.test(n)) {
    ['ER', 'PR', 'HER2', 'CK5/6', 'CK14'].forEach(function(r) { fields.push({ name: r, options: RECEPTOR_VALUES }); });
  }
  fields.push({ name: 'Grade' });
  fields.push({ name: 'Stage' });
  return fields;
};

// Compacts verbose ISCN microarray strings for chart labels: "arr[GRCh38] 22q11.21(18912231_21465672)x1" -> "arr 22q11.21x1"
var _compactArrayIscn = function(v) {
  var s = str(v);
  if (!s) return '';
  return s.replace(/^arr\[[^\]]+\]\s*/i, 'arr ').replace(/\(\s*[\d_,]+\s*\)/g, '').replace(/\s+/g, ' ').trim();
};

/**
 * Short chart-label text for one test, e.g.:
 *   seq:       "BRCA1 c.68_69del P", "MSH2 −", "MT-TL1 m.3243A>G (65%) P"
 *   karyotype: "46,XX", "47,XY,+21", "46,XX,t(11;22)(q23;q11.2) bal"
 *   array/cnv: "arr 22q11.21x1 (2.5 Mb) P", "CMA −", "DMD del ex45-50 P"
 *   repeat:    "FMR1 (CGG) 29/85 premut", "HTT (CAG) 18/44 P"
 *   southern:  "FMR1 >200 rep. P"
 */
var testLabel = function(test) {
  test = test || {};
  var tt = str(test.testType).toLowerCase();
  var info = classificationInfo(test.classification);
  var shortTag = info.code === 'DECLINED' ? translate(info.short) : info.short;
  var gene = str(test.gene);
  var variant = str(test.variant);
  var secondary = str(test.protein);
  var zyg = str(test.zygosity);

  if (tt === 'karyotype') {
    if (info.code === 'DECLINED') return (variant || translate('Karyotype')) + ' ' + shortTag;
    if (variant) {
      var isStandardNormal = /^46\s*,\s*(?:XX|XY)$/i.test(variant);
      if (isStandardNormal && (info.code === 'NEG' || info.code === '')) return variant.replace(/\s+/g, '');
      if (info.code === 'BAL') return variant + ' bal';
      if (info.code === 'VUS' || info.code === 'B' || info.code === 'LB') return variant + ' ' + shortTag;
      if (!isStandardNormal && (info.code === 'P' || info.code === 'POS' || info.code === '')) return variant;
      return variant + ' ' + shortTag;
    }
    return translate('Karyotype') + ' ' + shortTag;
  }

  if (tt === 'array' || tt === 'cnv') {
    var defaultLabel = tt === 'array' ? 'CMA' : 'CNV';
    if (info.code === 'DECLINED') return (gene || defaultLabel) + ' ' + shortTag;
    if (info.code === 'NEG' && !variant) return defaultLabel + (gene ? ' ' + gene : '') + ' −';
    var cnvParts = [];
    if (gene) cnvParts.push(gene);
    var compactV = _compactArrayIscn(variant);
    if (compactV) cnvParts.push(compactV);
    if (zyg && /^x\d/i.test(zyg) && (!compactV || !/x\d/i.test(compactV))) cnvParts.push(zyg.split(' ')[0]);
    if (secondary && /\b(?:mb|kb|bp)\b/i.test(secondary)) cnvParts.push('(' + secondary + ')');
    if (!cnvParts.length) cnvParts.push(defaultLabel);
    cnvParts.push(shortTag);
    return cnvParts.join(' ');
  }

  if (tt === 'repeat' || tt === 'southern') {
    var locus = gene || (tt === 'southern' ? 'Southern' : 'STR');
    if (info.code === 'DECLINED') return locus + ' ' + shortTag;
    var rParts = [locus];
    if (secondary && /^[ACGTN]{2,8}$/i.test(secondary)) rParts.push('(' + secondary.toUpperCase() + ')');
    if (variant && info.code !== 'DECLINED') rParts.push(variant.replace(/\s*\/\s*/g, '/'));
    rParts.push(shortTag);
    return rParts.join(' ');
  }

  // Sequencing (panel / full gene or targeted), nuclear or mitochondrial
  var parts = [];
  if (gene) parts.push(gene);
  if (variant && info.code !== 'NEG' && info.code !== 'DECLINED') parts.push(variant);
  if (isMitochondrialTest(test) && zyg && /\d+\s*%/.test(zyg) && info.code !== 'NEG' && info.code !== 'DECLINED') {
    var pctMatch = zyg.match(/(\d+(?:[.,]\d+)?\s*%)/);
    if (pctMatch) parts.push('(' + pctMatch[1].replace(/\s+/g, '') + ')');
  }
  parts.push(shortTag);
  return parts.join(' ');
};

// Invitae/Progeny test value: 0 unknown, 1 positive, 2 negative, 3 declined testing
var toInvitaeValue = function(test) {
  var r = testResult(test);
  if (r === 'positive') return '1';
  if (r === 'negative') return '2';
  if (r === 'declined') return '3';
  if (r === '' && test.invitaeValue && ['1', '2', '3'].indexOf(test.invitaeValue) === -1) {
    return test.invitaeValue; // unknown/pending: keep whatever code the imported file had
  }
  return '0'; // unknown, pending, or VUS/INT (no Progeny code; kept in the classification attribute)
};

var fromInvitaeValue = function(value) {
  switch (str(value)) {
    case '1': return 'POS';
    case '2': return 'NEG';
    case '3': return 'DECLINED';
  }
  return '';
};

// Whether the classification must be written as an extra attribute because the Progeny value
// alone does not say it (P vs LP vs BAL vs PRE, LB vs B, and VUS/INT, which Progeny stores as unknown)
var needsClassificationAttribute = function(test) {
  return ['P', 'LP', 'BAL', 'PRE', 'INT', 'LB', 'B', 'VUS'].indexOf(test.classification) !== -1;
};

export {
  ANCESTRY_OPTIONS, normalizeAncestry, hasAshkenaziAncestry,
  CLASSIFICATIONS, ZYGOSITIES, CNV_COPY_STATES,
  HETEROPLASMY_SUGGESTIONS, CELL_COUNT_SUGGESTIONS, REPEAT_ZYG_SUGGESTIONS,
  TEST_TYPES, REPEAT_LOCI, CONTRALATERAL_FIELD, DIAGNOSIS_TYPES, RECEPTOR_VALUES, LATERALITY_VALUES,
  testTypeInfo, classificationsForTestType, isMitochondrialTest,
  classificationInfo, testResult, normalizeTest, normalizeTests, isNonEmptyTest,
  normalizeDetail, normalizeDetails, isEmptyDetail, clone, toInvitaeAge, compactAge,
  isCancer, suggestedFields, testLabel,
  toInvitaeValue, fromInvitaeValue, needsClassificationAttribute
};
