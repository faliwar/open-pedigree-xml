/**
 * Free browser-side genetic variant classification lookup using:
 *  1. NCBI ClinVar E-utilities (esearch + esummary, live VCV germline classification,
 *     review status / gold stars, associated conditions, molecular consequence, coordinates)
 *  2. MyVariant.info v1 (gnomAD exome/genome allele frequency, dbSNP rsID, CADD, REVEL,
 *     AlphaMissense, and ClinVar fallback if E-utilities is unavailable)
 *
 * Both APIs are free, public, CORS-enabled, and require no API key.
 */

var _cache = {};

var str = function(v) {
  return (v === undefined || v === null) ? '' : String(v).trim();
};

/**
 * Maps a ClinVar germline classification description to an OPX classification code.
 * @param {String} desc
 * @return {String} 'P' | 'LP' | 'VUS' | 'LB' | 'B' | ''
 */
var mapClinVarToClassification = function(desc) {
  var s = str(desc).toLowerCase();
  if (!s) return '';
  if (s.indexOf('conflicting') !== -1 || s.indexOf('uncertain') !== -1) return 'VUS';
  if (s.indexOf('likely pathogenic') !== -1 && s.indexOf('pathogenic/') === -1) return 'LP';
  if (s.indexOf('pathogenic') !== -1 && s.indexOf('benign') === -1) return 'P';
  if (s.indexOf('likely benign') !== -1 && s.indexOf('benign/') === -1) return 'LB';
  if (s.indexOf('benign') !== -1) return 'B';
  return '';
};

/**
 * Converts a ClinVar review status string to the official 0-4 gold star rating.
 * @param {String} reviewStatus
 * @return {Number}
 */
var reviewStatusToStars = function(reviewStatus) {
  var s = str(reviewStatus).toLowerCase();
  if (!s || s.indexOf('no assertion') !== -1 || s.indexOf('no classification') !== -1) return 0;
  if (s.indexOf('practice guideline') !== -1) return 4;
  if (s.indexOf('reviewed by expert panel') !== -1) return 3;
  if (s.indexOf('multiple submitters, no conflicts') !== -1) return 2;
  if (s.indexOf('criteria provided') !== -1) return 1;
  return 0;
};

/**
 * Formats an allele frequency for clinical display (e.g. "0.00012 (0.012%)").
 * @param {Number|null} af
 * @return {String}
 */
var formatAlleleFrequency = function(af) {
  if (typeof af !== 'number' || !isFinite(af) || af < 0) return '';
  if (af === 0) return '0';
  if (af < 0.0001) {
    return af.toExponential(2);
  }
  var pct = (af * 100);
  var pctStr = pct >= 1 ? pct.toFixed(2) : pct.toPrecision(2);
  return af.toPrecision(3) + ' (' + pctStr + '%)';
};

var _extractFromTitle = function(title) {
  var t = str(title);
  var transcript = '';
  var hgvsC = '';
  var hgvsP = '';
  var mTx = t.match(/\b((?:NM_|NR_|XM_|XR_|ENST)[0-9]+(?:\.[0-9]+)?)/i);
  if (mTx) transcript = mTx[1].toUpperCase();
  var mC = t.match(/([cnmg]\.[^\s();,]+)/i);
  if (mC) hgvsC = mC[1];
  var mP = t.match(/\((p\.[^)]+)\)/i) || t.match(/\b(p\.[A-Za-z0-9_*=()]+)/i);
  if (mP) hgvsP = mP[1];
  return { transcript: transcript, hgvsC: hgvsC, hgvsP: hgvsP };
};

var _normVar = function(v) {
  return str(v).replace(/\s+/g, '').toLowerCase();
};

// Modern HGVS omits deleted/duplicated bases after del/dup (e.g. c.32delG -> c.32del, c.68_69delAG -> c.68_69del)
var _stripDelDupBases = function(v) {
  return str(v).replace(/((?:del|dup))[ACGTNacgtn]+$/i, '$1');
};

// Strips HGVS predicted-consequence parentheses from protein notation: "p.(Cys61Gly)" -> "p.Cys61Gly"
var _cleanProteinHgvs = function(p) {
  var s = str(p).replace(/\s+/g, '');
  if (!s) return '';
  if (s.charAt(0) === '(' && s.charAt(s.length - 1) === ')') {
    s = s.slice(1, -1);
  }
  s = s.replace(/^p\.\(([^)]+)\)$/i, 'p.$1');
  if (!/^p\./i.test(s) && /^(?:[A-Z][a-z]{2}\d+(?:[A-Z][a-z]{2}|Ter|fs|\*|=)|[A-Z]\d+(?:[A-Z*]|fs|=))/.test(s)) {
    s = 'p.' + s;
  } else if (/^p\./i.test(s)) {
    s = 'p.' + s.slice(2);
  }
  return s;
};

var _parseQueryHgvs = function(gene, variant, protein, comment, transcript) {
  var rawTx = str(transcript);
  var rawV = str(variant);
  var rawP = str(protein);
  var rawCmt = str(comment);
  var parsedTx = _extractFromTitle(rawTx);
  var parsedV = _extractFromTitle(rawV);
  var parsedCmt = _extractFromTitle(rawCmt);

  var tx = parsedTx.transcript || parsedV.transcript || parsedCmt.transcript || '';
  if (!tx && /^(?:NM_|NR_|XM_|XR_|ENST|LRG_)[A-Za-z0-9_.]*$/i.test(rawTx)) {
    tx = rawTx.toUpperCase();
  }
  var hgvsC = '';
  if (parsedV.hgvsC) {
    hgvsC = parsedV.hgvsC;
  } else if (/^[cnmg]\./i.test(rawV)) {
    hgvsC = rawV.replace(/\s*\(p\.[^)]*\)\s*$/i, '').replace(/\s+/g, '');
  }

  var hgvsP = _cleanProteinHgvs(rawP || parsedV.hgvsP || (/^p\./i.test(rawV) ? rawV : ''));
  return {
    gene: str(gene).toUpperCase(),
    transcript: tx,
    hgvsC: hgvsC,
    hgvsP: hgvsP
  };
};

var _scoreSummaryMatch = function(summary, gene, variant, protein, transcript, isExactTxQuery) {
  if (!summary) return -1;
  var score = 0;
  var title = str(summary.title).toLowerCase();
  var g = str(gene).toUpperCase();
  var v = _normVar(variant);
  var vStripped = _normVar(_stripDelDupBases(variant));
  var p = _normVar(protein);
  var txb = _txBase(transcript);

  var genes = Array.isArray(summary.genes) ? summary.genes : [];
  var geneMatched = false;
  if (g && genes.some(function(x) { return str(x && x.symbol).toUpperCase() === g; })) {
    score += 50;
    geneMatched = true;
  } else if (g && title.indexOf('(' + g.toLowerCase() + ')') !== -1) {
    score += 40;
    geneMatched = true;
  }

  // Prefer single-variant records over compound-het / haplotype records containing the variant
  if (str(summary.obj_type).toLowerCase().indexOf('haplotype') !== -1 ||
      str(summary.obj_type).toLowerCase().indexOf('genotype') !== -1 ||
      title.indexOf(';') !== -1) {
    score -= 35;
  }

  var parsed = _extractFromTitle(summary.title);
  var titleTxB = _txBase(parsed.transcript);
  var titleC = _normVar(parsed.hgvsC);
  var titleP = _normVar(parsed.hgvsP);

  // When the user specified a transcript (e.g. non-MANE NM_000267.3), ClinVar titles use MANE Select
  // (e.g. NM_001042492.3). Never accept a c./p. match on a DIFFERENT transcript unless ClinVar esearch
  // matched the exact quoted "transcript:c.variant" expression.
  if (txb && !isExactTxQuery && titleTxB !== txb) {
    return -1;
  }

  var variantScore = 0;
  var isRs = /^rs\d+$/i.test(v);
  if (txb && isExactTxQuery) {
    if (g && !geneMatched) return -1;
    if (titleTxB === txb) {
      if (titleC && (titleC === v || (vStripped && titleC === vStripped))) {
        variantScore += 120;
      } else {
        return -1;
      }
    } else {
      // ClinVar esearch matched the exact "NM_xxx.y:c.zzz" expression on a non-MANE transcript
      variantScore += 95;
    }
  } else if (v && !isRs) {
    if (titleC && titleC === v) {
      variantScore += 100;
    } else if (vStripped && vStripped !== v && titleC && titleC === vStripped) {
      variantScore += 95;
    } else if (titleC && titleC.indexOf(v) === 0 && !/^\d/.test(titleC.slice(v.length))) {
      variantScore += 60 - Math.min(20, titleC.length - v.length);
    } else if (title.indexOf(v) !== -1 || (vStripped && vStripped !== v && title.indexOf(vStripped) !== -1)) {
      variantScore += 40;
    }
  }
  if (p && (!txb || titleTxB === txb)) {
    var pShort = p.replace(/^p\./, '');
    if (titleP && titleP === p) {
      variantScore += 80;
    } else if (pShort && str(summary.protein_change).toLowerCase().split(/[\s,;]+/).indexOf(pShort) !== -1) {
      variantScore += 50;
    }
  }
  if (!isRs && (v || p) && variantScore === 0) {
    return -1;
  }
  score += variantScore;
  var gc = summary.germline_classification || summary.clinical_significance || {};
  score += reviewStatusToStars(gc.review_status) * 3;
  return score;
};

