import { translate } from 'pedigree/i18n';
import { checkChromosomalSexDiscordance } from 'pedigree/model/iscnLookup';
import type { DiagnosisDetails, DiagnosisKey, GeneticTest, PedigreeGender } from './types';

// Legacy records can carry additional fields and numeric values. Normalization
// converts them to the same model used by the genetic report parser.
type LegacyTestField = 'category' | 'karyotype' | 'region' | 'cnvType' | 'size' |
  'copyNumber' | 'allele1' | 'allele2' | 'motif';
type TestInput = Partial<Record<keyof GeneticTest | LegacyTestField, unknown>>;
type DetailInput = Partial<Record<keyof DiagnosisDetails, unknown>>;
type ChartTest = Partial<GeneticTest>;
type ChartTests = readonly (ChartTest | null)[] | null | undefined;
interface ChartOptions {
  shortProtein?: boolean;
  summarizeNegativeTests?: boolean;
  gender?: PedigreeGender;
  sexAtBirth?: '' | 'AMAB' | 'AFAB' | 'UAAB';
}

interface ChartEntry {
  gene: string;
  text: string;
}
interface AlleleEntry extends ChartEntry {
  groupable: boolean;
  locus: string;
  allele: string;
  tag: string;
}
type MolecularEntry = AlleleEntry | (ChartEntry & { groupable: false });
interface LocusGroup { locus: string; items: AlleleEntry[] }
type ChartSlot = { grouped: true; group: LocusGroup } | (ChartEntry & { grouped: false });
type Result = 'positive' | 'negative' | 'vus' | 'declined' | '';

/**
 * Structured clinical data of a person: genetic/cytogenetic test results and diagnosis details.
 *
 *   geneticTests: [{
 *     gene,
 *     testType ('' | 'targeted' | 'cytogenetics' after normalization),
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
 *     ontologyLabel (offline display name), omim (secondary code for a MONDO diagnosis),
 *     code, shortTitle, status (kept from imported Invitae/Progeny XML)
 *   } }
 */

// Three test categories: Molecular/Sequencing (covers SNVs, single-gene CNVs & repeats in HGVS), Targeted, and Cytogenetics/Microarray (ISCN)
var TEST_TYPES: { code: GeneticTest['testType']; label: string; short: string }[] = [
  { code: '',             label: 'Molecular / Gene-level (HGVS)', short: '' },
  { code: 'targeted',     label: 'Targeted (Known familial variant)',               short: 'Targeted' },
  { code: 'cytogenetics', label: 'Cytogenetics / Microarray (ISCN)',                short: 'ISCN' }
];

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
] as const;

type Classification = typeof CLASSIFICATIONS[number]['code'];
type ClassificationOption = { code: Classification; label: string };
var _TYPE_CLASSIFICATIONS: Record<'seq' | 'cytogenetics', ClassificationOption[]> = {
  seq: [
    { code: 'P',        label: 'Pathogenic' },
    { code: 'LP',       label: 'Likely pathogenic' },
    { code: 'POS',      label: 'Positive (class not specified)' },
    { code: 'PRE',      label: 'Premutation / reduced penetrance' },
    { code: 'INT',      label: 'Intermediate (gray zone)' },
    { code: 'VUS',      label: 'Uncertain significance (VUS)' },
    { code: 'LB',       label: 'Likely benign' },
    { code: 'B',        label: 'Benign' },
    { code: 'NEG',      label: 'Negative (no variant found)' },
    { code: 'DECLINED', label: 'Declined testing' },
    { code: '',         label: 'Unknown / pending' }
  ],
  cytogenetics: [
    { code: 'NEG',      label: 'Normal' },
    { code: 'P',        label: 'Pathogenic' },
    { code: 'LP',       label: 'Likely pathogenic' },
    { code: 'BAL',      label: 'Balanced rearrangement (carrier)' },
    { code: 'VUS',      label: 'Uncertain significance (VUS)' },
    { code: 'LB',       label: 'Likely benign' },
    { code: 'B',        label: 'Benign' },
    { code: 'DECLINED', label: 'Declined testing' },
    { code: '',         label: 'Unknown / pending' }
  ]
};

