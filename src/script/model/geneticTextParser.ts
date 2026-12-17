/**
 * Reads genetic test results written as free text (a lab report or a note in the medical record,
 * in Portuguese, English or Spanish) and splits them into the fields of a test result: gene,
 * variant (HGVS c. or exon deletion / duplication), protein change, zygosity, classification, test
 * type, laboratory, date and transcript.
 *
 *   "BRCA2 NM_000059.4:c.5946del p.(Ser1982Argfs*22) em heterozigose, patogênica (Fleury, 12/03/2023)"
 *   → { gene: 'BRCA2', variant: 'c.5946del', protein: 'p.(Ser1982Argfs*22)', zygosity: 'het',
 *       classification: 'P', lab: 'Fleury', date: '2023-03-12', transcript: 'NM_000059.4' }
 *
 * Several variants in the same text give several results. Each variant takes the gene written
 * nearest before it (or right after it), and the zygosity, classification and so on written between
 * it and the next variant's gene; what is written before the first one ("Variantes patogênicas em
 * heterozigose: ...") applies to all. A text with no variant but a negative result ("painel negativo
 * para BRCA1 e BRCA2") gives one negative result per gene named.
 *
 * Nothing is looked up: the fields are only filled from the text, to be checked by the user.
 */

import type { GeneticTest } from 'pedigree/model/types';

interface TextSpan {
  index: number;
  end: number;
}
interface GeneToken extends TextSpan {
  symbol: string;
}
type ParsedVariant = TextSpan & (
  | { kind: 'c' | 'cnv' | 'rs'; variant: string }
  | { kind: 'p'; variant: ''; protein: string }
);
type MatchPattern<Code extends string> = readonly [code: Code, pattern: RegExp];
type VariantClass = 'LP' | 'P' | 'VUS' | 'LB' | 'B';
type RepeatClass = 'PRE' | 'INT' | 'P' | 'NEG';
type Zygosity = 'hemi' | 'hom' | 'het';
type PositionRange = [start: number, end: number];

// Words in capitals that are not gene symbols (methods, classes, units, words of reports)
var NOT_GENES = ('DNA RNA CDNA MRNA VUS VSI CNV CNVS SNV SNVS INDEL MLPA PCR QPCR NGS WES WGS HGVS ACMG AMP CAP ' +
  'OMIM HPO ORPHA MONDO NM NP NC NG NR ENST LRG ID CID CRM CPF RG SUS UTI USA EUA UK EU OK LAB LTDA SA ' +
  'GENE GENES GEN PAINEL PANEL EXOMA EXOME GENOMA GENOME LAUDO EXAME TESTE TEST DATA DATE RESULTADO ' +
  'RESULT NEGATIVO NEGATIVE POSITIVO POSITIVE HET HOM HEMI AD AR XL XLR XLD MT YL LP LB VS NA ND NR ' +
  'DR DRA PROF MAE PAI AVO TIA TIO IRMA FILHA FILHO SIM NAO NO YES HIGH LOW II III IV VI VII VIII IX XI XII ' +
  'XIII XIV XV CLASSE CLASS ART REF OBS NOTA NOTE ATT ANO ANOS DIA DIAS MES MESES HPV HIV HCV HBV COVID ' +
  'MRI RNM TC CT ECG ECO EEG IMC BMI IARC NCCN ESMO ASCO UNK DEL DUP INS INV FS TER EXON EXONS ' +
  'CMA CGH FISH ISCN ROH UPD AOH LOH STR CGG CAG CTG CCG GCN CCTG AAGGG GGGGCC ' +
  'GRCH37 GRCH38 HG18 HG19 HG38 T2T MB KB BP').split(' ');

var STOP: Partial<Record<string, true>> = {};
NOT_GENES.forEach(function(w) { STOP[w] = true; });

// ACMG criteria (PVS1, PM2, BP4...) and similar codes
var CRITERION = /^(PVS|PS|PM|PP|BA|BS|BP)\d+$/;

var KNOWN_LABS = ['Fleury', 'DASA', 'Mendelics', 'Invitae', 'Ambry', 'GeneDx', 'Myriad', 'Hermes Pardini', 'Genomika',
  'Sabin', 'Centogene', 'Blueprint Genetics', 'Color', 'Igenomix', 'DB Diagnósticos', 'Diagnósticos do Brasil',
  'Albert Einstein', 'Sírio-Libanês', 'Progenética', 'GenePro', 'Neogenomica', 'Oncoclínicas', 'Natera',
  'PreventionGenetics', 'Prevention Genetics', 'Fulgent', 'Quest', 'LabCorp', 'Baylor', 'Mayo Clinic', 'Labforce', 'Genera', 'Hospital Israelita'];