/**
 * Normalizes a single NCBI ClinVar esummary JSON item into a clean display record.
 */
var parseClinVarSummary = function(summary, fallbackGene) {
  if (!summary || typeof summary !== 'object') return null;
  var uid = str(summary.uid);
  var accession = str(summary.accession);
  var title = str(summary.title);
  var parsed = _extractFromTitle(title);

  var genes = Array.isArray(summary.genes) ? summary.genes : [];
  var gene = (genes[0] && str(genes[0].symbol)) || str(fallbackGene).toUpperCase();

  var gc = summary.germline_classification || summary.clinical_significance || {};
  var classificationRaw = str(gc.description);
  var reviewStatus = str(gc.review_status);
  var lastEvaluated = str(gc.last_evaluated);
  if (lastEvaluated && lastEvaluated.indexOf('0001') === 0) lastEvaluated = '';

  var conditions = [];
  var seenCond = {};
  var traits = Array.isArray(gc.trait_set) ? gc.trait_set : (Array.isArray(summary.trait_set) ? summary.trait_set : []);
  traits.forEach(function(tr) {
    var name = str(tr && tr.trait_name);
    var lower = name.toLowerCase();
    if (!name || lower === 'not provided' || lower === 'not specified' || lower === 'see cases') return;
    if (!seenCond[lower]) {
      seenCond[lower] = true;
      conditions.push(name);
    }
  });

  var consequences = Array.isArray(summary.molecular_consequence_list) ? summary.molecular_consequence_list : [];
  var consequence = consequences.filter(Boolean).slice(0, 2).join(', ');

  var grch38 = null;
  var grch37 = null;
  var rsid = '';
  var spdiVcf = null;
  var vset = Array.isArray(summary.variation_set) ? summary.variation_set : [];
  vset.forEach(function(vs) {
    if (!vs) return;
    if (!spdiVcf && vs.canonical_spdi) {
      spdiVcf = spdiToVcf38(vs.canonical_spdi);
    }
    var locs = Array.isArray(vs.variation_loc) ? vs.variation_loc : [];
    locs.forEach(function(loc) {
      if (!loc || !loc.chr) return;
      var asm = str(loc.assembly_name).toUpperCase();
      var entry = {
        chr: str(loc.chr),
        start: str(loc.start),
        stop: str(loc.stop),
        label: 'chr' + str(loc.chr).replace(/^chr/i, '') + ':' + str(loc.start)
      };
      if (asm === 'GRCH38' && !grch38) grch38 = entry;
      if (asm === 'GRCH37' && !grch37) grch37 = entry;
    });
    var xrefs = Array.isArray(vs.variation_xrefs) ? vs.variation_xrefs : [];
    xrefs.forEach(function(x) {
      if (!rsid && x && str(x.db_source).toLowerCase() === 'dbsnp' && str(x.db_id)) {
        rsid = 'rs' + str(x.db_id).replace(/^rs/i, '');
      }
    });
  });

  var hgvsP = parsed.hgvsP;
  if (!hgvsP && str(summary.protein_change)) {
    var firstP = str(summary.protein_change).split(',')[0].trim();
    if (firstP) hgvsP = firstP.indexOf('p.') === 0 ? firstP : ('p.' + firstP);
  }

  return {
    source: 'ClinVar',
    variationId: uid,
    accession: accession,
    title: title,
    gene: gene,
    transcript: parsed.transcript,
    hgvsC: parsed.hgvsC,
    hgvsP: hgvsP,
    classificationRaw: classificationRaw,
    classificationCode: mapClinVarToClassification(classificationRaw),
    reviewStatus: reviewStatus,
    stars: reviewStatusToStars(reviewStatus),
    lastEvaluated: lastEvaluated,
    conditions: conditions,
    consequence: consequence,
    grch38: grch38,
    grch37: grch37,
    rsid: rsid,
    gnomadAf: null,
    gnomadSource: '',
    caddPhred: null,
    revelScore: null,
    alphaMissenseScore: null,
    alphaMissenseClass: '',
    siftPred: '',
    polyphenPred: '',
    vcf: spdiVcf
  };
};

var _NC_TO_CHR = {
  'NC_000001': '1', 'NC_000002': '2', 'NC_000003': '3', 'NC_000004': '4',
  'NC_000005': '5', 'NC_000006': '6', 'NC_000007': '7', 'NC_000008': '8',
  'NC_000009': '9', 'NC_000010': '10', 'NC_000011': '11', 'NC_000012': '12',
  'NC_000013': '13', 'NC_000014': '14', 'NC_000015': '15', 'NC_000016': '16',
  'NC_000017': '17', 'NC_000018': '18', 'NC_000019': '19', 'NC_000020': '20',
  'NC_000021': '21', 'NC_000022': '22', 'NC_000023': 'X', 'NC_000024': 'Y',
  'NC_012920': 'M'
};

/**
 * Converts a ClinVar GRCh38 canonical SPDI string (0-based interbase) to 1-based VCF
 * when both deleted and inserted sequences are non-empty (SNVs, MNVs, delins).
 */
var spdiToVcf38 = function(spdi) {
  var parts = str(spdi).split(':');
  if (parts.length !== 4) return null;
  var accBase = parts[0].split('.')[0].toUpperCase();
  var chr = _NC_TO_CHR[accBase];
  var pos0 = parseInt(parts[1], 10);
  var ref = parts[2].toUpperCase();
  var alt = parts[3].toUpperCase();
  if (!chr || !isFinite(pos0) || !ref || !alt) return null;
  if (!/^[ACGT]+$/.test(ref) || !/^[ACGT]+$/.test(alt)) return null;
  return {
    chr: chr,
    pos: String(pos0 + 1),
    ref: ref,
    alt: alt,
    assembly: 'GRCh38'
  };
};

var _firstNum = function(val) {
  if (typeof val === 'number' && isFinite(val)) return val;
  if (Array.isArray(val)) {
    var nums = val.filter(function(x) { return typeof x === 'number' && isFinite(x); });
    if (nums.length) return Math.max.apply(null, nums);
  }
  return null;
};

var _SIFT_PRED = { D: 'Damaging', T: 'Tolerated' };
var _POLYPHEN_PRED = { D: 'Prob. damaging', P: 'Poss. damaging', B: 'Benign' };
var _AM_PRED = { P: 'likely_pathogenic', A: 'ambiguous', B: 'likely_benign' };

// dbNSFP stores one prediction per transcript; keep the most deleterious (order = severity)
var _worstPred = function(val, order) {
  var arr = Array.isArray(val) ? val : [val];
  for (var i = 0; i < order.length; i++) {
    if (arr.some(function(x) { return str(x).toUpperCase() === order[i]; })) return order[i];
  }
  return '';
};

var _asArray = function(v) {
  if (v === undefined || v === null) return [];
  return Array.isArray(v) ? v : [v];
};

var _txBase = function(tx) {
  return str(tx).split('.')[0].toUpperCase();
};

/**
 * Picks the SnpEff annotation matching the queried gene (and c./p./transcript when given),
 * preferring RefSeq NM_ transcripts.
 */
var _pickSnpEffAnn = function(hit, gene, queryHint) {
  var anns = _asArray(hit && hit.snpeff && hit.snpeff.ann);
  if (!anns.length) return null;
  var g = str(gene).toUpperCase();
  var qh = queryHint || {};
  var c = _normVar(qh.hgvsC);
  var p = _normVar(qh.hgvsP);
  var best = null;
  var bestScore = -1;
  anns.forEach(function(a) {
    if (!a || typeof a !== 'object') return;
    var score = 0;
    if (g && str(a.genename).toUpperCase() !== g) return;
    if (/^NM_/i.test(str(a.feature_id))) score += 20;
    if (c && _normVar(a.hgvs_c) === c) score += 100;
    if (p && _normVar(a.hgvs_p) === p) score += 50;
    if (qh.transcript && _txBase(a.feature_id) === _txBase(qh.transcript)) score += 30;
    if (str(a.hgvs_c)) score += 1;
    if (score > bestScore || (score === bestScore && best && _nmNumber(a.feature_id) < _nmNumber(best.feature_id))) {
      bestScore = score;
      best = a;
    }
  });
  return best;
};

