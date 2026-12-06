import { sexOf } from 'pedigree/model/twinSex';

/**
 * Integrated ISCN parser, chromosomal sex discordance checker (including AMAB/AFAB),
 * and browser-side cytogenetics / microarray lookup using:
 *  1. UCSC Genome Browser REST API (ClinGen Haploinsufficiency & Triplosensitivity curated
 *     recurrent CNV regions + dosage-sensitive genes, and cytoBand coordinate mapping)
 *  2. Ensembl REST API (protein-coding gene count & gene symbols within GRCh38 CNV intervals)
 *  3. Built-in clinical recognition for chromosomal aneuploidies, balanced rearrangements,
 *     common benign heteromorphisms, and imprinting-chromosome ROH/UPD.
 */

var _iscnCache = {};

var str = function(v) {
  return (v === undefined || v === null) ? '' : String(v).trim();
};

var formatBpSize = function(bp) {
  if (typeof bp !== 'number' || !isFinite(bp) || bp <= 0) return '';
  if (bp >= 1000000) {
    var mb = bp / 1000000;
    return (mb >= 10 ? mb.toFixed(1) : mb.toFixed(2)).replace(/\.0+$/, '') + ' Mb';
  }
  if (bp >= 1000) {
    return Math.round(bp / 1000) + ' kb';
  }
  return bp + ' bp';
};

/**
 * Extracts chromosomal sex complement from an ISCN karyotype or whole-sex-chromosome microarray string.
 * Returns { sexToken, hasY, isMixedSexLines, chromosomalSex ('M'|'F'|'') } or null when sex chromosomes
 * are not stated (e.g. an autosomal-only partial microarray string like "arr[GRCh38] 22q11.21(...)x1").
 */
var parseIscnSexChromosomes = function(rawIscn) {
  var s = str(rawIscn);
  if (!s) return null;

  // 1) Microarray ISCN: only evaluate when whole sex chromosome copy states are explicitly written,
  //    e.g. "arr(X,Y)x1", "arr[GRCh38] (1-22)x2,(X,Y)x1", "arr(X)x2", "arr(1-22,X)x2", "arr(X)x2,(Y)x1"
  if (/^arr\b/i.test(s)) {
    if (/\(\s*X\s*,\s*Y\s*\)\s*[x×]\s*1/i.test(s)) {
      return { sexToken: 'XY', hasY: true, isMixedSexLines: false, chromosomalSex: 'M' };
    }
    var xCopyM = /\(\s*(?:1-22\s*,\s*)?X\s*\)\s*[x×]\s*(\d+)/i.exec(s);
    var yCopyM = /\(\s*Y\s*\)\s*[x×]\s*(\d+)/i.exec(s);
    if (xCopyM || yCopyM) {
      var xCount = xCopyM ? parseInt(xCopyM[1], 10) : 0;
      var yCount = yCopyM ? parseInt(yCopyM[1], 10) : 0;
      if (xCount === 0 && yCount === 0) return null;
      var token = 'X'.repeat(Math.min(xCount, 5)) + 'Y'.repeat(Math.min(yCount, 5));
      return {
        sexToken: token || (yCount > 0 ? 'Y' : 'X'),
        hasY: yCount > 0,
        isMixedSexLines: false,
        chromosomalSex: yCount > 0 ? 'M' : 'F'
      };
    }
    return null;
  }

  // 2) Karyotype / mosaic / chimera ISCN: e.g. "46,XX", "47,XY,+21", "45,X", "mos 45,X[15]/46,XY[15]",
  //    "46,X,i(X)(q10)", "46,X,idic(Y)(q11.22)"
  var cleaned = s.replace(/^\s*(?:mos|chi)\s+/i, '');
  var clones = cleaned.split('/');
  var tokens = [];
  var anyY = false;
  var anyXX = false;
  var anyNoY = false;

  for (var i = 0; i < clones.length; i++) {
    var cl = clones[i].replace(/\[[^\]]*\]/g, '').trim();
    var m = /^([2-9]\d)\s*,\s*([XY]{1,6})(?=$|[\s,;.(+\-])/i.exec(cl);
    if (!m) continue;
    var sexField = m[2].toUpperCase();
    var rest = cl.slice(m[0].length);
    // Structural Y chromosome written after single 'X', e.g. "46,X,idic(Y)(q11)" or "46,X,del(Y)(q12)"
    var structY = /\b(?:del|dup|inv|i|idic|dic|der|r|add|ins|t)\s*\(\s*[XY;0-9]*Y[;0-9]*\s*\)/i.test(rest);
    var cloneHasY = sexField.indexOf('Y') !== -1 || structY;
    var label = structY && sexField === 'X' ? 'X,struct(Y)' : sexField;
    if (tokens.indexOf(label) === -1) tokens.push(label);
    if (cloneHasY) {
      anyY = true;
    } else {
      anyNoY = true;
      if (sexField.indexOf('XX') === 0) anyXX = true;
    }
  }

  if (!tokens.length) return null;

  var isMixed = anyY && anyXX; // e.g. chi 46,XX/46,XY
  return {
    sexToken: tokens.join('/'),
    hasY: anyY,
    hasNoYClone: anyNoY,
    isMixedSexLines: isMixed,
    chromosomalSex: isMixed ? 'MIXED' : (anyY ? 'M' : 'F')
  };
};