var escapeRe = function(s: string) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); };

var isGeneToken = function(token: string): boolean {
  if (!token || token.length < 2 || token.length > 10) return false;
  var upper = token.toUpperCase();
  if (STOP[upper] || CRITERION.test(upper)) return false;
  if (/^[A-Z][A-Z0-9]+(-[A-Z0-9]+)?$/.test(token)) {
    // all-letter words in capitals: gene symbols are short (ATM, APC, PTEN, MUTYH, EPCAM)
    return /\d/.test(token) || token.length <= 6;
  }
  // mixed case only with a digit (C9orf72)
  return /^[A-Z][A-Za-z0-9]*\d[A-Za-z0-9]*$/.test(token) && /[A-Z]{1,}/.test(token);
};

/** Every gene-like token with its position: [{ symbol, index, end }] */
var findGenes = function(text: string): GeneToken[] {
  var out: GeneToken[] = [];
  // accented letters are part of the word ("PATOGÊNICA" is one word, not the symbol "PATOG")
  var re = /[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9]*(?:-[A-Z0-9]+)?/g;
  var m;
  while ((m = re.exec(text))) {
    var token = m[0];
    var before = text.charAt(m.index - 1);
    // part of a transcript or of HGVS (NM_000059, c.68): not a gene
    if (before === '_' || before === '.' || /^[cgmnrp]$/.test(token)) continue;
    var gene = isGeneToken(token);
    // "gene brca2", "gen brca1": a symbol written in lower case after the word gene
    if (!gene && /(?:^|[^A-Za-z])(gene|gen)\s+$/i.test(text.slice(Math.max(0, m.index - 8), m.index)) &&
        isGeneToken(token.toUpperCase())) {
      gene = true;
    }
    if (gene) out.push({ symbol: token.toUpperCase().replace(/^C(\d+)ORF/, 'C$1orf'), index: m.index, end: m.index + token.length });
  }
  return out;
};

// trims punctuation that ends the sentence, and closing brackets with no opening one
var trimNotation = function(s: string) {
  s = s.replace(/\s+/g, '');
  for (;;) {
    var last = s.charAt(s.length - 1);
    if (/[.,:;]/.test(last)) {
      s = s.slice(0, -1);
      continue;
    }
    if (last === ')' || last === ']') {
      var open = last === ')' ? '(' : '[';
      var opens = s.split(open).length - 1, closes = s.split(last).length - 1;
      if (closes > opens) {
        s = s.slice(0, -1);
        continue;
      }
    }
    return s;
  }
};