var _nmNumber = function(tx) {
  var m = str(tx).match(/^NM_0*(\d+)/i);
  return m ? parseInt(m[1], 10) : Infinity;
};

/**
 * Enriches an existing record (or creates one from scratch) with MyVariant.info hit data.
 * @param {Object} [queryHint] parsed query { gene, transcript, hgvsC, hgvsP } used to pick the
 *   SnpEff transcript annotation matching what the user typed
 */
var mergeMyVariantData = function(record, hit, fallbackGene, queryHint) {
  if (!hit || typeof hit !== 'object') return record;

  var out = record ? Object.assign({}, record) : {
    source: 'MyVariant.info',
    variationId: '',
    accession: '',
    title: '',
    gene: str(fallbackGene).toUpperCase(),
    transcript: '',
    hgvsC: '',
    hgvsP: '',
    classificationRaw: '',
    classificationCode: '',
    reviewStatus: '',
    stars: 0,
    lastEvaluated: '',
    conditions: [],
    consequence: '',
    grch38: null,
    grch37: null,
    rsid: '',
    gnomadAf: null,
    gnomadSource: '',
    caddPhred: null,
    revelScore: null,
    alphaMissenseScore: null,
    alphaMissenseClass: '',
    siftPred: '',
    polyphenPred: '',
    vcf: null
  };
  if (!Array.isArray(out.conditions)) out.conditions = [];

  if (hit.clinvar) {
    var cv = hit.clinvar;
    if (!out.variationId && cv.variant_id) out.variationId = String(cv.variant_id);
    if (!out.gene && cv.gene && cv.gene.symbol) out.gene = str(cv.gene.symbol).toUpperCase();
    if (!out.rsid && cv.rsid) out.rsid = str(cv.rsid);
    var rcvs = Array.isArray(cv.rcv) ? cv.rcv : (cv.rcv ? [cv.rcv] : []);
    if (!out.classificationRaw && rcvs.length) {
      var bestRcv = rcvs[0];
      rcvs.forEach(function(r) {
        if (reviewStatusToStars(r && r.review_status) > reviewStatusToStars(bestRcv && bestRcv.review_status)) {
          bestRcv = r;
        }
      });
      if (bestRcv) {
        out.classificationRaw = str(bestRcv.clinical_significance);
        out.classificationCode = mapClinVarToClassification(out.classificationRaw);
        out.reviewStatus = str(bestRcv.review_status);
        out.stars = reviewStatusToStars(out.reviewStatus);
        if (!out.lastEvaluated && bestRcv.last_evaluated) out.lastEvaluated = str(bestRcv.last_evaluated);
        if (!out.accession && bestRcv.accession) out.accession = str(bestRcv.accession);
      }
    }
    if (!out.conditions.length && rcvs.length) {
      var seen = {};
      rcvs.forEach(function(r) {
        var conds = Array.isArray(r && r.conditions) ? r.conditions : (r && r.conditions ? [r.conditions] : []);
        conds.forEach(function(c) {
          var name = str(c && c.name);
          var lower = name.toLowerCase();
          if (name && lower !== 'not provided' && lower !== 'not specified' && !seen[lower]) {
            seen[lower] = true;
            out.conditions.push(name);
          }
        });
      });
    }
    if (!out.hgvsC && cv.hgvs && cv.hgvs.coding) {
      var coding = Array.isArray(cv.hgvs.coding) ? cv.hgvs.coding[0] : cv.hgvs.coding;
      var parsedC = _extractFromTitle(coding);
      if (parsedC.hgvsC) out.hgvsC = parsedC.hgvsC;
      if (!out.transcript && parsedC.transcript) out.transcript = parsedC.transcript;
    }
    if (!out.hgvsP && cv.hgvs && cv.hgvs.protein) {
      var prot = Array.isArray(cv.hgvs.protein) ? cv.hgvs.protein[0] : cv.hgvs.protein;
      var parsedP = _extractFromTitle(prot);
      if (parsedP.hgvsP) out.hgvsP = parsedP.hgvsP;
    }
  }

  if (!out.rsid && hit.dbsnp && hit.dbsnp.rsid) {
    out.rsid = str(hit.dbsnp.rsid);
  }

  var exomeAf = hit.gnomad_exome && hit.gnomad_exome.af ? _firstNum(hit.gnomad_exome.af.af) : null;
  var genomeAf = hit.gnomad_genome && hit.gnomad_genome.af ? _firstNum(hit.gnomad_genome.af.af) : null;
  if (typeof exomeAf === 'number' && isFinite(exomeAf)) {
    out.gnomadAf = exomeAf;
    out.gnomadSource = 'gnomAD exomes';
  } else if (typeof genomeAf === 'number' && isFinite(genomeAf)) {
    out.gnomadAf = genomeAf;
    out.gnomadSource = 'gnomAD genomes';
  }

  var cadd = hit.cadd ? _firstNum(hit.cadd.phred) : null;
  if ((cadd === null) && hit.dbnsfp && hit.dbnsfp.cadd) cadd = _firstNum(hit.dbnsfp.cadd.phred);
  if (typeof cadd === 'number' && isFinite(cadd)) out.caddPhred = cadd;

  if (hit.dbnsfp) {
    var revel = hit.dbnsfp.revel ? _firstNum(hit.dbnsfp.revel.score) : null;
    if (typeof revel === 'number' && isFinite(revel)) out.revelScore = revel;
    if (hit.dbnsfp.alphamissense) {
      var am = hit.dbnsfp.alphamissense;
      var amScore = _firstNum(am.am_pathogenicity !== undefined ? am.am_pathogenicity : am.score);
      if (typeof amScore === 'number' && isFinite(amScore)) out.alphaMissenseScore = amScore;
      var amCls = Array.isArray(am.am_class) ? am.am_class[0] : am.am_class;
      if (!str(amCls) && am.pred !== undefined) {
        amCls = _AM_PRED[_worstPred(am.pred, ['P', 'A', 'B'])] || '';
      }
      if (str(amCls)) out.alphaMissenseClass = str(amCls);
    }
    if (hit.dbnsfp.sift) {
      var siftCode = _worstPred(hit.dbnsfp.sift.pred, ['D', 'T']);
      if (_SIFT_PRED[siftCode]) out.siftPred = _SIFT_PRED[siftCode];
    }
    if (hit.dbnsfp.polyphen2 && hit.dbnsfp.polyphen2.hdiv) {
      var ppCode = _worstPred(hit.dbnsfp.polyphen2.hdiv.pred, ['D', 'P', 'B']);
      if (_POLYPHEN_PRED[ppCode]) out.polyphenPred = _POLYPHEN_PRED[ppCode];
    }
  }
  if (out.siftPred === undefined) out.siftPred = '';
  if (out.polyphenPred === undefined) out.polyphenPred = '';

  // SnpEff annotation (MyVariant.info hg38): RefSeq transcript, HGVS c./p., consequence
  var ann = _pickSnpEffAnn(hit, out.gene || fallbackGene, queryHint);
  if (ann) {
    if (queryHint && queryHint.transcript && _txBase(ann.feature_id) === _txBase(queryHint.transcript) && str(ann.hgvs_p)) {
      out.queriedHgvsP = str(ann.hgvs_p);
    }
    if (!out.transcript && str(ann.feature_id)) out.transcript = str(ann.feature_id);
    if (!out.hgvsC && str(ann.hgvs_c)) out.hgvsC = str(ann.hgvs_c);
    if (!out.hgvsP && str(ann.hgvs_p)) out.hgvsP = str(ann.hgvs_p);
    if (!out.consequence && str(ann.effect)) {
      out.consequence = str(ann.effect).split('&').slice(0, 2).map(function(c) {
        return c.replace(/_/g, ' ');
      }).join(', ');
    }
    if (!out.gene && str(ann.genename)) out.gene = str(ann.genename).toUpperCase();
  }

  if (hit.vcf && hit.vcf.position && hit.vcf.ref && hit.vcf.alt && hit.chrom) {
    var vcfChr = String(hit.chrom).replace(/^chr/i, '');
    var vcfPos = String(hit.vcf.position);
    var vcfRef = String(hit.vcf.ref);
    var vcfAlt = String(hit.vcf.alt);
    var vcfAssembly = '';

    var hg38Start = (hit.hg38 && hit.hg38.start) ? String(hit.hg38.start) : (out.grch38 && out.grch38.start ? String(out.grch38.start) : '');
    var hg19Start = (hit.hg19 && hit.hg19.start) ? String(hit.hg19.start) : (out.grch37 && out.grch37.start ? String(out.grch37.start) : '');

    if (hit._assembly === 'GRCh38' ||
        (hg38Start && vcfPos === hg38Start) ||
        (hg38Start && !hg19Start && hit.hg38 && Math.abs(parseInt(vcfPos, 10) - parseInt(hg38Start, 10)) <= 5)) {
      vcfAssembly = 'GRCh38';
    } else if (hg19Start && vcfPos === hg19Start) {
      if (hg38Start) {
        // Project GRCh37 VCF position to GRCh38 using ClinVar/MyVariant start delta
        var pos38 = parseInt(vcfPos, 10) + (parseInt(hg38Start, 10) - parseInt(hg19Start, 10));
        if (isFinite(pos38) && pos38 > 0) {
          vcfPos = String(pos38);
          vcfAssembly = 'GRCh38';
        } else {
          vcfAssembly = 'GRCh37';
        }
      } else {
        vcfAssembly = 'GRCh37';
      }
    } else if (hg38Start && hg19Start) {
      // Indel anchor base (1 bp before hg19/hg38 start): check distance to each assembly
      var pNum = parseInt(vcfPos, 10);
      var d38 = Math.abs(pNum - parseInt(hg38Start, 10));
      var d19 = Math.abs(pNum - parseInt(hg19Start, 10));
      if (d38 <= 2 && d38 < d19) {
        vcfAssembly = 'GRCh38';
      } else if (d19 <= 2) {
        var proj = pNum + (parseInt(hg38Start, 10) - parseInt(hg19Start, 10));
        if (isFinite(proj) && proj > 0) {
          vcfPos = String(proj);
          vcfAssembly = 'GRCh38';
        } else {
          vcfAssembly = 'GRCh37';
        }
      } else {
        vcfAssembly = 'GRCh37';
      }
    } else {
      // MyVariant.info default query endpoint returns hg19 coordinates
      vcfAssembly = 'GRCh37';
    }

    if (!out.vcf || out.vcf.assembly !== 'GRCh38' || vcfAssembly === 'GRCh38') {
      out.vcf = {
        chr: vcfChr,
        pos: vcfPos,
        ref: vcfRef,
        alt: vcfAlt,
        assembly: vcfAssembly
      };
    }
    if (!out.grch38 && vcfAssembly === 'GRCh38') {
      out.grch38 = {
        chr: out.vcf.chr,
        start: out.vcf.pos,
        stop: out.vcf.pos,
        label: 'chr' + out.vcf.chr + ':' + out.vcf.pos
      };
    }
  }

  return out;
};