var classificationsForTestType = function(testType: string, currentCode?: string) {
  const key = (testType === 'cytogenetics' || testType === 'karyotype' || testType === 'array') ? 'cytogenetics' : 'seq';
  var list = _TYPE_CLASSIFICATIONS[key].slice(0);
  if (currentCode && !list.some(function(o) { return o.code === currentCode; })) {
    var extra = classificationInfo(currentCode);
    if (extra && extra.code === currentCode) {
      list.unshift({ code: extra.code, label: extra.label });
    }
  }
  return list;
};

var testTypeInfo = function(code: unknown) {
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

var normalizeAncestry = function(list: unknown): string[] {
  var out: string[] = [];
  (Array.isArray(list) ? list : (list ? [list] : [])).forEach(function(v) {
    var s = str(v);
    // older files (BOADICEA import) used "Ashkenazi Jews"
    if (/^ashkenazi/i.test(s)) s = 'Ashkenazi Jewish';
    if (s && out.indexOf(s) === -1) out.push(s);
  });
  return out;
};

var hasAshkenaziAncestry = function(list: unknown) {
  return normalizeAncestry(list).some(function(a) { return /ashkenazi/i.test(a); });
};

// detail field holding the age at a second (contralateral) breast cancer
var CONTRALATERAL_FIELD = 'Contralateral age';

var ZYGOSITIES = [
  { code: '', label: '—' },
  { code: 'het', label: 'Heterozygous' },
  { code: 'hom', label: 'Homozygous' },
  { code: 'hemi', label: 'Hemizygous' },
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

var METHOD_SUGGESTIONS = [
  'WGS',
  'WES',
  'Gene panel',
  'Sanger sequencing',
  'MLPA',
  'qPCR',
  'TP-PCR / RP-PCR',
  'Southern blot',
  'G-banding',
  'SNP-array',
  'CGH-array',
  'FISH'
];

var CYTOGENETICS_STATE_SUGGESTIONS = [
  '20 metaphases',
  'Non-mosaic',
  'Mosaic',
  'Balanced carrier',
  '30 metaphases',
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

var str = function(v: unknown) {
  return (v === undefined || v === null) ? '' : String(v).trim();
};

/**
 * Returns true when a test targets the mitochondrial genome (MT-* gene symbol or HGVS m. notation).
 */
var isMitochondrialTest = function(t: TestInput | null | undefined) {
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

var classificationInfo = function(code: unknown) {
  for (var i = 0; i < CLASSIFICATIONS.length; i++) {
    if (CLASSIFICATIONS[i].code === (code || '')) return CLASSIFICATIONS[i];
  }
  return CLASSIFICATIONS[CLASSIFICATIONS.length - 1];
};

/** 'positive' | 'negative' | 'vus' | 'declined' | '' */
var testResult = function(test: ChartTest | null | undefined): Result {
  return classificationInfo(test && test.classification).result;
};

// Maps retired clinical repeat locus aliases (e.g. SCA3, DRPLA) to their official HGNC gene symbols
var STR_LOCUS_TO_GENE: Record<string, string> = {
  SCA1: 'ATXN1',
  SCA2: 'ATXN2',
  SCA3: 'ATXN3',
  SCA6: 'CACNA1A',
  SCA7: 'ATXN7',
  SCA8: 'ATXN8OS',
  SCA10: 'ATXN10',
  SCA12: 'PPP2R2B',
  SCA17: 'TBP',
  SCA27B: 'FGF14',
  SCA31: 'BEAN1',
  SCA36: 'NOP56',
  DRPLA: 'ATN1'
};

var _normGeneSymbol = function(g: unknown) {
  var s = str(g).toUpperCase();
  if (STR_LOCUS_TO_GENE[s]) return STR_LOCUS_TO_GENE[s];
  return s.replace(/^C(\d+)ORF/, 'C$1orf');
};

/**
 * Splits a transcript-prefixed HGVS string (e.g. "NM_000492.4:c.1521_1523del" or
 * "ENST00000003084.11:c.1521_1523del") into { transcript, variant }.
 */
var splitTranscriptVariant = function(raw: unknown) {
  var v = str(raw);
  var m = v.match(/^((?:NM|NR|XM|XR|NC|NG|ENST|ENSP|LRG)[A-Za-z0-9_.]*):([cmgnpr]\..+)$/i);
  if (m) {
    return { transcript: m[1], variant: m[2] };
  }
  return { transcript: '', variant: v };
};

var normalizeTest = function(t?: TestInput | null): GeneticTest {
  t = t || {};
  var rawType = str(t.testType || t.category).toLowerCase();
  var isCyto = (rawType === 'cytogenetics' || rawType === 'karyotype' || rawType === 'array' ||
    rawType === 'cma' || rawType === 'microarray' || rawType === 'iscn' || !!str(t.karyotype));
  var testType: GeneticTest['testType'] = isCyto ? 'cytogenetics' : (rawType === 'targeted' ? 'targeted' : '');

  var gene = isCyto ? '' : _normGeneSymbol(t.gene);
  var variant = str(t.variant);
  var transcript = isCyto ? '' : str(t.transcript);
  var method = str(t.method);
  var protein = str(t.protein);
  var zygosity = str(t.zygosity);
  if (!isCyto && zygosity.toLowerCase() === 'compound') {
    zygosity = 'het';
  }
  if (!isCyto && variant) {
    var split = splitTranscriptVariant(variant);
    if (split.transcript) {
      if (!transcript) transcript = split.transcript;
      variant = split.variant;
    }
  }

  // Migrate legacy category-specific fields smoothly if present
  if (isCyto) {
    if (!variant && str(t.karyotype)) variant = str(t.karyotype);
    if (!variant && str(t.region)) {
      variant = (str(t.cnvType) ? str(t.cnvType) + ' ' : '') + str(t.region);
    }
    if (!protein && str(t.size)) protein = str(t.size);
    if (!zygosity && str(t.copyNumber)) zygosity = 'x' + str(t.copyNumber).replace(/^x/i, '');
  } else {
    if (!variant && str(t.region)) {
      variant = (str(t.cnvType) ? str(t.cnvType) + ' ' : '') + str(t.region);
    }
    if (!variant && (str(t.allele1) || str(t.allele2))) {
      variant = [str(t.allele1), str(t.allele2)].filter(Boolean).join(' / ');
    }
    if (!protein && str(t.motif)) protein = str(t.motif).toUpperCase();
  }

  var out: GeneticTest = {
    gene: gene,
    transcript: transcript,
    variant: variant,
    protein: protein,
    zygosity: zygosity,
    method: method,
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

var isNonEmptyTest = function(t: TestInput | null | undefined) {
  if (!t) return false;
  var tt = str(t.testType).toLowerCase();
  if (tt === 'cytogenetics') {
    return !!(str(t.variant) || str(t.method) || str(t.protein) || str(t.classification));
  }
  return !!(str(t.gene) || (isMitochondrialTest(t) && str(t.variant)));
};

var normalizeTests = function(tests: unknown): GeneticTest[] {
  if (!Array.isArray(tests)) return [];
  return tests.map(normalizeTest).filter(isNonEmptyTest);
};

var normalizeDetail = function(input?: DetailInput | null): DiagnosisDetails {
  const d = input || {};
  var out: DiagnosisDetails = {
    type: str(d.type),
    onset: str(d.onset),
    atdiag: str(d.atdiag),
    note: str(d.note),
    fields: (Array.isArray(d.fields) ? d.fields : [])
      .map(function(f: { name?: unknown; value?: unknown } | null) {
        return { name: str(f && f.name), value: str(f && f.value) };
      })
      .filter(function(f) { return f.name !== ''; })
  };
  (['code', 'shortTitle', 'status', 'ontologyLabel', 'omim'] as const).forEach(function(k) {
    if (str(d[k]) !== '') out[k] = str(d[k]);
  });
  return out;
};

var isEmptyDetail = function(d: Partial<DiagnosisDetails> | null | undefined) {
  return !d || (!d.type && !d.onset && !d.atdiag && !d.note && !d.code && !d.shortTitle && !d.status && !d.ontologyLabel && !d.omim &&
    !(d.fields || []).some(function(f) { return f.value !== ''; }));
};

/** Normalized copy without empty entries */
var normalizeDetails = function(details: Record<DiagnosisKey, DetailInput | null> | null | undefined) {
  var out: Record<DiagnosisKey, DiagnosisDetails> = {};
  if (!details || typeof details !== 'object') return out;
  Object.keys(details).forEach(function(name) {
    var d = normalizeDetail(details[name]);
    if (!isEmptyDetail(d)) out[name] = d;
  });
  return out;
};

var clone = function<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
};

// "51", "51y", "51 yrs" -> "51 yrs" (Invitae style); other text is kept as typed
var toInvitaeAge = function(value: unknown) {
  var v = str(value);
  var m = v.match(/^(\d{1,3})\s*(y|yr|yrs|years?|a|anos?)?$/i);
  return m ? m[1] + ' yrs' : v;
};

// "51 yrs" -> "51y" for compact chart labels
var compactAge = function(value: unknown) {
  var v = str(value);
  var m = v.match(/^(\d{1,3})\s*(y|yr|yrs|years?|a|anos?)?$/i);
  return m ? m[1] + 'y' : v;
};

var CANCER_PATTERN = /c[aâ]ncer|carcinoma|\bca\b|\bdcis\b|\blcis\b|tumou?r|neoplas|sarcoma|osteossarcoma|rabdomiossarcoma|lymphoma|linfoma|leuka?emia|leucemia|melanoma|glioma|blastoma|myeloma|mieloma|adenoma|mesothelioma|pheochromocytoma|feocromocitoma|paraganglioma|schwannoma|meningioma|seminoma|teratoma/i;

var isCancer = function(name: unknown) {
  return CANCER_PATTERN.test(str(name));
};

/**
 * Splits a list of disorder entries (`{ id, name }` or strings) into non-cancer disorders
 * and cancer conditions, preserving original order.
 * @param {Array} items
 * @return {{ disorders: Array, cancers: Array }}
 */
var partitionDisordersByCancer = function<T extends string | { name: string }>(items: readonly T[] | null | undefined) {
  var disorders: T[] = [];
  var cancers: T[] = [];
  (Array.isArray(items) ? items : []).forEach(function(item: T) {
    var name = (item && typeof item === 'object') ? item.name : item;
    if (isCancer(name)) {
      cancers.push(item);
    } else {
      disorders.push(item);
    }
  });
  return { disorders: disorders, cancers: cancers };
};

/**
 * Suggested detail fields for a condition. Breast cancer uses the field names found in
 * Invitae/Progeny files ("Breast" holds the laterality).
 * @return [{name, options?}]
 */
var suggestedFields = function(name: unknown) {
  var n = str(name);
  if (!isCancer(n)) return [];
  var fields: { name: string; options?: string[] }[] = [];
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
var _compactArrayIscn = function(v: unknown) {
  var s = str(v);
  if (!s) return '';
  return s.replace(/^arr\[[^\]]+\]\s*/i, 'arr ').replace(/\(\s*[\d_,]+\s*\)/g, '').replace(/\s+/g, ' ').trim();
};

var AA3_TO_1: Record<string, string> = {
  Ala: 'A', Arg: 'R', Asn: 'N', Asp: 'D', Cys: 'C',
  Gln: 'Q', Glu: 'E', Gly: 'G', His: 'H', Ile: 'I',
  Leu: 'L', Lys: 'K', Met: 'M', Phe: 'F', Pro: 'P',
  Ser: 'S', Thr: 'T', Trp: 'W', Tyr: 'Y', Val: 'V',
  Sec: 'U', Pyl: 'O', Asx: 'B', Glx: 'Z', Xaa: 'X'
};

var _singleShortProtein = function(raw: unknown) {
  var s = str(raw).replace(/^p\.\s*/i, '').trim();
  if (!s) return '';
  if (s.charAt(0) === '(' && s.charAt(s.length - 1) === ')') {
    s = s.slice(1, -1).trim();
  }
  if (!s || s === '?' || s === '=' || s === '0' || s === '0?') return '';

  var lead3 = /^([A-Z][a-z]{2})\d/.exec(s);
  if (lead3 && !AA3_TO_1[lead3[1]] && lead3[1] !== 'Ter') return '';
  if (!lead3 && !/^(?:\*|[ACDEFGHIKLMNPQRSTVWYX])\d+/.test(s)) return '';

  // Keep frameshift / extension stop tails as *N (e.g. Glu23ValfsTer17 -> E23Vfs*17), while nonsense Ter/* becomes X (W402X)
  s = s.replace(/(fs|ext)(?:Ter|\*)(\d+|\?)/g, '$1*$2').replace(/fs(?:Ter|\*)$/g, 'fs');
  s = s.replace(/Ter/g, 'X');
  s = s.replace(/Ala|Arg|Asn|Asp|Cys|Gln|Glu|Gly|His|Ile|Leu|Lys|Met|Phe|Pro|Ser|Thr|Trp|Tyr|Val|Sec|Pyl|Asx|Glx|Xaa/g, function(m) {
    return AA3_TO_1[m] || m;
  });
  s = s.replace(/^\*(\d+)/, 'X$1').replace(/(\d)\*(?=$|ext|_)/g, '$1X');
  return s;
};

/**
 * Converts HGVS protein notation (e.g. "p.Trp402Ter", "p.(Trp402*)", "p.Cys61Gly", "p.Phe508del",
 * "p.Glu23ValfsTer17") into compact 1-letter protein notation ("W402X", "C61G", "F508del", "E23Vfs*17").
 * Returns '' if the string is not a recognizable protein change (e.g. repeat motifs "CAG" or "tRNA-Leu").
 */
var toShortProtein = function(proteinStr: unknown) {
  var s = str(proteinStr);
  if (!s) return '';
  if (s.indexOf('/') !== -1) {
    var parts = s.split(/\s*\/\s*/).filter(Boolean);
    if (!parts.length) return '';
    var converted = parts.map(_singleShortProtein);
    return converted.every(Boolean) ? converted.join(' / ') : '';
  }
  return _singleShortProtein(s);
};

/**
 * Extracts compact STR repeat allele counts when a variant represents repeat copy numbers, e.g.:
 *   "60/35", "60 / 35", "30 / >200", "(CAG) 60/35", "60/35 CAG", "c.276CAG[60];[35]" -> "60/35"
 * Returns '' for non-count HGVS strings (such as "c.52CAG" or "c.181T>G").
 */
var extractStrAlleles = function(variant: unknown) {
  var s = str(variant);
  if (!s) return '';
  var pair = /^(?:\(?[ACGTN]{2,8}\)?\s*)?([><≥≤~]?\s*\d{1,4})\s*\/\s*(?:\(?[ACGTN]{2,8}\)?\s*)?([><≥≤~]?\s*\d{1,4})(?:\s*\(?[ACGTN]{2,8}\)?|\s*(?:repeats?|rep\.?|repeti[cç][oõ]es))?$/i.exec(s);
  if (pair) {
    return pair[1].replace(/\s+/g, '') + '/' + pair[2].replace(/\s+/g, '');
  }
  var hgvsPair = /^(?:[cgmnr]\.[-*+\d_]+)?[ACGTN]{0,8}\[\s*([><≥≤~]?\d{1,4})\s*\]\s*[;\/,]\s*(?:(?:[cgmnr]\.[-*+\d_]+)?[ACGTN]{0,8})?\[\s*([><≥≤~]?\d{1,4})\s*\]$/i.exec(s);
  if (hgvsPair) {
    return hgvsPair[1] + '/' + hgvsPair[2];
  }
  var hgvsSingle = /^(?:[cgmnr]\.[-*+\d_]+)?[ACGTN]{2,8}\[\s*([><≥≤~]?\d{1,4})\s*\]$/i.exec(s);
  if (hgvsSingle) {
    return hgvsSingle[1];
  }
  return '';
};

// Internal helper for molecular/STR allele formatting used by both testLabel and formatPersonTestsForChart
var _molecularChartDescriptor = function(test: ChartTest, options?: ChartOptions): MolecularEntry {
  var shortProtein = !!(options && options.shortProtein);
  var info = classificationInfo(test.classification);
  var shortTag: string = info.code === 'DECLINED' ? translate(info.short) : info.short;
  var gene = _normGeneSymbol(test.gene);
  var variant = str(test.variant);
  var secondary = str(test.protein);
  var zyg = str(test.zygosity);

  if (info.code === 'DECLINED') {
    return { groupable: false, gene: gene, text: (gene ? gene + ' ' : '') + shortTag };
  }

  var strAlleles = extractStrAlleles(variant);
  if (strAlleles) {
    var strTag = (['PRE', 'INT', 'VUS'].indexOf(info.code) !== -1) ? shortTag : '';
    return {
      groupable: !!gene,
      gene: gene,
      locus: gene,
      allele: strAlleles,
      tag: strTag,
      text: [gene, strAlleles, strTag].filter(Boolean).join(' ')
    };
  }

  if (info.code === 'NEG') {
    return { groupable: false, gene: gene, text: (gene ? gene + ' ' : '') + shortTag };
  }

  var sp = '';
  if (shortProtein) {
    // Keep named alleles (e.g. RecNciI) verbatim. Unknown effects, repeat motifs
    // and RNA annotations in this shared field should not hide the DNA variant.
    var placeholder = /^(?:p\.\s*)?\(?(?:\?|=|0\??)\)?$/i.test(secondary);
    var annotation = /^(?:tRNA|rRNA)\b/i.test(secondary) || /^[ACGTN]{2,8}$/.test(secondary);
    sp = toShortProtein(secondary) || (!placeholder && !annotation && secondary) || toShortProtein(variant);
  }
  var fallbackProt = (!variant && toShortProtein(secondary)) ? secondary : '';
  var allele = sp || variant || fallbackProt;
  if (allele && isMitochondrialTest(test) && zyg && /\d+\s*%/.test(zyg)) {
    var pctMatch = zyg.match(/(\d+(?:[.,]\d+)?\s*%)/);
    if (pctMatch) allele += ' (' + pctMatch[1].replace(/\s+/g, '') + ')';
  }

  if (!gene || !allele) {
    var rawParts: string[] = [];
    if (gene) rawParts.push(gene);
    if (allele) rawParts.push(allele);
    if (shortTag) rawParts.push(shortTag);
    return { groupable: false, gene: gene, text: rawParts.join(' ') };
  }

  return {
    groupable: true,
    gene: gene,
    locus: gene,
    allele: allele,
    tag: shortTag,
    text: [gene, allele, shortTag].filter(Boolean).join(' ')
  };
};

/**
 * Short chart-label text for one test, e.g.:
 *   seq:       "BRCA1 c.68_69del P", "IDUA W402X P" (shortProtein), "MSH2 −", "MT-TL1 m.3243A>G (65%) P"
 *   karyotype: "46,XX", "47,XY,+21", "46,XX,t(11;22)(q23;q11.2) bal"
 *   array/cnv: "arr 22q11.21x1 P", "CMA −", "DMD del ex45-50 P"
 *   repeat:    "ATXN3 60/35", "FMR1 29/85 premut", "HTT 18/44"
 */
var testLabel = function(test: ChartTest | null | undefined, options?: ChartOptions): string {
  test = test || {};
  var tt = str(test.testType).toLowerCase();
  var info = classificationInfo(test.classification);
  var shortTag: string = info.code === 'DECLINED' ? translate(info.short) : info.short;
  var variant = str(test.variant);
  var secondary = str(test.protein);

  if (tt === 'cytogenetics') {
    var fallback = str(test.method) || secondary || 'ISCN';
    if (info.code === 'DECLINED') return (variant || fallback) + ' ' + shortTag;
    if (variant) {
      if (/^arr\b/i.test(variant)) {
        return _compactArrayIscn(variant) + ' ' + shortTag;
      }
      var isStandardNormal = /^46\s*,\s*(?:XX|XY)$/i.test(variant);
      if (isStandardNormal && (info.code === 'NEG' || info.code === '')) return variant.replace(/\s+/g, '');
      if (info.code === 'BAL') return variant + ' bal';
      if (info.code === 'VUS' || info.code === 'B' || info.code === 'LB') return variant + ' ' + shortTag;
      if (!isStandardNormal && (info.code === 'P' || info.code === 'POS' || info.code === '')) return variant;
      return variant + ' ' + shortTag;
    }
    return fallback + ' ' + shortTag;
  }

  return _molecularChartDescriptor(test, options).text;
};

/**
 * Formats all genetic tests of one person as structured `{ gene, text }` entries so the chart
 * renderer can italicize `gene` (HGNC convention) while keeping variants/ISCN/classifications upright.
 */
var formatPersonTestEntriesForChart = function(tests: ChartTests, options?: ChartOptions): ChartEntry[] {
  if (!Array.isArray(tests) || !tests.length) return [];
  var slots: ChartSlot[] = [];
  var groupsByLocus: Record<string, LocusGroup> = {};
  var summarizedCount = 0;

  if (options && options.summarizeNegativeTests) {
    var remaining = tests.filter(function(t: ChartTest | null) {
      return !t || t.classification !== 'NEG' ||
        (t.testType === 'cytogenetics' && checkChromosomalSexDiscordance(
          t.variant ?? '', options.gender ?? 'U', options.sexAtBirth ?? ''
        ));
    });
    if (tests.length - remaining.length > 1) {
      summarizedCount = tests.length - remaining.length;
      tests = remaining;
    }
  }

  tests.forEach(function(t: ChartTest | null) {
    t = t || {};
    var tt = str(t.testType).toLowerCase();
    if (tt === 'cytogenetics') {
      slots.push({ grouped: false, gene: '', text: testLabel(t, options) });
      return;
    }
    var desc = _molecularChartDescriptor(t, options);
    if (!desc.groupable) {
      slots.push({ grouped: false, gene: desc.gene || '', text: desc.text });
      return;
    }
    var key = desc.locus.toUpperCase();
    if (!groupsByLocus[key]) {
      var group: LocusGroup = { locus: desc.locus, items: [] };
      groupsByLocus[key] = group;
      slots.push({ grouped: true, group: group });
    }
    groupsByLocus[key].items.push(desc);
  });

  var entries = slots.map(function(slot) {
    if (!slot.grouped) return { gene: slot.gene || '', text: slot.text };
    var g = slot.group;
    if (g.items.length === 1) {
      return { gene: g.locus, text: g.items[0].text };
    }
    var firstTag = g.items[0].tag;
    var sameTag = g.items.every(function(it) { return it.tag === firstTag; });
    if (sameTag) {
      var joined = g.items.map(function(it) { return it.allele; }).join(' / ');
      return { gene: g.locus, text: [g.locus, joined, firstTag].filter(Boolean).join(' ') };
    }
    var perAllele = g.items.map(function(it) {
      return it.tag ? (it.allele + ' ' + it.tag) : it.allele;
    }).join(' / ');
    return { gene: g.locus, text: g.locus + ' ' + perAllele };
  }).filter(function(entry) { return !!entry.text; });
  if (summarizedCount) {
    entries.push({ gene: '', text: summarizedCount + ' ' + translate('normal/negative tests') });
  }
  return entries;
};

/**
 * Formats all genetic tests of one person for the pedigree chart, grouping multiple variants in the
 * same gene onto a single line as "GENE variant1 / variant2" (e.g. "CFTR c.1521_1523del / c.1624G>T P"
 * or "IDUA W402X / Q70X P" when options.shortProtein is enabled).
 */
var formatPersonTestsForChart = function(tests: ChartTests, options?: ChartOptions): string[] {
  return formatPersonTestEntriesForChart(tests, options).map(function(e) { return e.text; });
};

// Invitae/Progeny test value: 0 unknown, 1 positive, 2 negative, 3 declined testing
var toInvitaeValue = function(test: ChartTest): string {
  var r = testResult(test);
  if (r === 'positive') return '1';
  if (r === 'negative') return '2';
  if (r === 'declined') return '3';
  if (r === '' && test.invitaeValue && ['1', '2', '3'].indexOf(test.invitaeValue) === -1) {
    return test.invitaeValue; // unknown/pending: keep whatever code the imported file had
  }
  return '0'; // unknown, pending, or VUS/INT (no Progeny code; kept in the classification attribute)
};

var fromInvitaeValue = function(value: unknown) {
  switch (str(value)) {
    case '1': return 'POS';
    case '2': return 'NEG';
    case '3': return 'DECLINED';
  }
  return '';
};

// Whether the classification must be written as an extra attribute because the Progeny value
// alone does not say it (P vs LP vs BAL vs PRE, LB vs B, and VUS/INT, which Progeny stores as unknown)
var needsClassificationAttribute = function(test: Pick<GeneticTest, 'classification'>) {
  return ['P', 'LP', 'BAL', 'PRE', 'INT', 'LB', 'B', 'VUS'].indexOf(test.classification) !== -1;
};

export {
  ANCESTRY_OPTIONS, normalizeAncestry, hasAshkenaziAncestry,
  CLASSIFICATIONS, ZYGOSITIES, CNV_COPY_STATES,
  HETEROPLASMY_SUGGESTIONS, CYTOGENETICS_STATE_SUGGESTIONS, METHOD_SUGGESTIONS, splitTranscriptVariant,
  TEST_TYPES, REPEAT_LOCI, STR_LOCUS_TO_GENE, CONTRALATERAL_FIELD, DIAGNOSIS_TYPES, RECEPTOR_VALUES, LATERALITY_VALUES,
  testTypeInfo, classificationsForTestType, isMitochondrialTest,
  classificationInfo, testResult, normalizeTest, normalizeTests, isNonEmptyTest,
  normalizeDetail, normalizeDetails, isEmptyDetail, clone, toInvitaeAge, compactAge,
  isCancer, partitionDisordersByCancer, suggestedFields, toShortProtein, extractStrAlleles, testLabel,
  formatPersonTestEntriesForChart, formatPersonTestsForChart,
  toInvitaeValue, fromInvitaeValue, needsClassificationAttribute
};