/** Variants with their position: [{ variant, index, end, kind }] */
var findVariants = function(text: string): ParsedVariant[] {
  var out: ParsedVariant[] = [];
  var m;
  // HGVS c. (nuclear) and m. (mitochondrial: m.3243A>G)
  var reC = /(^|[^A-Za-z0-9_])([cm]\.\s?[-*+(?0-9][^\s,;]*)/gi;
  while ((m = reC.exec(text))) {
    var start = m.index + m[1].length;
    var v = trimNotation(m[2]);
    v = v.charAt(0).toLowerCase() + '.' + v.slice(2);
    if (/\d/.test(v)) out.push({ variant: v, index: start, end: start + m[2].length, kind: 'c' });
  }
  // exon deletions / duplications: "deleção dos éxons 1 a 3", "exon 13 duplication", "del ex 8-9"
  var exon = '(?:[eé]x(?:on|ons|ão|ões|on|ones)?\\.?)';
  var range = '(\\d+)(?:\\s*(?:-|–|a|ao|to|e|and|y)\\s*(\\d+))?';
  var reCnv1 = new RegExp('(dele[cç][aã]o|deletion|duplica[cç][aã]o|duplication|del|dup)\\s+(?:heterozig\\w*\\s+|heterozyg\\w*\\s+)?(?:d[oe]s?|of(?:\\s+the)?)?\\s*' + exon + '\\s*' + range, 'gi');
  while ((m = reCnv1.exec(text))) {
    out.push({ variant: (/^d[eu]l|^dele/i.test(m[1]) && !/^dup/i.test(m[1]) ? 'del' : 'dup') + ' ex' + m[2] + (m[3] ? '-' + m[3] : ''),
      index: m.index, end: m.index + m[0].length, kind: 'cnv' });
  }
  var reCnv2 = new RegExp(exon + '\\s*' + range + '\\s+(dele[cç][aã]o|deleted|deletion|deletad[oa]s?|duplica[cç][aã]o|duplication|duplicated|duplicad[oa]s?)', 'gi');
  while ((m = reCnv2.exec(text))) {
    out.push({ variant: (/^del/i.test(m[3]) ? 'del' : 'dup') + ' ex' + m[1] + (m[2] ? '-' + m[2] : ''),
      index: m.index, end: m.index + m[0].length, kind: 'cnv' });
  }
  // rsID, when it is the only notation of a variant
  var reRs = /\b(rs\d{3,})\b/g;
  while ((m = reRs.exec(text))) {
    out.push({ variant: m[1], index: m.index, end: m.index + m[1].length, kind: 'rs' });
  }
  // protein change written without c. ("p.Arg1443Ter"), kept when no c. is close to it
  var reP = /(^|[^A-Za-z0-9_])(p\.\s?\(?[A-Z*=?][^\s,;]*)/g;
  while ((m = reP.exec(text))) {
    var pStart = m.index + m[1].length;
    out.push({ variant: '', protein: trimNotation(m[2]), index: pStart, end: pStart + m[2].length, kind: 'p' });
  }
  out.sort(function(a, b) { return a.index - b.index; });
  // drop overlaps (a CNV matched twice) and rsIDs / protein changes that go with a nearby c.
  var cs = out.filter(function(v) { return v.kind === 'c' || v.kind === 'cnv'; });
  var near = function(v: ParsedVariant, dist: number) {
    return cs.some(function(c) { return Math.abs(c.index - v.index) <= dist; });
  };
  var kept: ParsedVariant[] = [];
  out.forEach(function(v) {
    if ((v.kind === 'rs' && near(v, 80)) || (v.kind === 'p' && near(v, 70))) return;
    var last = kept[kept.length - 1];
    if (last && v.index < last.end) return;
    kept.push(v);
  });
  return kept;
};

// earliest match of any of the patterns: [code, regex] pairs; returns { code, index } or null
var earliest = function<Code extends string>(
  text: string, patterns: readonly MatchPattern<Code>[]
): { code: Code; index: number } | null {
  var best: { code: Code; index: number } | null = null;
  patterns.forEach(function(p) {
    p[1].lastIndex = 0;
    var m = p[1].exec(text);
    if (m && (!best || m.index < best.index)) best = { code: p[0], index: m.index };
  });
  return best;
};

var CLASS_PATTERNS: readonly MatchPattern<VariantClass>[] = [
  ['LP', /provavelmente\s+patog[eê]nic|likely\s+pathogenic|probablemente\s+patog[eé]nic|\bLP\b|\bclass[e]?\s*(?:IV|4)\b/i],
  ['P', /(?:^|[^a-zà-ú])(?:patog[eê]nic|pathogenic|patog[eé]nic|deleteri)|\bclass[e]?\s*(?:V|5)\b/i],
  ['VUS', /\bVUS\b|\bVSI\b|significado\s+(?:cl[ií]nico\s+)?incerto|uncertain\s+significance|significado\s+incierto|\bclass[e]?\s*(?:III|3)\b/i],
  ['LB', /provavelmente\s+benign|likely\s+benign|probablemente\s+benign|\bLB\b|\bclass[e]?\s*(?:II|2)\b/i],
  ['B', /(?:^|[^a-zà-ú])(?:benign|benigna|benigno)|\bclass[e]?\s*(?:I|1)\b/i]
];

var ZYG_PATTERNS: readonly MatchPattern<Zygosity>[] = [
  ['hemi', /hemiz[iy]g|hemic[iy]g|\bhemi\b/i],
  ['hom', /homoz[iy]g|homoc[iy]g|\bhom\b/i],
  ['het', /heteroz[iy]g|heteroc[iy]g|compound\s+het|\bem\s+trans\b|\bin\s+trans\b|\bhet\b/i]
];

var TARGETED = /segrega|variante\s+familiar|familial\s+variant|known\s+variant|teste\s+(?:direcionado|alvo)|targeted|site[- ]specific|single[- ]site|pesquisa\s+(?:da|de)\s+variante|cascata|cascade/i;

var NEGATIVE = /negativ|n[aã]o\s+(?:foram\s+|foi\s+)?(?:identificad|detectad|encontrad)|no\s+(?:pathogenic\s+|clinically\s+significant\s+)?(?:variants?|mutations?)\s+(?:were\s+)?(?:identified|detected|found)|sem\s+variantes|no\s+se\s+(?:identificaron|detectaron)/i;

// ISO date (yyyy-mm-dd) from dd/mm/yyyy, dd-mm-yyyy, dd.mm.yyyy, yyyy-mm-dd or mm/yyyy
var findDate = function(text: string): string {
  var m = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/.exec(text);
  var y, mo, d;
  if (m) {
    y = +m[1]; mo = +m[2]; d = +m[3];
  } else if ((m = /\b(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4}|\d{2})\b/.exec(text))) {
    d = +m[1]; mo = +m[2]; y = +m[3];
    if (mo > 12 && d <= 12) { var t = d; d = mo; mo = t; } // written month first
    if (y < 100) y += y < 50 ? 2000 : 1900;
  } else if ((m = /\b(\d{1,2})\/(\d{4})\b/.exec(text))) {
    d = 1; mo = +m[1]; y = +m[2];
  } else {
    return '';
  }
  if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && y >= 1980 && y <= 2100)) return '';
  var pad = function(n: number) { return (n < 10 ? '0' : '') + n; };
  return y + '-' + pad(mo) + '-' + pad(d);
};