/**
 * Checks whether an ISCN chromosomal result conflicts with a person's biological sex
 * (taking AMAB / AFAB / UAAB into account via sexOf).
 *
 * @param {String} iscn
 * @param {String} gender     'M' | 'F' | 'U'
 * @param {String} sexAtBirth '' | 'AMAB' | 'AFAB' | 'UAAB'
 * @return {Object|null} null when concordant or unknown; mismatch descriptor otherwise
 */
var checkChromosomalSexDiscordance = function(iscn, gender, sexAtBirth) {
  var sab = str(sexAtBirth).toUpperCase();
  var bioSex = sexOf(gender, sab);
  if (bioSex !== 'M' && bioSex !== 'F') return null;

  var parsed = parseIscnSexChromosomes(iscn);
  if (!parsed) return null;

  if (parsed.isMixedSexLines) {
    return {
      discordant: true,
      kind: 'chimera',
      sexToken: parsed.sexToken,
      chromosomalSex: 'MIXED',
      bioSex: bioSex,
      sexAtBirth: sab
    };
  }

  // Note: mos 45,X/46,XY in a female (F / AFAB) has Y-chromosome material (parsed.chromosomalSex === 'M'),
  // which properly triggers a discordance / DSD alert; in a male (M / AMAB) it matches 'M'.
  if (parsed.chromosomalSex !== bioSex) {
    return {
      discordant: true,
      kind: 'mismatch',
      sexToken: parsed.sexToken,
      chromosomalSex: parsed.chromosomalSex,
      bioSex: bioSex,
      sexAtBirth: sab
    };
  }

  return null;
};

/**
 * Formats a localized human-readable warning message for a chromosomal sex discordance.
 */
var formatSexDiscordanceWarning = function(mismatch, translateFn) {
  if (!mismatch) return '';
  var t = typeof translateFn === 'function' ? translateFn : function(x) { return x; };
  var personDesc;
  if (mismatch.sexAtBirth === 'AMAB') {
    personDesc = t('AMAB (assigned male at birth)');
  } else if (mismatch.sexAtBirth === 'AFAB') {
    personDesc = t('AFAB (assigned female at birth)');
  } else {
    personDesc = mismatch.bioSex === 'M' ? t('male') : t('female');
  }

  if (mismatch.kind === 'chimera') {
    return t('Chromosomal sex alert:') + ' ' + mismatch.sexToken + ' (' +
      t('mixed XX/XY cell lines in') + ' ' + personDesc + '). ' +
      t('Verify chimerism/mosaicism or sex assigned at birth.');
  }

  var chrDesc = mismatch.chromosomalSex === 'M'
    ? (mismatch.sexToken + ' — ' + t('with Y chromosome'))
    : (mismatch.sexToken + ' — ' + t('no Y chromosome'));

  var hint = mismatch.bioSex === 'F'
    ? t('Check for entry error, AMAB status, or 46,XY DSD.')
    : t('Check for entry error, AFAB status, or 46,XX DSD.');

  return t('Chromosomal sex mismatch:') + ' ' + chrDesc + ' ' +
    t('in individual recorded as') + ' ' + personDesc + '. ' + hint;
};

// Imprinted human chromosomes where segmental ROH / UPD has established clinical syndromes
var IMPRINTED_CHROMOSOMES = {
  '6':  'Transient neonatal diabetes mellitus (6q24)',
  '7':  'Silver-Russell syndrome (upd(7)mat)',
  '11': 'Beckwith-Wiedemann / Silver-Russell syndrome (11p15.5)',
  '14': 'Temple / Kagami-Ogata syndrome (14q32)',
  '15': 'Prader-Willi / Angelman syndrome (15q11-q13)',
  '20': 'Mulchandani-Bhoj-Conlin / upd(20)pat (20q13)'
};

var ANEUPLOIDY_SYNDROMES = {
  '+21': { title: 'Trisomy 21 (Down syndrome)', omim: '190685', classification: 'P', note: 'Classic autosomal trisomy; check free trisomy vs Robertsonian translocation for recurrence risk.' },
  '+18': { title: 'Trisomy 18 (Edwards syndrome)', omim: '', orphanet: '3380', classification: 'P', note: 'Autosomal trisomy of chromosome 18.' },
  '+13': { title: 'Trisomy 13 (Patau syndrome)', omim: '', orphanet: '3378', classification: 'P', note: 'Autosomal trisomy of chromosome 13; evaluate for rob(13;14) or rob(13;13) when indicated.' },
  '+8':  { title: 'Trisomy 8 (Warkany syndrome 2)', omim: '', orphanet: '96061', classification: 'P', note: 'Often mosaic (constitutional trisomy 8 mosaicism).' },
  '+9':  { title: 'Trisomy 9', omim: '', orphanet: '96062', classification: 'P', note: 'Constitutional or mosaic trisomy 9.' },
  '+16': { title: 'Trisomy 16', omim: '', orphanet: '96056', classification: 'P', note: 'Common in pregnancy loss; constitutional mosaicism possible.' },
  '+22': { title: 'Trisomy 22', omim: '', orphanet: '96064', classification: 'P', note: 'Constitutional or mosaic trisomy 22.' }
};

/**
 * Parses an ISCN microarray, structural karyotype, or aneuploidy string into structured components.
 */