/**
 * Builds direct external reference URLs (ClinVar, gnomAD, UCSC, Franklin) for a variant.
 */
var buildExternalLinks = function(record, query) {
  var gene = str((record && record.gene) || (query && query.gene)).toUpperCase();
  var variant = str((record && record.hgvsC) || (query && query.variant));
  var protein = str((record && record.hgvsP) || (query && query.protein));
  var term = [gene, variant || protein].filter(Boolean).join(' ');
  var parsedQuery = _parseQueryHgvs(gene, query && query.variant, query && query.protein, query && query.comment, query && query.transcript);
  var clinvarSearchTerm = (parsedQuery.transcript && parsedQuery.hgvsC)
    ? (parsedQuery.transcript + ':' + parsedQuery.hgvsC)
    : (term || gene);

  var clinvarUrl = (record && record.variationId)
    ? ('https://www.ncbi.nlm.nih.gov/clinvar/variation/' + encodeURIComponent(record.variationId) + '/')
    : ('https://www.ncbi.nlm.nih.gov/clinvar/?term=' + encodeURIComponent(clinvarSearchTerm));

  var gnomadUrl;
  if (record && record.vcf) {
    var v = record.vcf;
    var gnomadDataset = (v.assembly === 'GRCh37') ? 'gnomad_r2_1' : 'gnomad_r4';
    gnomadUrl = 'https://gnomad.broadinstitute.org/variant/' +
      encodeURIComponent(v.chr + '-' + v.pos + '-' + v.ref + '-' + v.alt) + '?dataset=' + gnomadDataset;
  } else if (record && record.grch38 && record.grch38.chr && record.grch38.start) {
    var gChr = String(record.grch38.chr).replace(/^chr/i, '');
    var gStop = record.grch38.stop || record.grch38.start;
    gnomadUrl = 'https://gnomad.broadinstitute.org/region/' +
      encodeURIComponent(gChr + '-' + record.grch38.start + '-' + gStop) + '?dataset=gnomad_r4';
  } else if (record && record.rsid) {
    gnomadUrl = 'https://gnomad.broadinstitute.org/awesome?query=' + encodeURIComponent(record.rsid);
  } else {
    gnomadUrl = 'https://gnomad.broadinstitute.org/awesome?query=' + encodeURIComponent(term || gene);
  }

  // Franklin (Genoox / QIAGEN) opens a variant from its hg38/hg19 coordinates
  // (franklin.genoox.com/clinical-db/variant/snp/chr13-32340300-GT-G-hg38); without them, the gene
  // page, from which the variant can be searched
  var franklinUrl;
  if (record && record.vcf) {
    var fAsm = (record.vcf.assembly === 'GRCh37') ? 'hg19' : 'hg38';
    franklinUrl = 'https://franklin.genoox.com/clinical-db/variant/snp/' +
      _pathSegment('chr' + record.vcf.chr + '-' + record.vcf.pos + '-' + record.vcf.ref + '-' + record.vcf.alt + '-' + fAsm);
  } else if (gene) {
    franklinUrl = 'https://franklin.genoox.com/clinical-db/gene/' + _pathSegment(gene);
  } else {
    franklinUrl = 'https://franklin.genoox.com/clinical-db/home';
  }

  // UCSC Genome Browser (hg38/hg19): the variant with some bases on each side, the variant highlighted;
  // without coordinates, the transcript HGVS or the gene, which UCSC's position search accepts
  var ucscDb = (record && record.vcf && record.vcf.assembly === 'GRCh37') ? 'hg19' : 'hg38';
  var ucscBase = 'https://genome.ucsc.edu/cgi-bin/hgTracks?db=' + ucscDb + '&position=';
  var ucscUrl;
  var txForUcsc = (record && record.transcript) || parsedQuery.transcript;
  var cForUcsc = (record && record.hgvsC) || parsedQuery.hgvsC;
  if (record && record.vcf && /^\d+$/.test(String(record.vcf.pos))) {
    var chr = 'chr' + record.vcf.chr;
    var start = parseInt(record.vcf.pos, 10);
    var stop = start + Math.max(1, String(record.vcf.ref || '').length) - 1;
    ucscUrl = ucscBase + encodeURIComponent(chr + ':' + Math.max(1, start - 25) + '-' + (stop + 25)) +
      '&highlight=' + encodeURIComponent(ucscDb + '.' + chr + ':' + start + '-' + stop + '#FFCC00');
  } else if (record && record.grch38 && record.grch38.chr && /^\d+$/.test(String(record.grch38.start))) {
    var rChr = 'chr' + String(record.grch38.chr).replace(/^chr/i, '');
    var rStart = parseInt(record.grch38.start, 10);
    var rStop = /^\d+$/.test(String(record.grch38.stop)) ? parseInt(record.grch38.stop, 10) : rStart;
    ucscUrl = ucscBase + encodeURIComponent(rChr + ':' + Math.max(1, rStart - 25) + '-' + (rStop + 25)) +
      '&highlight=' + encodeURIComponent('hg38.' + rChr + ':' + rStart + '-' + rStop + '#FFCC00');
  } else if (txForUcsc && cForUcsc) {
    ucscUrl = ucscBase + encodeURIComponent(txForUcsc + ':' + cForUcsc);
  } else if (gene) {
    ucscUrl = ucscBase + encodeURIComponent(gene);
  } else {
    ucscUrl = 'https://genome.ucsc.edu/cgi-bin/hgTracks?db=hg38';
  }

  return {
    clinvar: clinvarUrl,
    gnomad: gnomadUrl,
    ucsc: ucscUrl,
    franklin: franklinUrl
  };
};

// Encodes a URL path segment but keeps the characters of variant notation (":", ">", "_", "+")
var _pathSegment = function(text) {
  return encodeURIComponent(text).replace(/%3A/gi, ':').replace(/%3E/gi, '>').replace(/%2B/gi, '+');
};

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

var _fetchClinVarById = function(fetchImpl, variationId, fallbackGene) {
  var id = str(variationId);
  if (!id) return Promise.resolve(null);
  var esummaryUrl = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=clinvar&retmode=json&id=' +
    encodeURIComponent(id);
  return _fetchJson(fetchImpl, esummaryUrl, 8000).then(function(sumData) {
    var item = sumData && sumData.result && sumData.result[id];
    return item ? parseClinVarSummary(item, fallbackGene) : null;
  });
};