var findLab = function(text: string): string {
  // the name must start with a capital (no "i" flag: "laboratório de referência" is not a name)
  var m = /(?:[Ll]aborat[óo]rio|LABORAT[ÓO]RIO|[Ll]aboratory|LABORATORY|\b[Ll]ab\b\.?)\s*[:\-–]?\s*([A-ZÀ-Ú][^\n,;()]{1,40}?)(?=\s*(?:[,;()\n]|\.\s|\.$|$|\s+em\s+\d|\s+on\s+\d|\s+\d{1,2}\/))/.exec(text);
  if (m) {
    var name = m[1].trim().replace(/\s+(em|on|de|in)$/i, '');
    if (name && !/^(de|da|do|para|for)$/i.test(name)) return name;
  }
  for (var i = 0; i < KNOWN_LABS.length; i++) {
    if (new RegExp('(^|[^A-Za-zÀ-ú])' + escapeRe(KNOWN_LABS[i]) + '($|[^A-Za-zÀ-ú])', 'i').test(text)) return KNOWN_LABS[i];
  }
  return '';
};

var findTranscript = function(text: string): string {
  var m = /\b(NM_\d+(?:\.\d+)?)/.exec(text);
  return m ? m[1] : '';
};

var emptyTest = function(): GeneticTest {
  return { gene: '', transcript: '', classification: '', variant: '', protein: '', zygosity: '', method: '', testType: '', lab: '', date: '', comment: '' };
};

var REPEAT_CLASS_PATTERNS: readonly MatchPattern<RepeatClass>[] = [
  ['PRE', /pr[eé][- ]?muta[cç][aã]o|premutation|penetr[aâ]ncia\s+reduzida|reduced\s+penetrance/i],
  ['INT', /intermedi[aá]ri[oa]|intermediate|zona\s+cinzenta|gr[ae]y\s+zone/i],
  ['P',   /muta[cç][aã]o\s+completa|full\s+mutation|expans[aã]o\s+patog[eê]nic|pathogenic\s+expansion|(?:^|[^a-zà-ú])(?:patog[eê]nic|pathogenic|patog[eé]nic)/i],
  ['NEG', /\b(?:faixa\s+)?normal\b|sem\s+expans[aã]o|no\s+expansion|negativ/i]
];

var LOCUS_TO_GENE: Partial<Record<string, string>> = {
  SCA1: 'ATXN1', SCA2: 'ATXN2', SCA3: 'ATXN3', SCA6: 'CACNA1A', SCA7: 'ATXN7', SCA8: 'ATXN8OS',
  SCA10: 'ATXN10', SCA12: 'PPP2R2B', SCA17: 'TBP', SCA27B: 'FGF14', SCA31: 'BEAN1', SCA36: 'NOP56', DRPLA: 'ATN1'
};

var DEFAULT_MOTIF_BY_GENE: Partial<Record<string, string>> = {
  FMR1: 'CGG', AFF2: 'CCG', HTT: 'CAG', DMPK: 'CTG', CNBP: 'CCTG', C9orf72: 'GGGGCC', C9ORF72: 'GGGGCC',
  FXN: 'GAA', ATXN1: 'CAG', ATXN2: 'CAG', ATXN3: 'CAG', ATXN8OS: 'CTG', ATXN10: 'ATTCT', CACNA1A: 'CAG',
  ATXN7: 'CAG', PPP2R2B: 'CAG', TBP: 'CAG', FGF14: 'GAA', NOP56: 'GGCCTG',
  ATN1: 'CAG', AR: 'CAG', PABPN1: 'GCN', RFC1: 'AAGGG'
};