var parseIscn = function(rawIscn) {
  var s = str(rawIscn);
  if (!s) return null;

  var asm = /grch37|hg19|ncbi36|hg18/i.test(s) ? (/ncbi36|hg18/i.test(s) ? 'hg18' : 'hg19') : 'hg38';
  var asmLabel = asm === 'hg19' ? 'GRCh37' : (asm === 'hg18' ? 'NCBI36' : 'GRCh38');

  // 1) Microarray or chr:start-end with explicit base-pair coordinates:
  //    "arr[GRCh38] 22q11.21(18912231_21465672)x1", "arr[hg19] 15q11.2q13.1(23,600,000_28,500,000)x2 hmz"
  var mArrCoord = /\b([0-9]{1,2}|[XY])([pq][0-9.]+(?:-[0-9XY]*[pq][0-9.]+|[pq][0-9.]+)?)\s*\(\s*([\d,]+)\s*[-_]\s*([\d,]+)\s*\)\s*(?:[x×]\s*(\d+))?/i.exec(s);
  if (mArrCoord) {
    var chr1 = mArrCoord[1].toUpperCase();
    var band1 = chr1 + mArrCoord[2];
    var start1 = parseInt(mArrCoord[3].replace(/,/g, ''), 10);
    var end1 = parseInt(mArrCoord[4].replace(/,/g, ''), 10);
    if (start1 > end1) { var tmp = start1; start1 = end1; end1 = tmp; }
    var cn1 = mArrCoord[5] !== undefined ? parseInt(mArrCoord[5], 10) : null;
    var isRoh = /\b(?:hmz|roh|aoh|loh|upd)\b/i.test(s) || cn1 === 2;
    var cnvType1 = isRoh && cn1 === 2 ? 'roh'
      : (cn1 !== null ? (cn1 < 2 ? 'loss' : (cn1 > 2 ? 'gain' : ''))
        : (/\bdup|\btri|\bgain/i.test(s) ? 'gain' : (/\bdel|\bloss/i.test(s) ? 'loss' : '')));
    return {
      kind: 'cnv',
      raw: s,
      assembly: asm === 'hg18' ? 'hg19' : asm,
      assemblyLabel: asmLabel,
      chr: chr1,
      band: band1,
      startBand: '',
      endBand: '',
      start: start1,
      end: end1,
      copyNumber: cn1,
      cnvType: cnvType1,
      sizeBp: end1 - start1 + 1
    };
  }

  // Plain genomic coordinates: "chr22:18912231-21465672"
  var mChrCoord = /(?:^|\b)(?:chr)?([0-9]{1,2}|[XY])\s*:\s*([\d,]+)\s*[-_]\s*([\d,]+)/i.exec(s);
  if (mChrCoord) {
    var chrC = mChrCoord[1].toUpperCase();
    var startC = parseInt(mChrCoord[2].replace(/,/g, ''), 10);
    var endC = parseInt(mChrCoord[3].replace(/,/g, ''), 10);
    if (startC > endC) { var t2 = startC; startC = endC; endC = t2; }
    var cnvTypeC = /\bdup|\btri|x[34]/i.test(s) ? 'gain' : (/\bdel|x[01]\b/i.test(s) ? 'loss' : '');
    return {
      kind: 'cnv',
      raw: s,
      assembly: asm === 'hg18' ? 'hg19' : asm,
      assemblyLabel: asmLabel,
      chr: chrC,
      band: '',
      startBand: '',
      endBand: '',
      start: startC,
      end: endC,
      copyNumber: null,
      cnvType: cnvTypeC,
      sizeBp: endC - startC + 1
    };
  }

  // 2) Structural karyotype deletion / duplication / triplication:
  //    "46,XX,del(5)(p15.2)", "46,XY,del(22)(q11.21q11.23)", "46,XX,dup(17)(p12)"
  var mKarCnv = /\b(del|dup|trp|tri)\s*\(\s*([0-9]{1,2}|[XY])\s*\)\s*\(\s*([pq]\d+(?:\.\d+)?)\s*([pq]\d+(?:\.\d+)?)?\s*\)/i.exec(s);
  if (mKarCnv) {
    var op = mKarCnv[1].toLowerCase();
    var chrK = mKarCnv[2].toUpperCase();
    var sb = mKarCnv[3];
    var eb = mKarCnv[4] || sb;
    return {
      kind: 'cnv',
      raw: s,
      assembly: 'hg38',
      assemblyLabel: 'GRCh38',
      chr: chrK,
      band: chrK + sb + (eb !== sb ? eb : ''),
      startBand: sb,
      endBand: eb,
      start: 0,
      end: 0,
      copyNumber: op === 'del' ? 1 : (op === 'dup' ? 3 : 4),
      cnvType: op === 'del' ? 'loss' : 'gain',
      sizeBp: 0
    };
  }

  // 3) Cytoband-only microarray / prose CNV: "arr 22q11.21x1", "arr 15q11.2q13.1x3", "del 22q11.21"
  var mBandOnly = /\b([0-9]{1,2}|[XY])([pq]\d+(?:\.\d+)?)(?:[-]?([pq]\d+(?:\.\d+)?))?\s*(?:[x×]\s*(\d+))?/i.exec(s);
  if (mBandOnly && (/^arr\b/i.test(s) || /\b(?:del|dup|tri|x[0134])\b/i.test(s)) && !/\b(?:t|rob|inv)\s*\(/i.test(s)) {
    var chrB = mBandOnly[1].toUpperCase();
    var sbB = mBandOnly[2];
    var ebB = mBandOnly[3] || sbB;
    var cnB = mBandOnly[4] !== undefined ? parseInt(mBandOnly[4], 10) : null;
    var typeB = cnB !== null ? (cnB < 2 ? 'loss' : (cnB > 2 ? 'gain' : 'roh'))
      : (/\bdup|\btri/i.test(s) ? 'gain' : 'loss');
    return {
      kind: 'cnv',
      raw: s,
      assembly: 'hg38',
      assemblyLabel: 'GRCh38',
      chr: chrB,
      band: chrB + sbB + (ebB !== sbB ? ebB : ''),
      startBand: sbB,
      endBand: ebB,
      start: 0,
      end: 0,
      copyNumber: cnB,
      cnvType: typeB,
      sizeBp: 0
    };
  }

  // 4) Standard normal karyotypes & normal whole-genome arrays
  var compact = s.replace(/\s+/g, '');
  if (/^46,(?:XX|XY)$/i.test(compact) ||
      /^arr(?:\[[^\]]+\])?\((?:1-22,X|X)\)x2$/i.test(compact) ||
      /^arr(?:\[[^\]]+\])?\(1-22\)x2,\(X,Y\)x1$/i.test(compact) ||
      /^arr(?:\[[^\]]+\])?\(X,Y\)x1$/i.test(compact)) {
    return { kind: 'normal', raw: s };
  }

  // 5) Common benign pericentric inversions (heteromorphisms): inv(9)(p11q13), inv(9)(p12q13), inv(2)(p11.2q13)
  if (/\binv\(9\)\(p1[123](?:\.\d+)?q1[23](?:\.\d+)?\)/i.test(compact) ||
      /\binv\(2\)\(p11\.2q13\)/i.test(compact)) {
    return {
      kind: 'polymorphism',
      raw: s,
      title: 'Common pericentric inversion (benign heteromorphism)',
      suggestedClassification: 'B',
      note: 'Recognized normal population chromosomal variant (ISCN heteromorphism) generally without clinical phenotypic effect.'
    };
  }

  // 6) Balanced Robertsonian or reciprocal translocations / inversions:
  //    "45,XX,rob(13;14)(q10;q10)", "46,XX,t(11;22)(q23;q11.2)"
  var mRob = /\b(?:rob|der)\s*\(\s*(\d{1,2})\s*;\s*(\d{1,2})\s*\)\s*\(\s*q10\s*;\s*q10\s*\)/i.exec(s);
  if (mRob && !/[+-]\d/.test(s)) {
    var cA = mRob[1], cB = mRob[2];
    var updNote = (cA === '14' || cB === '14' || cA === '15' || cB === '15')
      ? ' Evaluate reproductive risk for unbalanced trisomy and uniparental disomy (chr 14/15).'
      : ' Carrier is typically phenotypically normal; counsel regarding reproductive risk of unbalanced gametes.';
    return {
      kind: 'rearrangement',
      raw: s,
      title: 'Robertsonian translocation rob(' + cA + ';' + cB + ')',
      suggestedClassification: 'BAL',
      bands: [cA + 'q10', cB + 'q10'],
      note: 'Balanced Robertsonian rearrangement.' + updNote
    };
  }

  var mTrans = /\b(t|inv|ins)\s*\(\s*([0-9XY;]+)\s*\)(?:\s*\(\s*([pq0-9.;]+)\s*\))?/i.exec(s);
  if (mTrans && /^46\s*,/i.test(s) && !/(?:^|,)\s*(?:[+-]|del|dup|der|add|dic|r|mar)\b/i.test(s)) {
    var chrs = mTrans[2].split(';');
    var bpts = mTrans[3] ? mTrans[3].split(';') : [];
    var bandList = [];
    for (var bi = 0; bi < chrs.length; bi++) {
      if (chrs[bi] && bpts[bi]) bandList.push(chrs[bi] + bpts[bi]);
    }
    var is1122 = /t\(11;22\)/i.test(compact);
    return {
      kind: 'rearrangement',
      raw: s,
      title: mTrans[1].toLowerCase() === 'inv'
        ? ('Balanced inversion ' + mTrans[0])
        : ('Balanced translocation ' + mTrans[0]),
      suggestedClassification: 'BAL',
      bands: bandList,
      note: is1122
        ? 'Recurrent constitutional t(11;22) translocation; carriers have risk of 3:1 malsegregation leading to Emanuel syndrome (+der(22)).'
        : 'Balanced chromosomal rearrangement; carrier is typically unaffected unless a breakpoint disrupts a dosage-sensitive gene, with risk of unbalanced offspring.'
    };
  }

  // 7) Whole-chromosome autosomal & sex chromosome aneuploidies / triploidy
  if (/^69\s*,\s*[XY]{3}/i.test(s)) {
    return {
      kind: 'aneuploidy',
      raw: s,
      title: 'Triploidy (' + compact + ')',
      suggestedClassification: 'P',
      orphanet: '3376',
      note: 'Complete extra haploid chromosome set (69 chromosomes).'
    };
  }

  var trisM = /(?:^|,)\s*(\+\s*(?:21|18|13|8|9|16|22))(?=$|[\s,\[\/])/.exec(s);
  if (trisM) {
    var key = trisM[1].replace(/\s+/g, '');
    var syn = ANEUPLOIDY_SYNDROMES[key];
    if (syn) {
      return {
        kind: 'aneuploidy',
        raw: s,
        title: syn.title,
        suggestedClassification: syn.classification,
        omim: syn.omim,
        orphanet: syn.orphanet || '',
        note: syn.note
      };
    }
  }

  if (/^45\s*,\s*X(?=$|[\s,\[\/])/i.test(cleanedForAneuploidy(s)) || /\bi\(X\)\(q10\)/i.test(compact)) {
    return {
      kind: 'aneuploidy',
      raw: s,
      title: 'Monosomy X / Turner syndrome',
      suggestedClassification: 'P',
      orphanet: '881',
      note: 'Complete or partial monosomy X; check for mosaicism (including Y-chromosome material, gonadoblastoma risk).'
    };
  }
  if (/^4[789]\s*,\s*XX+Y+/i.test(cleanedForAneuploidy(s))) {
    return {
      kind: 'aneuploidy',
      raw: s,
      title: 'Klinefelter syndrome (47,XXY / variant)',
      suggestedClassification: 'P',
      orphanet: '484',
      note: 'Supernumerary X chromosome in a Y-bearing karyotype.'
    };
  }
  if (/^47\s*,\s*XXX(?=$|[\s,\[\/])/i.test(cleanedForAneuploidy(s))) {
    return {
      kind: 'aneuploidy',
      raw: s,
      title: 'Trisomy X (47,XXX)',
      suggestedClassification: 'P',
      orphanet: '3375',
      note: 'Supernumerary X chromosome; variable and often mild phenotype.'
    };
  }
  if (/^47\s*,\s*XYY(?=$|[\s,\[\/])/i.test(cleanedForAneuploidy(s))) {
    return {
      kind: 'aneuploidy',
      raw: s,
      title: '47,XYY syndrome',
      suggestedClassification: 'P',
      orphanet: '8',
      note: 'Supernumerary Y chromosome.'
    };
  }

  return { kind: 'iscn', raw: s };
};

function cleanedForAneuploidy(s) {
  return str(s).replace(/^\s*(?:mos|chi)\s+/i, '');
}

var _fetchJson = function(fetchImpl, url, timeoutMs) {
  var controller = (typeof AbortController === 'function') ? new AbortController() : null;
  var timer = null;
  var opts = controller ? { signal: controller.signal } : {};
  if (controller && timeoutMs) {
    timer = setTimeout(function() {
      try { controller.abort(); } catch (e) {}
    }, timeoutMs);
  }
  return fetchImpl(url, opts).then(function(res) {
    if (timer) clearTimeout(timer);
    if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : 'error'));
    return res.json();
  }, function(err) {
    if (timer) clearTimeout(timer);
    throw err;
  });
};

var _resolveCytobandCoords = function(fetchImpl, genome, chr, startBand, endBand) {
  var url = 'https://api.genome.ucsc.edu/getData/track?genome=' + encodeURIComponent(genome) +
    ';track=cytoBand;chrom=chr' + encodeURIComponent(chr);
  return _fetchJson(fetchImpl, url, 6000).then(function(data) {
    var list = (data && Array.isArray(data.cytoBand)) ? data.cytoBand : [];
    if (!list.length) return null;
    var matchBand = function(target) {
      var tLow = str(target).toLowerCase();
      return list.filter(function(b) {
        var n = str(b && b.name).toLowerCase();
        return n === tLow || n.indexOf(tLow + '.') === 0 || (tLow.indexOf('.') === -1 && n.indexOf(tLow) === 0);
      });
    };
    var hitsStart = matchBand(startBand);
    var hitsEnd = endBand && endBand !== startBand ? matchBand(endBand) : hitsStart;
    var combined = hitsStart.concat(hitsEnd);
    if (!combined.length) return null;
    var minStart = Infinity;
    var maxEnd = 0;
    combined.forEach(function(b) {
      if (typeof b.chromStart === 'number' && b.chromStart < minStart) minStart = b.chromStart;
      if (typeof b.chromEnd === 'number' && b.chromEnd > maxEnd) maxEnd = b.chromEnd;
    });
    if (!isFinite(minStart) || maxEnd <= minStart) return null;
    return { start: minStart + 1, end: maxEnd, bands: list };
  }, function() {
    return null;
  });
};

var _resolveBandsForSpan = function(bands, chr, start, end) {
  if (!Array.isArray(bands) || !bands.length) return '';
  var overlapping = bands.filter(function(b) {
    return b && typeof b.chromStart === 'number' && typeof b.chromEnd === 'number' &&
      b.chromEnd >= start && b.chromStart < end;
  });
  if (!overlapping.length) return '';
  overlapping.sort(function(a, b) { return a.chromStart - b.chromStart; });
  var first = str(overlapping[0].name);
  var last = str(overlapping[overlapping.length - 1].name);
  return chr + first + (last && last !== first ? last : '');
};

var _buildCnvLinks = function(chr, start, end, band, asm, cnvType) {
  var qTerm = band || (chr ? ('chr' + chr + ':' + start + '-' + end) : '');
  var decipherUrl = (chr && start && end)
    ? ('https://www.deciphergenomics.org/browser#q/' + (asm === 'hg19' ? 'grch37' : 'grch38') + ':' +
        encodeURIComponent(chr + ':' + start + '-' + end))
    : ('https://www.deciphergenomics.org/search?q=' + encodeURIComponent(qTerm));
  var clingenUrl = 'https://search.clinicalgenome.org/kb/gene-dosage?page=1&size=25&search=' +
    encodeURIComponent(band || ('chr' + chr));
  var ucscPos = (chr && start && end) ? ('chr' + chr + ':' + start + '-' + end) : qTerm;
  var ucscUrl = 'https://genome.ucsc.edu/cgi-bin/hgTracks?db=' + asm + '&position=' + encodeURIComponent(ucscPos);
  var svType = cnvType === 'gain' ? 'DUP' : 'DEL';
  var franklinUrl = (chr && start && end && (cnvType === 'loss' || cnvType === 'gain'))
    ? ('https://franklin.genoox.com/clinical-db/variant/sv/' + encodeURIComponent('chr' + chr + '-' + start + '-' + end + '-' + svType + '-' + asm))
    : 'https://franklin.genoox.com/clinical-db/home';

  return [
    { label: 'ClinGen', url: clingenUrl },
    { label: 'DECIPHER', url: decipherUrl },
    { label: 'UCSC', url: ucscUrl },
    { label: 'Franklin', url: franklinUrl }
  ];
};

/**
 * Performs an integrated lookup for an ISCN karyotype or microarray formula.
 * Never rejects; resolves to a rich structured summary with ClinGen recurrent regions,
 * dosage-sensitive genes, protein-coding gene count, size, and external database links.
 *
 * @param {Object} query { variant, protein, method, classification }
 * @param {Function} [fetchImpl]
 */
var lookupIscn = function(query, fetchImpl) {
  var q = query || {};
  var raw = str(q.variant);
  var parsed = parseIscn(raw);
  if (!parsed) {
    return Promise.resolve({ found: false, record: null, links: [], error: '' });
  }

  // Non-CNV karyotypes (normal, benign polymorphisms, balanced translocations, whole-chr aneuploidies)
  if (parsed.kind === 'normal') {
    return Promise.resolve({
      found: true,
      record: {
        kind: 'normal',
        title: raw,
        suggestedClassification: 'NEG',
        classificationLabel: 'Normal constitutional chromosomal result',
        recurrentRegions: [],
        dosageGenes: [],
        codingGeneCount: null,
        codingGenesSample: [],
        sizeLabel: '',
        coordLabel: '',
        cytoBand: '',
        clinicalNote: ''
      },
      links: [
        { label: 'ISCN / ClinGen', url: 'https://search.clinicalgenome.org/kb/gene-dosage' }
      ],
      error: ''
    });
  }

  if (parsed.kind === 'polymorphism' || parsed.kind === 'rearrangement' || parsed.kind === 'aneuploidy') {
    var links = [];
    if (parsed.omim) {
      links.push({ label: 'OMIM', url: 'https://www.omim.org/entry/' + encodeURIComponent(parsed.omim) });
    }
    if (parsed.orphanet) {
      links.push({ label: 'Orphanet', url: 'https://www.orpha.net/en/disease/detail/' + encodeURIComponent(parsed.orphanet) });
    }
    if (parsed.bands && parsed.bands.length) {
      links.push({ label: 'DECIPHER', url: 'https://www.deciphergenomics.org/search?q=' + encodeURIComponent(parsed.bands[0]) });
      links.push({ label: 'UCSC', url: 'https://genome.ucsc.edu/cgi-bin/hgTracks?db=hg38&position=' + encodeURIComponent(parsed.bands[0]) });
    }
    links.push({ label: 'GeneReviews', url: 'https://www.ncbi.nlm.nih.gov/books/?term=' + encodeURIComponent(parsed.title + ' GeneReviews') });
    links.push({ label: 'ClinGen', url: 'https://search.clinicalgenome.org/kb/gene-dosage' });

    return Promise.resolve({
      found: true,
      record: {
        kind: parsed.kind,
        title: parsed.title,
        suggestedClassification: parsed.suggestedClassification || '',
        classificationLabel: parsed.suggestedClassification === 'BAL'
          ? 'Balanced chromosomal rearrangement (carrier)'
          : (parsed.suggestedClassification === 'B' ? 'Benign chromosomal heteromorphism' : 'Chromosomal aneuploidy (Pathogenic)'),
        recurrentRegions: [],
        dosageGenes: [],
        codingGeneCount: null,
        codingGenesSample: [],
        sizeLabel: '',
        coordLabel: '',
        cytoBand: (parsed.bands || []).join(' ; '),
        clinicalNote: parsed.note || ''
      },
      links: links.slice(0, 4),
      error: ''
    });
  }

  if (parsed.kind !== 'cnv') {
    return Promise.resolve({
      found: false,
      record: null,
      links: [
        { label: 'DECIPHER', url: 'https://www.deciphergenomics.org/search?q=' + encodeURIComponent(raw) },
        { label: 'ClinGen', url: 'https://search.clinicalgenome.org/kb/gene-dosage?page=1&size=25&search=' + encodeURIComponent(raw) }
      ],
      error: ''
    });
  }

  var cacheKey = [parsed.assembly, parsed.chr, parsed.start, parsed.end, parsed.startBand, parsed.endBand, parsed.cnvType].join('|');
  if (!fetchImpl && _iscnCache[cacheKey]) {
    return Promise.resolve(_iscnCache[cacheKey]);
  }

  var fn = fetchImpl || (typeof fetch === 'function' ? fetch.bind(window) : null);
  if (!fn) {
    return Promise.resolve({
      found: false,
      record: null,
      links: _buildCnvLinks(parsed.chr, parsed.start, parsed.end, parsed.band, parsed.assembly, parsed.cnvType),
      error: 'offline'
    });
  }

  var coordPromise = (parsed.start && parsed.end)
    ? _fetchJson(fn, 'https://api.genome.ucsc.edu/getData/track?genome=' + encodeURIComponent(parsed.assembly) +
        ';track=cytoBand;chrom=chr' + encodeURIComponent(parsed.chr), 5000)
        .then(function(d) { return { start: parsed.start, end: parsed.end, bands: (d && d.cytoBand) || [] }; }, function() { return { start: parsed.start, end: parsed.end, bands: [] }; })
    : _resolveCytobandCoords(fn, parsed.assembly, parsed.chr, parsed.startBand, parsed.endBand);

  return coordPromise.then(function(resolved) {
    if (!resolved || !resolved.start || !resolved.end) {
      return {
        found: false,
        record: null,
        links: _buildCnvLinks(parsed.chr, 0, 0, parsed.band, parsed.assembly, parsed.cnvType),
        error: ''
      };
    }

    var start = resolved.start;
    var end = resolved.end;
    var sizeBp = end - start + 1;
    var sizeLabel = formatBpSize(sizeBp);
    var bandLabel = parsed.band || _resolveBandsForSpan(resolved.bands, parsed.chr, start, end);
    var links = _buildCnvLinks(parsed.chr, start, end, bandLabel, parsed.assembly, parsed.cnvType);

    // ROH / UPD check (copy-neutral)
    if (parsed.cnvType === 'roh') {
      var impSyndrome = IMPRINTED_CHROMOSOMES[parsed.chr] || '';
      var rohRes = {
        found: true,
        record: {
          kind: 'cnv',
          title: (bandLabel || ('chr' + parsed.chr)) + ' ROH / AOH' + (sizeLabel ? ' (' + sizeLabel + ')' : ''),
          suggestedClassification: impSyndrome ? 'VUS' : '',
          classificationLabel: impSyndrome
            ? 'Region of homozygosity on imprinted chromosome ' + parsed.chr
            : 'Copy-neutral region of homozygosity (ROH / AOH)',
          recurrentRegions: [],
          dosageGenes: [],
          codingGeneCount: null,
          codingGenesSample: [],
          sizeLabel: sizeLabel,
          coordLabel: 'chr' + parsed.chr + ':' + start.toLocaleString('en-US') + '–' + end.toLocaleString('en-US') + ' (' + parsed.assemblyLabel + ')',
          cytoBand: bandLabel,
          clinicalNote: impSyndrome
            ? ('Chromosome ' + parsed.chr + ' carries imprinted loci: ' + impSyndrome + '. Consider UPD testing and recessive unmasking.')
            : 'Evaluate for autosomal recessive unmasking or parental consanguinity if multiple chromosomes show ROH.'
        },
        links: links,
        error: ''
      };
      if (!fetchImpl) _iscnCache[cacheKey] = rohRes;
      return rohRes;
    }

    // Query ClinGen dosage track(s) on UCSC + Ensembl protein-coding gene overlap in parallel
    var needHaplo = parsed.cnvType !== 'gain';
    var needTriplo = parsed.cnvType === 'gain' || !parsed.cnvType;
    var ucscBase = 'https://api.genome.ucsc.edu/getData/track?genome=' + encodeURIComponent(parsed.assembly) +
      ';chrom=chr' + encodeURIComponent(parsed.chr) + ';start=' + (start - 1) + ';end=' + end;

    var haploP = needHaplo
      ? _fetchJson(fn, ucscBase + ';track=clinGenHaplo', 6000).catch(function() { return null; })
      : Promise.resolve(null);
    var triploP = needTriplo
      ? _fetchJson(fn, ucscBase + ';track=clinGenTriplo', 6000).catch(function() { return null; })
      : Promise.resolve(null);
    var ensP = (parsed.assembly === 'hg38' && sizeBp <= 35000000)
      ? _fetchJson(fn, 'https://rest.ensembl.org/overlap/region/human/' + encodeURIComponent(parsed.chr) + ':' + start + '-' + end +
          '?feature=gene;content-type=application/json', 6000).catch(function() { return null; })
      : Promise.resolve(null);

    return Promise.all([haploP, triploP, ensP]).then(function(parts) {
      var haploItems = (parts[0] && Array.isArray(parts[0].clinGenHaplo)) ? parts[0].clinGenHaplo : [];
      var triploItems = (parts[1] && Array.isArray(parts[1].clinGenTriplo)) ? parts[1].clinGenTriplo : [];
      var ensGenes = Array.isArray(parts[2]) ? parts[2] : null;

      var recurrentRegions = [];
      var dosageGenes = [];
      var seenRec = {};
      var seenGene = {};

      var collectClinGen = function(items, mode) {
        items.forEach(function(it) {
          if (!it) return;
          var scoreStr = str(mode === 'triplo' ? it.triploScore : it.haploScore);
          var desc = str(mode === 'triplo' ? it.triploDescription : it.haploDescription);
          var sym = str(it.geneSymbol || it.name);
          var isIsca = /^ISCA-/i.test(sym) || /^ISCA-/i.test(str(it.name));
          var iStart = typeof it.chromStart === 'number' ? it.chromStart : start;
          var iEnd = typeof it.chromEnd === 'number' ? it.chromEnd : end;
          var iSpan = Math.max(1, iEnd - iStart);
          var ovBp = Math.max(0, Math.min(end, iEnd) - Math.max(start, iStart));
          var ovPct = Math.min(100, Math.round((ovBp / iSpan) * 100));

          if (isIsca) {
            if (scoreStr === '40' || scoreStr === '0' || !scoreStr) return;
            var key = sym + '|' + mode;
            if (seenRec[key]) return;
            seenRec[key] = true;
            recurrentRegions.push({
              id: sym,
              name: str(it.geneId) || sym,
              mode: mode === 'triplo' ? 'TS' : 'HI',
              score: scoreStr,
              scoreDesc: desc,
              overlapPct: ovPct,
              url: str(it.url) || ('https://search.clinicalgenome.org/kb/gene-dosage/region/' + encodeURIComponent(sym))
            });
          } else if (sym && (scoreStr === '3' || scoreStr === '2' || scoreStr === '1' || scoreStr === '30')) {
            var gKey = sym + '|' + mode;
            if (seenGene[gKey]) return;
            seenGene[gKey] = true;
            dosageGenes.push({
              symbol: sym,
              mode: mode === 'triplo' ? 'TS' : 'HI',
              score: scoreStr,
              scoreDesc: desc,
              url: str(it.url) || ('https://search.clinicalgenome.org/kb/gene-dosage/' + encodeURIComponent(sym))
            });
          }
        });
      };

      if (needHaplo) collectClinGen(haploItems, 'haplo');
      if (needTriplo) collectClinGen(triploItems, 'triplo');

      var scoreRank = function(s) {
        if (s === '3') return 4;
        if (s === '2') return 3;
        if (s === '1') return 2;
        if (s === '30') return 1;
        return 0;
      };
      recurrentRegions.sort(function(a, b) {
        return (scoreRank(b.score) - scoreRank(a.score)) || (b.overlapPct - a.overlapPct);
      });
      dosageGenes.sort(function(a, b) {
        return scoreRank(b.score) - scoreRank(a.score);
      });

      var codingNames = [];
      if (ensGenes) {
        var seenCoding = {};
        ensGenes.forEach(function(g) {
          var name = str(g && g.external_name);
          if (g && g.biotype === 'protein_coding' && name && !seenCoding[name]) {
            seenCoding[name] = true;
            codingNames.push(name);
          }
        });
      }

      // ACMG/ClinGen Riggs et al. 2020-aligned guidance: Score 3 recurrent region (>=50% overlap) or
      // Score 3 HI/TS dosage-sensitive gene supports Pathogenic classification
      var strongRegion = recurrentRegions.filter(function(r) { return r.score === '3' && r.overlapPct >= 50; })[0];
      var strongGene = dosageGenes.filter(function(g) { return g.score === '3'; })[0];
      var emergingHit = recurrentRegions.filter(function(r) { return r.score === '2' && r.overlapPct >= 50; })[0] ||
        dosageGenes.filter(function(g) { return g.score === '2'; })[0];

      var suggested = '';
      var classLabel = '';
      var tagMode = parsed.cnvType === 'gain' ? 'TS' : 'HI';
      if (strongRegion) {
        suggested = 'P';
        classLabel = 'ClinGen ' + strongRegion.mode + '=3 — Sufficient dosage pathogenicity evidence';
      } else if (strongGene) {
        suggested = 'P';
        classLabel = 'Encompasses ClinGen ' + strongGene.mode + '=3 gene (' + strongGene.symbol + ')';
      } else if (emergingHit) {
        suggested = 'LP';
        classLabel = 'ClinGen ' + tagMode + '=2 — Emerging dosage pathogenicity evidence';
      } else {
        classLabel = parsed.cnvType === 'gain'
          ? 'Copy-number gain'
          : (parsed.cnvType === 'loss' ? 'Copy-number loss' : 'Chromosomal region');
      }

      if (strongRegion && strongRegion.url) {
        links[0] = { label: 'ClinGen (' + strongRegion.id + ')', url: strongRegion.url };
      }

      var typeWord = parsed.cnvType === 'gain' ? 'duplication' : (parsed.cnvType === 'loss' ? 'deletion' : 'CNV');
      var outResult = {
        found: true,
        record: {
          kind: 'cnv',
          title: (bandLabel || ('chr' + parsed.chr)) + ' ' + typeWord + (sizeLabel ? ' (' + sizeLabel + ')' : ''),
          suggestedClassification: suggested,
          classificationLabel: classLabel,
          recurrentRegions: recurrentRegions.slice(0, 3),
          dosageGenes: dosageGenes.slice(0, 8),
          codingGeneCount: ensGenes ? codingNames.length : null,
          codingGenesSample: codingNames.slice(0, 10),
          sizeLabel: sizeLabel,
          coordLabel: 'chr' + parsed.chr + ':' + start.toLocaleString('en-US') + '–' + end.toLocaleString('en-US') + ' (' + parsed.assemblyLabel + ')',
          cytoBand: bandLabel,
          clinicalNote: ''
        },
        links: links,
        error: (!parts[0] && !parts[1] && !parts[2]) ? 'network' : ''
      };

      if (!fetchImpl && !outResult.error) {
        _iscnCache[cacheKey] = outResult;
      }
      return outResult;
    });
  });
};

var clearIscnLookupCache = function() {
  _iscnCache = {};
};

export {
  parseIscnSexChromosomes,
  checkChromosomalSexDiscordance,
  formatSexDiscordanceWarning,
  parseIscn,
  lookupIscn,
  formatBpSize,
  clearIscnLookupCache
};