var _searchClinVar = function(fetchImpl, gene, variant, protein, transcript) {
  var entries = [];
  var parsed = _parseQueryHgvs(gene, variant, protein, '', transcript);
  var tx = parsed.transcript;
  var v = parsed.hgvsC || str(variant);
  var p = parsed.hgvsP || _cleanProteinHgvs(protein);
  var g = str(gene).toUpperCase();

  // ClinVar does not index Ensembl ENST transcript IDs; coordinate/MANE resolution handles them cleanly
  if (/^ENST/i.test(tx)) {
    return Promise.resolve(null);
  }

  var pushUnique = function(t, exactTx) {
    if (!t) return;
    if (!entries.some(function(e) { return e.term === t; })) {
      entries.push({ term: t, exactTx: !!exactTx });
    }
  };

  if (/^rs\d+$/i.test(str(variant))) {
    pushUnique(str(variant) + '[variant name]', false);
  } else {
    var vStripped = _stripDelDupBases(v);
    var cleanTx = tx.replace(/"/g, '');
    var cleanV = v.replace(/"/g, '');
    var cleanVS = vStripped.replace(/"/g, '');

    // When a versioned RefSeq transcript is specified (e.g. non-MANE NM_000267.3), query the exact
    // "NM_xxx.y:c.zzz" expression first so ClinVar returns the VCV for THAT transcript rather than
    // another variant that happens to share the same c. number on MANE Select.
    if (/^(?:NM_|NR_|XM_|XR_)\d+\.\d+$/i.test(tx) && v && /^[cn]\./i.test(v)) {
      if (g) {
        pushUnique(g + '[gene] AND "' + cleanTx + ':' + cleanV + '"', true);
        if (cleanVS && cleanVS !== cleanV) {
          pushUnique(g + '[gene] AND "' + cleanTx + ':' + cleanVS + '"', true);
        }
      }
      pushUnique('"' + cleanTx + ':' + cleanV + '"', true);
      if (cleanVS && cleanVS !== cleanV) {
        pushUnique('"' + cleanTx + ':' + cleanVS + '"', true);
      }
    }

    if (g && v && p && p !== v) {
      var orParts = ['"' + cleanV + '"'];
      if (cleanVS && cleanVS !== cleanV) orParts.push('"' + cleanVS + '"');
      orParts.push('"' + p.replace(/"/g, '') + '"');
      pushUnique(g + '[gene] AND (' + orParts.join(' OR ') + ')', false);
    } else {
      if (g && v) {
        pushUnique(g + '[gene] AND "' + cleanV + '"', false);
        if (cleanVS && cleanVS !== cleanV) {
          pushUnique(g + '[gene] AND "' + cleanVS + '"', false);
        }
      }
      if (g && p && p !== v) {
        pushUnique(g + '[gene] AND "' + p.replace(/"/g, '') + '"', false);
      }
    }
    if (!g && v && !tx) {
      pushUnique('"' + cleanV + '"', false);
      if (cleanVS && cleanVS !== cleanV) {
        pushUnique('"' + cleanVS + '"', false);
      }
    }
  }
  if (!entries.length) return Promise.resolve(null);

  var tryTerm = function(idx) {
    if (idx >= entries.length) return Promise.resolve(null);
    var entry = entries[idx];
    var esearchUrl = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=clinvar&retmode=json&retmax=15&term=' +
      encodeURIComponent(entry.term);
    return _fetchJson(fetchImpl, esearchUrl, 8000).then(function(searchData) {
      var er = searchData && searchData.esearchresult;
      var ids = (er && Array.isArray(er.idlist)) ? er.idlist : [];
      var phraseMissing = !!(er && er.errorlist && Array.isArray(er.errorlist.phrasesnotfound) && er.errorlist.phrasesnotfound.length > 0);
      if (!ids.length || (entry.exactTx && phraseMissing)) return tryTerm(idx + 1);
      var esummaryUrl = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=clinvar&retmode=json&id=' +
        encodeURIComponent(ids.join(','));
      return _fetchJson(fetchImpl, esummaryUrl, 8000).then(function(sumData) {
        var result = (sumData && sumData.result) || {};
        var best = null;
        var bestScore = -1;
        ids.forEach(function(id) {
          var item = result[id];
          if (!item) return;
          var sc = _scoreSummaryMatch(item, g, v, p, tx, entry.exactTx);
          if (sc > bestScore) {
            bestScore = sc;
            best = item;
          }
        });
        return best ? parseClinVarSummary(best, g) : tryTerm(idx + 1);
      });
    });
  };

  return tryTerm(0);
};

var _MYVARIANT_FIELDS = 'chrom,vcf,hg19,hg38,clinvar,gnomad_exome.af.af,gnomad_genome.af.af,dbsnp.rsid,cadd.phred,' +
  'dbnsfp.revel,dbnsfp.alphamissense,dbnsfp.cadd.phred,dbnsfp.sift.pred,dbnsfp.polyphen2.hdiv.pred,' +
  'dbnsfp.genename,dbnsfp.hgvsc,dbnsfp.hgvsp,snpeff.ann';

var _queryMyVariant = function(fetchImpl, record, gene, variant, transcript) {
  var q = '';
  var parsed = _parseQueryHgvs(gene, variant, '', '', transcript);
  var byCvId = !!(record && record.variationId);
  var isRs = /^rs\d+$/i.test(str(variant));
  if (byCvId) {
    q = 'clinvar.variant_id:' + encodeURIComponent(record.variationId);
  } else if (isRs) {
    q = 'dbsnp.rsid:' + encodeURIComponent(str(variant).toLowerCase());
  } else if (str(gene) && str(variant)) {
    var cleanV = str(parsed.hgvsC || variant).replace(/[^\w.>+-]/g, '');
    if (!cleanV) return Promise.resolve(null);
    q = encodeURIComponent('clinvar.gene.symbol:' + str(gene).toUpperCase() + ' AND clinvar.hgvs.coding:*' + cleanV + '*');
  } else {
    return Promise.resolve(null);
  }

  var url = 'https://myvariant.info/v1/query?size=10&fields=' + _MYVARIANT_FIELDS + '&q=' + q;
  return _fetchJson(fetchImpl, url, 8000).then(function(data) {
    var hits = (data && Array.isArray(data.hits)) ? data.hits : [];
    if (!hits.length) return null;
    if (byCvId || isRs) return hits[0];
    return _pickBestMyVariantHit(hits, gene, parsed.hgvsC, parsed.hgvsP, parsed.transcript);
  });
};

/**
 * Ranks MyVariant.info hits against the queried gene + HGVS (c./p./transcript). Exact quoted
 * matches are required; leading-wildcard ClinVar matches (c.101G>T vs c.5101G>T) score 0.
 * When a transcript is provided, c./p. matches on a different transcript are rejected.
 * Returns null when no hit really matches the query.
 */
var _pickBestMyVariantHit = function(hits, gene, hgvsC, hgvsP, transcript) {
  var list = Array.isArray(hits) ? hits : [];
  var g = str(gene).toUpperCase();
  var c = _normVar(hgvsC);
  var cStripped = _normVar(_stripDelDupBases(hgvsC));
  var p = _normVar(hgvsP);
  var txb = _txBase(transcript);
  var best = null;
  var bestScore = 0;
  list.forEach(function(hit) {
    if (!hit || typeof hit !== 'object') return;
    var score = 0;
    var cMatch = function(val) {
      var n = _normVar(val);
      return !!c && (n === c || (cStripped && n === cStripped));
    };
    _asArray(hit.snpeff && hit.snpeff.ann).forEach(function(a) {
      if (!a || (g && str(a.genename).toUpperCase() !== g)) return;
      if (txb && _txBase(a.feature_id) !== txb) return;
      var s = 0;
      if (c && cMatch(a.hgvs_c)) s += 100;
      if (p && _normVar(a.hgvs_p) === p) s += (c ? 50 : 100);
      if (s && /^NM_/i.test(str(a.feature_id))) s += 20;
      if (s && txb) s += 30;
      if (s > score) score = s;
    });
    // dbNSFP hgvsc/hgvsp is not keyed by RefSeq transcript; only use it when no transcript was specified
    if (!txb && hit.dbnsfp) {
      var genes = _asArray(hit.dbnsfp.genename).map(function(x) { return str(x).toUpperCase(); });
      if (!g || genes.indexOf(g) !== -1) {
        var s2 = 0;
        if (c && _asArray(hit.dbnsfp.hgvsc).some(cMatch)) s2 += 80;
        if (p && _asArray(hit.dbnsfp.hgvsp).some(function(x) { return _normVar(x) === p; })) s2 += (c ? 40 : 80);
        if (s2 > score) score = s2;
      }
    }
    if (hit.clinvar && hit.clinvar.hgvs) {
      var cvGene = str(hit.clinvar.gene && hit.clinvar.gene.symbol).toUpperCase();
      if (!g || !cvGene || cvGene === g) {
        var coding = _asArray(hit.clinvar.hgvs.coding);
        var s3 = 0;
        coding.forEach(function(x) {
          var parts = str(x).split(':');
          var xTxB = parts.length > 1 ? _txBase(parts[0]) : '';
          var xC = parts[parts.length - 1];
          if (txb && xTxB !== txb) return;
          if (c && cMatch(xC)) {
            var cand = 90 + (txb ? 60 : 0);
            if (cand > s3) s3 = cand;
          }
        });
        if (s3 > score) score = s3;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = hit;
    }
  });
  return best;
};

/**
 * Fast (~300 ms) lookup in MyVariant.info's hg38 index, which holds precomputed dbNSFP (REVEL,
 * CADD, AlphaMissense, SIFT, PolyPhen-2), SnpEff, gnomAD and VCF coordinates for every possible
 * coding SNV — including novel variants absent from ClinVar and dbSNP.
 */
var _queryMyVariantFastHg38 = function(fetchImpl, gene, variant, protein, comment, transcript) {
  var parsed = _parseQueryHgvs(gene, variant, protein, comment, transcript);
  var g = parsed.gene;
  var tx = parsed.transcript;
  var txb = _txBase(tx);
  var c = parsed.hgvsC;
  var p = parsed.hgvsP;
  var q = '';
  var isRs = /^rs\d+$/i.test(str(variant));
  var quote = function(s) { return '"' + str(s).replace(/["\\]/g, '') + '"'; };

  if (isRs) {
    q = 'dbsnp.rsid:' + str(variant).toLowerCase();
  } else if (txb && /^ENST\d+$/i.test(txb)) {
    // Ensembl transcript IDs are resolved via Ensembl VEP to avoid cross-isoform ambiguity
    return Promise.resolve(null);
  } else if ((g || txb) && c && /^c\./i.test(c)) {
    var cs = [c];
    var cStripped = _stripDelDupBases(c);
    if (cStripped !== c) cs.push(cStripped);
    var clauses = [];
    if (txb && /^(?:NM_|NR_)\d+$/i.test(txb)) {
      cs.forEach(function(cv) {
        clauses.push('(snpeff.ann.feature_id:' + txb + '* AND snpeff.ann.hgvs_c:' + quote(cv) + ')');
        if (tx.indexOf('.') !== -1) {
          clauses.push('clinvar.hgvs.coding:' + quote(tx + ':' + cv));
        }
      });
    } else if (g) {
      cs.forEach(function(cv) {
        clauses.push('(dbnsfp.genename:' + g + ' AND dbnsfp.hgvsc:' + quote(cv) + ')');
        clauses.push('(snpeff.ann.genename:' + g + ' AND snpeff.ann.hgvs_c:' + quote(cv) + ')');
      });
      var cleanC = c.replace(/[^\w.>+-]/g, '').replace(/([+\-])/g, '\\$1');
      if (cleanC) clauses.push('(clinvar.gene.symbol:' + g + ' AND clinvar.hgvs.coding:*' + cleanC + '*)');
    }
    if (!clauses.length) return Promise.resolve(null);
    q = clauses.join(' OR ');
  } else if (g && !txb && p && /^p\./i.test(p)) {
    q = '(dbnsfp.genename:' + g + ' AND dbnsfp.hgvsp:' + quote(p) + ') OR ' +
      '(snpeff.ann.genename:' + g + ' AND snpeff.ann.hgvs_p:' + quote(p) + ')';
  } else if (txb && /^(?:NM_|NR_)\d+$/i.test(txb) && p && /^p\./i.test(p)) {
    q = 'snpeff.ann.feature_id:' + txb + '* AND snpeff.ann.hgvs_p:' + quote(p);
  } else {
    return Promise.resolve(null);
  }

  var url = 'https://myvariant.info/v1/query?assembly=hg38&size=10&fields=' + _MYVARIANT_FIELDS +
    '&q=' + encodeURIComponent(q);
  return _fetchJson(fetchImpl, url, 6000).then(function(data) {
    var hits = (data && Array.isArray(data.hits)) ? data.hits : [];
    var best = isRs ? (hits[0] || null) : _pickBestMyVariantHit(hits, g, c, p, tx);
    return best ? Object.assign({}, best, { _assembly: 'GRCh38' }) : null;
  });
};

/**
 * CADD PHRED lives at the top level only in MyVariant.info's hg19 index; for SNVs found in hg38
 * through SnpEff alone (e.g. synonymous variants, without dbNSFP), fetch it from hg19.
 */
var _fetchHg19Cadd = function(fetchImpl, gene, hgvsC, rsid, variationId) {
  var q = '';
  if (str(variationId)) {
    q = 'clinvar.variant_id:' + str(variationId);
  } else if (str(rsid)) {
    q = 'dbsnp.rsid:' + str(rsid).toLowerCase();
  } else if (str(gene) && /^c\./i.test(str(hgvsC))) {
    q = 'snpeff.ann.genename:' + str(gene).toUpperCase() + ' AND snpeff.ann.hgvs_c:"' + str(hgvsC).replace(/["\\]/g, '') + '"';
  } else {
    return Promise.resolve(null);
  }
  var url = 'https://myvariant.info/v1/query?size=1&fields=cadd.phred&q=' + encodeURIComponent(q);
  return _fetchJson(fetchImpl, url, 3500).then(function(data) {
    var hits = (data && Array.isArray(data.hits)) ? data.hits : [];
    var val = (hits[0] && hits[0].cadd) ? _firstNum(hits[0].cadd.phred) : null;
    return (typeof val === 'number' && isFinite(val)) ? val : null;
  }, function() {
    return null;
  });
};

/**
 * Parses an Ensembl VEP REST `/vep/human/hgvs/...` JSON array into a normalized record with
 * GRCh38 VCF coordinates (`chr`, `pos`, `ref`, `alt`), MANE Select transcript, HGVS c./p., and
 * molecular consequence — working even for completely novel variants absent from ClinVar/gnomAD.
 */
var parseEnsemblVepResult = function(items, fallbackGene, fallbackC, fallbackP) {
  if (!Array.isArray(items) || !items.length || !items[0] || typeof items[0] !== 'object') {
    return null;
  }
  var item = items[0];
  var vcf = null;
  var rawVcfStr = Array.isArray(item.vcf_string) ? item.vcf_string[0] : item.vcf_string;
  if (str(rawVcfStr)) {
    var vParts = str(rawVcfStr).split('-');
    if (vParts.length === 4) {
      var vChr = vParts[0].replace(/^chr/i, '');
      if (vChr.toUpperCase() === 'MT') vChr = 'M';
      var vPos = vParts[1];
      var vRef = vParts[2].toUpperCase();
      var vAlt = vParts[3].toUpperCase();
      if (vChr && /^\d+$/.test(vPos) && /^[ACGTN]+$/.test(vRef) && /^[ACGTN]+$/.test(vAlt)) {
        vcf = {
          chr: vChr,
          pos: vPos,
          ref: vRef,
          alt: vAlt,
          assembly: 'GRCh38'
        };
      }
    }
  }

  var grch38 = null;
  if (item.seq_region_name && item.start) {
    var gChr = String(item.seq_region_name).replace(/^chr/i, '');
    if (gChr.toUpperCase() === 'MT') gChr = 'M';
    var sNum = parseInt(item.start, 10);
    var eNum = parseInt(item.end || item.start, 10);
    var startStr = String(isFinite(sNum) && isFinite(eNum) ? Math.min(sNum, eNum) : item.start);
    var stopStr = String(isFinite(sNum) && isFinite(eNum) ? Math.max(sNum, eNum) : (item.end || item.start));
    grch38 = {
      chr: gChr,
      start: startStr,
      stop: stopStr,
      label: 'chr' + gChr + ':' + startStr
    };
  } else if (vcf) {
    var vStop = String(parseInt(vcf.pos, 10) + Math.max(1, vcf.ref.length) - 1);
    grch38 = {
      chr: vcf.chr,
      start: vcf.pos,
      stop: vStop,
      label: 'chr' + vcf.chr + ':' + vcf.pos
    };
  }

  if (!vcf && !grch38) return null;

  var gUpper = str(fallbackGene).toUpperCase();
  var tcs = Array.isArray(item.transcript_consequences) ? item.transcript_consequences : [];
  var bestTc = null;
  for (var i = 0; i < tcs.length; i++) {
    var tc = tcs[i];
    if (!tc) continue;
    var sym = str(tc.gene_symbol).toUpperCase();
    var sameGene = !gUpper || sym === gUpper;
    if (sameGene && tc.mane_select) {
      bestTc = tc;
      break;
    }
    if (!bestTc && tc.mane_select) {
      bestTc = tc;
    } else if ((!bestTc || !bestTc.mane_select) && sameGene && tc.canonical) {
      bestTc = tc;
    } else if (!bestTc && sameGene) {
      bestTc = tc;
    }
  }
  if (!bestTc && tcs.length) bestTc = tcs[0];

  var gene = (bestTc && str(bestTc.gene_symbol).toUpperCase()) || gUpper;
  var transcript = (bestTc && (str(bestTc.mane_select) || str(bestTc.transcript_id))) || '';
  var hgvsC = str(fallbackC);
  var hgvsP = _cleanProteinHgvs(fallbackP);
  var consequence = '';

  if (bestTc) {
    if (bestTc.hgvsc) {
      var pc = _extractFromTitle(decodeURIComponent(String(bestTc.hgvsc)));
      if (pc.hgvsC) hgvsC = pc.hgvsC;
    }
    if (bestTc.hgvsp) {
      var decodedP = String(bestTc.hgvsp).replace(/%3D/gi, '=');
      var pp = _extractFromTitle(decodedP);
      if (pp.hgvsP) hgvsP = pp.hgvsP;
    }
    if (Array.isArray(bestTc.consequence_terms) && bestTc.consequence_terms.length) {
      consequence = bestTc.consequence_terms.slice(0, 2).map(function(c) {
        return String(c).replace(/_/g, ' ');
      }).join(', ');
    }
  }

  var rsid = '';
  var colocated = Array.isArray(item.colocated_variants) ? item.colocated_variants : [];
  for (var j = 0; j < colocated.length; j++) {
    var cv = colocated[j];
    if (cv && /^rs\d+$/i.test(str(cv.id))) {
      rsid = str(cv.id).toLowerCase();
      break;
    }
  }

  return {
    source: 'Ensembl VEP',
    variationId: '',
    accession: '',
    title: [transcript && gene ? (transcript + '(' + gene + ')') : (transcript || gene), hgvsC].filter(Boolean).join(':'),
    gene: gene,
    transcript: transcript,
    hgvsC: hgvsC,
    hgvsP: hgvsP,
    classificationRaw: '',
    classificationCode: '',
    reviewStatus: '',
    stars: 0,
    lastEvaluated: '',
    conditions: [],
    consequence: consequence,
    grch38: grch38,
    grch37: null,
    rsid: rsid,
    gnomadAf: null,
    gnomadSource: '',
    caddPhred: bestTc ? _firstNum(bestTc.cadd_phred) : null,
    revelScore: null,
    alphaMissenseScore: null,
    alphaMissenseClass: '',
    siftPred: _vepSift(bestTc && bestTc.sift_prediction),
    polyphenPred: _vepPolyphen(bestTc && bestTc.polyphen_prediction),
    vcf: vcf
  };
};

var _vepSift = function(pred) {
  var s = str(pred).toLowerCase();
  if (s.indexOf('deleterious') === 0) return 'Damaging';
  if (s.indexOf('tolerated') === 0) return 'Tolerated';
  return '';
};

var _vepPolyphen = function(pred) {
  var s = str(pred).toLowerCase();
  if (s === 'probably_damaging') return 'Prob. damaging';
  if (s === 'possibly_damaging') return 'Poss. damaging';
  if (s === 'benign') return 'Benign';
  return '';
};

var _buildEnsemblHgvsCandidates = function(gene, variant, protein, comment, transcript, existingTranscript) {
  var parsed = _parseQueryHgvs(gene, variant, protein, comment, transcript);
  var g = parsed.gene;
  var userTx = parsed.transcript;
  var tx = userTx || existingTranscript;
  var c = parsed.hgvsC;
  var p = parsed.hgvsP;
  var candidates = [];

  var add = function(s) {
    if (s && candidates.indexOf(s) === -1) candidates.push(s);
  };

  var rawV = str(variant).replace(/\s+/g, '');
  if (/^(?:(?:NM_|NR_|XM_|XR_|ENST|NC_|NG_)[0-9.]+|chr[0-9XYM]+):[cgmnrp]\./i.test(rawV)) {
    var baseV = rawV.replace(/\(p\.[^)]*\)$/i, '');
    add(baseV);
    add(_stripDelDupBases(baseV));
  }

  if (c) {
    var cStripped = _stripDelDupBases(c);
    if (tx) {
      add(tx + ':' + c);
      if (cStripped !== c) add(tx + ':' + cStripped);
      var txUnver = _txBase(tx);
      if (txUnver && txUnver !== tx.toUpperCase()) {
        add(txUnver + ':' + c);
        if (cStripped !== c) add(txUnver + ':' + cStripped);
      }
    }
    // Only fall back to gene:c. when the user did NOT specify a transcript (otherwise gene:c.
    // would silently evaluate the c. position on MANE Select instead of the user's transcript)
    if (g && !userTx) {
      add(g + ':' + c);
      if (cStripped !== c) add(g + ':' + cStripped);
    }
  }

  if (p && /^p\./i.test(p)) {
    if (tx) {
      add(tx + ':' + p);
      if (/\*$/.test(p)) add(tx + ':' + p.replace(/\*$/, 'Ter'));
    } else if (g) {
      add(g + ':' + p);
      if (/\*$/.test(p)) add(g + ':' + p.replace(/\*$/, 'Ter'));
    }
  }

  return { candidates: candidates, parsed: parsed };
};

var _resolveViaEnsemblVep = function(fetchImpl, gene, variant, protein, comment, transcript, existingRecord) {
  var built = _buildEnsemblHgvsCandidates(
    gene,
    variant,
    protein,
    comment,
    transcript,
    existingRecord && existingRecord.transcript
  );
  var candidates = built.candidates;
  if (!candidates.length) return Promise.resolve(null);

  var tryIdx = function(idx) {
    if (idx >= candidates.length) return Promise.resolve(null);
    var url = 'https://rest.ensembl.org/vep/human/hgvs/' + encodeURIComponent(candidates[idx]) +
      '?content-type=application/json&vcf_string=1&mane=1&hgvs=1&CADD=1';
    return _fetchJson(fetchImpl, url, 12000).then(function(data) {
      var rec = parseEnsemblVepResult(data, gene, built.parsed.hgvsC, built.parsed.hgvsP);
      return rec || tryIdx(idx + 1);
    }, function() {
      return tryIdx(idx + 1);
    });
  };

  return tryIdx(0);
};

var _queryMyVariantByVcf38 = function(fetchImpl, vcf) {
  if (!vcf || vcf.assembly !== 'GRCh38' || !vcf.chr || !vcf.pos || !vcf.ref || !vcf.alt) {
    return Promise.resolve(null);
  }
  if (vcf.ref.length === 1 && vcf.alt.length === 1) {
    var hgvsG = 'chr' + vcf.chr + ':g.' + vcf.pos + vcf.ref + '>' + vcf.alt;
    var directUrl = 'https://myvariant.info/v1/variant/' + encodeURIComponent(hgvsG) +
      '?assembly=hg38&fields=' + _MYVARIANT_FIELDS;
    return _fetchJson(fetchImpl, directUrl, 6000).then(function(doc) {
      return (doc && typeof doc === 'object' && !doc.notfound) ? doc : null;
    }, function() {
      return null;
    });
  }
  var q = encodeURIComponent(
    'chrom:' + vcf.chr + ' AND vcf.position:' + vcf.pos + ' AND vcf.ref:' + vcf.ref + ' AND vcf.alt:' + vcf.alt
  );
  var queryUrl = 'https://myvariant.info/v1/query?assembly=hg38&size=1&fields=' + _MYVARIANT_FIELDS + '&q=' + q;
  return _fetchJson(fetchImpl, queryUrl, 6000).then(function(data) {
    var hits = (data && Array.isArray(data.hits)) ? data.hits : [];
    return hits.length ? hits[0] : null;
  }, function() {
    return null;
  });
};

var _mergeVepIntoRecord = function(existing, vepRec) {
  if (!vepRec) return existing;
  if (!existing) return vepRec;
  var out = Object.assign({}, existing);
  if (!out.vcf && vepRec.vcf) out.vcf = vepRec.vcf;
  if (!out.grch38 && vepRec.grch38) out.grch38 = vepRec.grch38;
  if (!out.transcript && vepRec.transcript) out.transcript = vepRec.transcript;
  if (!out.hgvsC && vepRec.hgvsC) out.hgvsC = vepRec.hgvsC;
  if (!out.hgvsP && vepRec.hgvsP) out.hgvsP = vepRec.hgvsP;
  if (!out.consequence && vepRec.consequence) out.consequence = vepRec.consequence;
  if (!out.rsid && vepRec.rsid) out.rsid = vepRec.rsid;
  if ((out.caddPhred === null || out.caddPhred === undefined) && typeof vepRec.caddPhred === 'number') out.caddPhred = vepRec.caddPhred;
  if (!out.siftPred && vepRec.siftPred) out.siftPred = vepRec.siftPred;
  if (!out.polyphenPred && vepRec.polyphenPred) out.polyphenPred = vepRec.polyphenPred;
  return out;
};

/**
 * Looks up a genetic variant in ClinVar + MyVariant.info, falling back to Ensembl VEP HGVS
 * resolution (+ MyVariant hg38 coordinate enrichment) when the variant is absent from ClinVar
 * so full variant-level links to Franklin, UCSC, and gnomAD are still produced.
 * Never rejects; resolves to { found: Boolean, record: Object|null, links: Object, error: String }.
 *
 * @param {Object} query { gene, transcript, variant, protein, comment }
 * @param {Function} [fetchImpl] optional custom fetch for testing
 */
var lookupVariant = function(query, fetchImpl) {
  var q = query || {};
  var gene = str(q.gene).toUpperCase();
  var transcript = str(q.transcript);
  var variant = str(q.variant);
  var protein = str(q.protein);
  var comment = str(q.comment);
  var links = buildExternalLinks(null, q);

  if (!variant && !protein) {
    return Promise.resolve({ found: false, record: null, links: links, error: '' });
  }

  var cacheKey = [gene, _normVar(transcript), _normVar(variant), _normVar(protein), _normVar(comment)].join('|');
  if (!fetchImpl && _cache[cacheKey]) {
    return Promise.resolve(_cache[cacheKey]);
  }

  var fn = fetchImpl || (typeof fetch === 'function' ? fetch.bind(window) : null);
  if (!fn) {
    return Promise.resolve({ found: false, record: null, links: links, error: 'offline' });
  }

  var hadError = false;
  var parsedQuery = _parseQueryHgvs(gene, variant, protein, comment, transcript);

  // Stage 1 (parallel): ClinVar E-utilities + fast MyVariant.info hg38 (dbNSFP/SnpEff for every coding SNV)
  var cvPromise = _searchClinVar(fn, gene, variant, protein, transcript).catch(function() {
    hadError = true;
    return null;
  });
  var fastPromise = _queryMyVariantFastHg38(fn, gene, variant, protein, comment, transcript).catch(function() {
    return null;
  });
  // MyVariant.info can take several seconds on a cold (uncached) query; when ClinVar has already found
  // the variant, the quick hg19 lookup by ClinVar ID gives the same scores, so stop waiting after 1.2 s
  var fastOrGiveUp = cvPromise.then(function(cvRecord) {
    if (!cvRecord) return fastPromise;
    return Promise.race([
      fastPromise,
      new Promise(function(resolve) { setTimeout(function() { resolve(null); }, 1200); })
    ]);
  });

  return Promise.all([cvPromise, fastOrGiveUp]).then(function(stage1) {
    var cvRecord = stage1[0];
    var fastHit = stage1[1];

    // Discard a fast hit that clearly describes another variant than the ClinVar record
    var sameAsClinVar = function(hit) {
      if (!hit || !cvRecord) return hit;
      var fastCvId = hit.clinvar && hit.clinvar.variant_id ? String(hit.clinvar.variant_id) : '';
      var fastPos = hit.vcf ? String(hit.vcf.position) : '';
      var cvPos38 = (cvRecord.vcf && cvRecord.vcf.assembly === 'GRCh38' && cvRecord.vcf.pos) ||
        (cvRecord.grch38 && cvRecord.grch38.start) || '';
      if ((fastCvId && cvRecord.variationId && fastCvId !== cvRecord.variationId) ||
          (cvPos38 && fastPos && Math.abs(parseInt(fastPos, 10) - parseInt(cvPos38, 10)) > 10)) {
        return null;
      }
      return hit;
    };
    var hasScores = function(hit) {
      return !!(hit && (hit.dbnsfp || hit.cadd));
    };
    fastHit = sameAsClinVar(fastHit);

    // When an unversioned/older non-MANE transcript missed ClinVar esearch directly, MyVariant hg38
    // may still carry the exact clinvar.variant_id for that transcript's genomic variant
    var cvFillPromise = (!cvRecord && !hadError && fastHit && fastHit.clinvar && fastHit.clinvar.variant_id)
      ? _fetchClinVarById(fn, fastHit.clinvar.variant_id, gene).catch(function() { return null; })
      : Promise.resolve(cvRecord);

    return cvFillPromise.then(function(resolvedCv) {
      cvRecord = resolvedCv;
      var mvPromise;
      if (fastHit) {
        if (hadError && !cvRecord && !fastHit.clinvar) {
          mvPromise = _queryMyVariant(fn, null, gene, variant, transcript).catch(function() { return null; }).then(function(cvCopy) {
            return (cvCopy && cvCopy.clinvar) ? Object.assign({}, fastHit, { clinvar: cvCopy.clinvar }) : fastHit;
          });
        } else {
          mvPromise = Promise.resolve(fastHit);
        }
      } else if (cvRecord) {
        mvPromise = _queryMyVariant(fn, cvRecord, gene, variant, transcript).catch(function() { return null; }).then(function(hit) {
          if (hasScores(hit)) return hit;
          // Not (yet) in MyVariant's ClinVar copy: keep waiting for the hg38 query
          return fastPromise.then(function(late) {
            return sameAsClinVar(late) || hit;
          });
        });
      } else if (hadError) {
        // ClinVar unreachable: try MyVariant.info's ClinVar copy
        mvPromise = _queryMyVariant(fn, null, gene, variant, transcript).catch(function() { return null; });
      } else {
        mvPromise = Promise.resolve(null);
      }

      return mvPromise.then(function(mvHit) {
        var merged = mvHit ? mergeMyVariantData(cvRecord, mvHit, gene, parsedQuery) : cvRecord;
        if (merged && merged.vcf) {
          return merged;
        }
        // Stage 2 (novel indels, Ensembl ENST transcripts, or retired RefSeq versions): Ensembl VEP HGVS resolution
        return _resolveViaEnsemblVep(fn, gene, variant, protein, comment, transcript, merged).then(function(vepRec) {
          if (!vepRec) return merged;
          // If the user queried an ENST or unversioned/older non-MANE transcript and VEP mapped it to
          // MANE Select (vepRec.transcript + vepRec.hgvsC), check ClinVar using that MANE HGVS too
          var vepCvPromise = (!merged && !hadError && parsedQuery.transcript && vepRec.transcript && vepRec.hgvsC)
            ? _searchClinVar(fn, vepRec.gene || gene, vepRec.hgvsC, '', vepRec.transcript).catch(function() { return null; })
            : Promise.resolve(null);
          var mv38Promise = (!merged && vepRec.vcf)
            ? _queryMyVariantByVcf38(fn, vepRec.vcf)
            : Promise.resolve(null);
          return Promise.all([vepCvPromise, mv38Promise]).then(function(stage2) {
            var vepCv = stage2[0];
            var mv38Hit = stage2[1];
            if (vepCv && vepCv.grch38 && vepRec.grch38 &&
                Math.abs(parseInt(vepCv.grch38.start, 10) - parseInt(vepRec.grch38.start, 10)) > 15) {
              vepCv = null;
            }
            var base = _mergeVepIntoRecord(merged || vepCv, vepRec);
            return mv38Hit ? mergeMyVariantData(base, mv38Hit, gene, parsedQuery) : base;
          });
        });
      });
    }).then(function(rec) {
      // CADD missing from the hg38 hit (e.g. synonymous SNVs without dbNSFP): hg19 index
      var isSnv = rec && rec.vcf && rec.vcf.ref.length === 1 && rec.vcf.alt.length === 1;
      if (rec && rec.caddPhred === null && isSnv) {
        return _fetchHg19Cadd(fn, rec.gene || gene, rec.hgvsC || parsedQuery.hgvsC, rec.rsid, rec.variationId).then(function(cadd) {
          if (cadd === null) return rec;
          return Object.assign({}, rec, { caddPhred: cadd });
        });
      }
      return rec;
    }).then(function(finalRecord) {
      var result = {
        found: !!finalRecord,
        record: finalRecord,
        links: buildExternalLinks(finalRecord, q),
        error: (!finalRecord && hadError) ? 'network' : ''
      };
      var transientClinVarMiss = hadError && finalRecord && !finalRecord.variationId;
      if (!fetchImpl && !transientClinVarMiss && (result.found || !result.error)) {
        _cache[cacheKey] = result;
      }
      return result;
    });
  });
};

var clearVariantLookupCache = function() {
  _cache = {};
};

export {
  lookupVariant,
  mapClinVarToClassification,
  reviewStatusToStars,
  formatAlleleFrequency,
  parseClinVarSummary,
  parseEnsemblVepResult,
  mergeMyVariantData,
  buildExternalLinks,
  spdiToVcf38,
  clearVariantLookupCache
};