var findSize = function(text: string): string {
  var m = /(\d+(?:[.,]\d+)?)\s*(Mb|Kb|kb|mb)\b/.exec(text);
  return m ? (m[1].replace(',', '.') + ' ' + (m[2].toLowerCase() === 'kb' ? 'kb' : 'Mb')) : '';
};

/** Heteroplasmy of a mitochondrial variant: "65%", "Homoplasmy (100%)", "Heteroplasmy" or '' */
var findHeteroplasmy = function(text: string): string {
  if (/homoplasm/i.test(text)) return 'Homoplasmy (100%)';
  var pct = /(\d{1,3}(?:[.,]\d+)?)\s*%/.exec(text);
  if (pct) return pct[1].replace(',', '.') + '%';
  if (/heteroplasm/i.test(text)) return 'Heteroplasmy';
  return '';
};

/** Number of cells analysed in a karyotype: "20 metaphases", "100 nuclei" or '' */
var findCellCount = function(text: string): string {
  var m = /(\d{1,4})\s*(?:met[aá]fases|metaphases|metafases|c[eé]lulas|cells)/i.exec(text);
  if (m) return m[1] + ' metaphases';
  m = /(\d{1,4})\s*(?:n[uú]cleos|nuclei)/i.exec(text);
  return m ? m[1] + ' interphase nuclei (FISH)' : '';
};

/**
 * Cytogenetic, CNV and repeat-expansion results, in the same shape as sequencing results:
 * { gene, testType, variant, protein, zygosity, classification, lab, date, comment }
 */
var parseSpecialTests = function(text: string, labAll: string, dateAll: string, targetedAll: boolean): GeneticTest[] {
  var special: GeneticTest[] = [];
  var consumed: PositionRange[] = [];
  var mark = function(s: number, e: number) { consumed.push([s, e]); };
  var overlaps = function(s: number, e: number) {
    return consumed.some(function(c) { return s < c[1] && e > c[0]; });
  };
  var make = function(fields: Partial<GeneticTest>): GeneticTest {
    var t = Object.assign(emptyTest(), fields);
    t.lab = labAll;
    t.date = dateAll;
    return t;
  };

  // 1) ISCN microarray CNVs: e.g. "arr[GRCh38] 22q11.21(18912231_21465672)x1"
  var reArr = /\barr(?:\[[^\]]+\])?\s*([0-9XYM]+[pq][0-9.]+(?:-[0-9XYM]*[pq][0-9.]+|[pq][0-9.]+)?)\s*\(([\d_,\s]+)\)\s*[x×]\s*(\d+)/gi;
  var m;
  while ((m = reArr.exec(text))) {
    var cn = m[3];
    var isLossOrGain = cn !== '2';
    var cls = earliest(text, CLASS_PATTERNS);
    var gList = findGenes(text);
    var arrPlat = /snp[- ]?array/i.test(text) ? 'SNP-array' : 'CMA';
    special.push(make({
      testType: 'cytogenetics',
      gene: '',
      variant: m[0].replace(/\s+/g, ' ').trim(),
      protein: findSize(text),
      method: arrPlat,
      zygosity: '',
      classification: cls ? cls.code : (isLossOrGain ? 'P' : 'NEG')
    }));
    mark(m.index, m.index + m[0].length);
  }

  // 2) Prose cytoband CNVs: e.g. "microdeleção em 22q11.21 (2,5 Mb), patogênica"
  var reBandCnv = /\b(?:micro)?(dele[cç][aã]o|deletion|perda|loss|duplica[cç][aã]o|duplication|ganho|gain|triplica[cç][aã]o|triplication)\b[^.;\n]{0,45}?\b((?:1\d|2[0-2]|[1-9]|[XY])[pq]\d+(?:\.\d+)?(?:-[pq]?\d+(?:\.\d+)?)?)\b/gi;
  while ((m = reBandCnv.exec(text))) {
    if (overlaps(m.index, m.index + m[0].length)) continue;
    var kindWord = m[1].toLowerCase();
    var cType = /^tri/.test(kindWord) ? 'tri' : (/^dup|^ganh|^gain/.test(kindWord) ? 'dup' : 'del');
    var cls2 = earliest(text, CLASS_PATTERNS);
    var gList2 = findGenes(text);
    var isArray = /\b(?:cgh|snp)[- ]?array|microarray|\bcma\b/i.test(text);
    var method = /\bmlpa\b/i.test(text) ? 'MLPA' : (/\bfish\b/i.test(text) ? 'FISH' : (/\bqpcr\b/i.test(text) ? 'qPCR' : ''));
    special.push(make({
      testType: isArray ? 'cytogenetics' : (targetedAll ? 'targeted' : ''),
      gene: isArray ? '' : (gList2.length ? gList2[0].symbol : ''),
      variant: cType + ' ' + m[2],
      protein: [findSize(text), method].filter(Boolean).join(', '),
      zygosity: isArray ? '' : (cType === 'del' ? 'het' : ''),
      classification: cls2 ? cls2.code : ''
    }));
    mark(m.index, m.index + m[0].length);
  }

  // 3) Negative microarray sentence ("CGH-array normal", "CMA sem alterações")
  if (!special.length && /\b(?:cgh[- ]?array|snp[- ]?array|microarray|\bcma\b)/i.test(text) &&
      (/\bnormal\b|sem\s+(?:altera|cnv)|no\s+(?:clinically\s+significant\s+|pathogenic\s+)?(?:cnv|copy\s+number|alteration|imbalance)/i.test(text) || NEGATIVE.test(text))) {
    special.push(make({
      testType: 'cytogenetics',
      method: /snp[- ]?array/i.test(text) ? 'SNP-array' : 'CMA',
      classification: 'NEG'
    }));
  }

  // 4) Karyotypes (ISCN): "46,XX", "47,XY,+21", "46,XX,t(11;22)(q23;q11.2)", "mos 45,X[15]/46,XX[15]"
  var reKar = /\b((?:mos\s+)?4[5-9]\s*,\s*(?:XXY|XYY|XXX|XXXX|XX|XY|X)(?:[,\s\[][^\n.;]*?)?)(?=\s*(?:[.;\n]|$|\s[-–—]\s|\b(?:normal|alterad|anormal|abnormal|equilibrad|balancead|balanced|portador|carrier|laborat|lab\b|em\s+\d|on\s+\d|\d{1,4}\s*(?:met[aá]fases|metaphases|c[eé]lulas|cells)|\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4})))/gi;
  while ((m = reKar.exec(text))) {
    if (overlaps(m.index, m.index + m[0].length)) continue;
    var rawK = m[1].trim().replace(/[,;:\s(]+$/, '');
    var compactK = rawK.replace(/\s*,\s*/g, ',');
    var kClass = '';
    if (/polimorf|heteromorf|inv\(9\)\(p1[12]q13\)/i.test(text + ' ' + compactK)) {
      kClass = 'B';
    } else if (/^46,(?:XX|XY)$/i.test(compactK)) {
      kClass = 'NEG';
    } else if (/(?:^|,)(?:t|rob|inv)\(/i.test(compactK) && !/(?:^|,)(?:[+-]|del|dup|der|add|r|i|dic|mar)\b/i.test(compactK) && /^46,/i.test(compactK)) {
      kClass = 'BAL';
    } else {
      var explicitCls = earliest(text, CLASS_PATTERNS);
      kClass = explicitCls ? explicitCls.code : 'P';
    }
    // mosaic counts written in the formula ("mos 45,X[15]/46,XX[15]") are the cell count
    var mosCells = compactK.match(/\[\d+\]/g);
    var bphsM = /(\d{3,4})\s*(?:bphs|bandas|bands)/i.exec(text);
    special.push(make({
      testType: 'cytogenetics',
      variant: compactK,
      protein: bphsM ? (bphsM[1] + ' bphs') : '',
      method: /banda\s*g|g[- ]?band/i.test(text) ? 'G-banding' : (/\bfish\b/i.test(text) ? 'FISH' : ''),
      zygosity: findCellCount(text) || (mosCells && mosCells.length > 1 ? 'Mosaic (' + mosCells.join('/') + ')' : (kClass === 'BAL' ? 'Balanced carrier' : '')),
      classification: kClass
    }));
    mark(m.index, m.index + m[0].length);
  }

  // 5) Tandem repeat expansions / Southern blot: "FMR1: 29 / 85 repetições CGG (pré-mutação)", "HTT 18 e 44 CAG", "ATXN3 60/35"
  var hasRepeatCue = /\b(?:repeti[cç][oõ]es|repeats?|repeticiones|expans[aã]o|expansion|x\s*fr[aá]gil|fragile\s*x|pré[- ]?muta[cç][aã]o|premutation|southern|CGG|GGGGCC|AAGGG|CCTG)\b/i.test(text) ||
    (/\b(?:FMR1|HTT|DMPK|C9orf72|FXN|ATXN\d+[A-Z]*|SCA\d+[A-Z]*|DRPLA|TBP|ATN1|CACNA1A|PPP2R2B|FGF14|BEAN1|NOP56|RFC1|CNBP|PABPN1)\b/i.test(text) && /\b(?:CAG|CTG|GAA|CGG|GGGGCC|\d+\s*[\/e]\s*[><]?\d+)\b/i.test(text));
  if (hasRepeatCue) {
    var motifM = /\b(GGGGCC|GGCCTG|AAGGG|CCTG|CGG|CAG|CTG|GAA|CCG|GCN)\b/i.exec(text);
    var rawMotif = motifM ? motifM[1].toUpperCase() : '';
    var rGenes = findGenes(text).filter(function(g) { return g.symbol !== rawMotif; });
    var rawSym = rGenes.length ? rGenes[0].symbol : (/x\s*fr[aá]gil|fragile\s*x/i.test(text) ? 'FMR1' : '');
    var rGene = LOCUS_TO_GENE[rawSym] || rawSym;
    var motif = rawMotif || (DEFAULT_MOTIF_BY_GENE[rGene] || '');
    var cleanForAlleles = text
      .replace(/\b\d{4}-\d{1,2}-\d{1,2}\b/g, ' ')
      .replace(/\b\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}\b/g, ' ')
      .replace(/\b[A-Z][A-Z0-9]*\d[A-Z]*\b/g, ' '); // gene/locus symbols with digits (FMR1, ATXN3, SCA27B)
    var pairM = /([><≥≤]?\s*\d{1,4})\s*(?:\/|\be\b|\band\b|\by\b|,)\s*([><≥≤]?\s*\d{1,4})\s*(?:repeti|repeat|alel|cgg|cag|ctg|gaa|ggggcc)?/i.exec(cleanForAlleles);
    var singleM = !pairM ? /([><≥≤]\s*\d{2,4}|\d{2,4})\s*(?:repeti[cç][oõ]es|repeats?|repeticiones|cgg|cag|ctg|gaa|ggggcc)\b/i.exec(cleanForAlleles) : null;
    if (rGene || pairM || singleM) {
      var rCls = earliest(text, REPEAT_CLASS_PATTERNS) || earliest(text, CLASS_PATTERNS);
      var alleles = pairM ? pairM[1].replace(/\s+/g, '') + ' / ' + pairM[2].replace(/\s+/g, '') :
        (singleM ? singleM[1].replace(/\s+/g, '') : '');
      var methyl = '';
      if (/desmetil|unmethyl|n[aã]o\s+metilad/i.test(text)) methyl = 'Unmethylated';
      else if (/parcialmente\s+metilad|partially\s+methyl/i.test(text)) methyl = 'Partially methylated';
      else if (/metilad|methylated/i.test(text)) methyl = 'Methylated';
      special.push(make({
        testType: targetedAll ? 'targeted' : '',
        gene: rGene,
        variant: alleles,
        protein: motif,
        zygosity: /mosaic/i.test(text) ? 'mosaic' : '',
        classification: rCls ? rCls.code : ''
      }));
    }
  }

  return special;
};

/**
 * Test results with the fields inferred from the input, or an empty list.
 */
var parseGeneticText = function(input: unknown): GeneticTest[] {
  var text = String(input || '').replace(/\r/g, '').replace(/[‐-‒−]/g, '-').replace(/ /g, ' ');
  if (!text.trim()) return [];

  var labAll = findLab(text), dateAll = findDate(text), targetedAll = TARGETED.test(text);
  var variants = findVariants(text);
  var specialResults = parseSpecialTests(text, labAll, dateAll, targetedAll);
  if (!variants.length && specialResults.length) {
    return specialResults;
  }

  // words inside the notation (p.(Ser1982Argfs*22)) are not genes
  var notation: PositionRange[] = [];
  var reNotation = /(^|[^A-Za-z0-9_])([cpgnrm]\.\s?[^\s,;]+)/gi;
  var nm;
  while ((nm = reNotation.exec(text))) notation.push([nm.index + nm[1].length, nm.index + nm[0].length]);
  var genes = findGenes(text).filter(function(g) {
    return !notation.some(function(s) { return g.index >= s[0] && g.index < s[1]; });
  });
  var results = specialResults.slice(0);

  if (!variants.length) {
    // negative report: one negative result per gene named in the sentences that say so
    if (!NEGATIVE.test(text)) return results;
    var seen: Partial<Record<string, true>> = {};
    text.split(/\n|;|\.\s+(?=[A-ZÀ-Ú])/).forEach(function(sentence) {
      if (!NEGATIVE.test(sentence)) return;
      findGenes(sentence).forEach(function(g) {
        if (seen[g.symbol] || Object.keys(seen).length >= 60) return;
        seen[g.symbol] = true;
        var t = emptyTest();
        t.gene = g.symbol;
        t.classification = 'NEG';
        t.lab = labAll;
        t.date = dateAll;
        t.testType = targetedAll ? 'targeted' : '';
        results.push(t);
      });
    });
    return results;
  }

  // the gene of each variant: the nearest one written before it (after the previous variant),
  // otherwise the first one right after it
  var leads: { gene: GeneToken | null; start: number }[] = [];
  variants.forEach(function(v, i) {
    var prevEnd = i > 0 ? variants[i - 1].end : 0;
    var nextStart = i + 1 < variants.length ? variants[i + 1].index : text.length;
    var before = genes.filter(function(g) { return g.index >= prevEnd && g.end <= v.index; });
    var gene = before.length ? before[before.length - 1] : null;
    if (!gene) {
      gene = genes.filter(function(g) { return g.index >= v.end && g.index < nextStart && g.index - v.end < 60; })[0] || null;
    }
    var inherited = false;
    if (!gene && i > 0) {
      gene = leads[i - 1].gene; // another variant of the same gene
      inherited = true;
    }
    leads.push({ gene: gene, start: gene && !inherited && gene.index < v.index ? gene.index : v.index });
  });

  var prefix = text.slice(0, leads[0].start);
  // "..., ambas patogênicas" / "both pathogenic": what follows the last variant applies to all
  var lastVariant = variants[variants.length - 1];
  var suffix = text.slice(lastVariant.end);
  var shared = /\b(ambas|ambos|both|todas|todos|all|las\s+dos|los\s+dos)\b/i.test(suffix) ? suffix : '';
  variants.forEach(function(v, i) {
    var end = i + 1 < variants.length ? leads[i + 1].start : text.length;
    if (end <= v.index) end = i + 1 < variants.length ? variants[i + 1].index : text.length;
    var region = text.slice(leads[i].start, end);
    var single = variants.length === 1;
    var scope = single ? text : region;
    var t = emptyTest();
    t.gene = leads[i].gene?.symbol ?? '';
    if (v.kind === 'p') {
      t.protein = v.protein;
    } else {
      t.variant = v.variant;
      var afterVariant = text.slice(v.end, end);
      var p = /(^|[^A-Za-z0-9_])(p\.\s?\(?[A-Z*=?][^\s,;]*)/.exec(afterVariant);
      if (p && p.index < 70) t.protein = trimNotation(p[2]);
    }
    var cls = earliest(scope, CLASS_PATTERNS) || earliest(prefix, CLASS_PATTERNS) || earliest(shared, CLASS_PATTERNS);
    t.classification = cls ? cls.code : '';
    if (/^m\./.test(t.variant) || /^MT-/.test(t.gene)) {
      // mitochondrial: heteroplasmy level instead of zygosity
      t.zygosity = findHeteroplasmy(scope);
    } else {
      var zyg = earliest(scope, ZYG_PATTERNS) || earliest(prefix, ZYG_PATTERNS) || earliest(shared, ZYG_PATTERNS);
      t.zygosity = zyg ? zyg.code : '';
    }
    t.testType = (TARGETED.test(scope) || TARGETED.test(prefix) || targetedAll) ? 'targeted' : '';
    t.lab = findLab(scope) || labAll;
    t.date = findDate(scope) || dateAll;
    t.transcript = findTranscript(region) || (single ? findTranscript(text) : '');
    if (!t.gene && !t.variant && !t.protein) return;
    var dup = results.some(function(r) { return (!r.testType || r.testType === 'targeted') && r.gene === t.gene && r.variant === t.variant && r.protein === t.protein; });
    if (!dup) results.push(t);
  });
  return results;
};

export { parseGeneticText, findDate, findLab };

