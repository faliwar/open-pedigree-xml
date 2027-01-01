import { translate } from 'pedigree/i18n';
import {
  lookupVariant,
  formatAlleleFrequency
} from 'pedigree/model/variantLookup';
import {
  lookupIscn,
  checkChromosomalSexDiscordance,
  formatSexDiscordanceWarning
} from 'pedigree/model/iscnLookup';
import { ZYGOSITIES, REPEAT_LOCI, classificationInfo } from 'pedigree/model/clinicalData';

/**
 * Floating card showing genetic variant / array / CNV / repeat expansion annotations and direct links to
 * ClinVar, gnomAD, UCSC, Franklin, DECIPHER, ClinGen, and GeneReviews.
 */

var _activeCard = null;
var _cleanupFns = [];
var _requestSeq = 0;

var closeVariantInfoCard = function() {
  _requestSeq++;
  _cleanupFns.forEach(function(fn) {
    try { fn(); } catch (e) {}
  });
  _cleanupFns = [];
  if (_activeCard && _activeCard.parentNode) {
    _activeCard.parentNode.removeChild(_activeCard);
  }
  _activeCard = null;
};

var _starsHtml = function(stars) {
  var out = '';
  for (var i = 0; i < 4; i++) {
    out += i < stars ? '&#9733;' : '&#9734;';
  }
  return out;
};

var _zygosityLabel = function(code) {
  if (!code) return '';
  for (var i = 0; i < ZYGOSITIES.length; i++) {
    if (ZYGOSITIES[i].code === code) return translate(ZYGOSITIES[i].label);
  }
  return code;
};

var _badgeTone = function(code, raw) {
  if (code === 'P' || code === 'LP' || code === 'POS' || code === 'BAL' || code === 'PRE') return 'positive';
  if (code === 'VUS' || code === 'INT') return 'vus';
  if (code === 'LB' || code === 'B' || code === 'NEG') return 'negative';
  if (raw && /conflicting/i.test(raw)) return 'vus';
  return 'neutral';
};

var _parseCnvCoordinates = function(region) {
  var s = String(region || '').trim();
  if (!s) return null;
  var asm = /grch37|hg19/i.test(s) ? 'hg19' : 'hg38';
  // chr22:18912231-21465672 or 22:18912231_21465672
  var mChr = /(?:^|\b)(?:chr)?([0-9]{1,2}|[XYM])\s*:\s*([\d,]+)\s*[-_]\s*([\d,]+)/i.exec(s);
  if (mChr) {
    return {
      chr: mChr[1].toUpperCase(),
      start: mChr[2].replace(/,/g, ''),
      end: mChr[3].replace(/,/g, ''),
      band: '',
      assembly: asm
    };
  }
  // ISCN array: 22q11.21(18912231_21465672)
  var mIscn = /\b([0-9]{1,2}|[XY])([pq][0-9.]+(?:-[0-9XY]*[pq][0-9.]+|[pq][0-9.]+)?)\s*\(\s*([\d,]+)\s*[-_]\s*([\d,]+)\s*\)/i.exec(s);
  if (mIscn) {
    return {
      chr: mIscn[1].toUpperCase(),
      start: mIscn[3].replace(/,/g, ''),
      end: mIscn[4].replace(/,/g, ''),
      band: mIscn[1].toUpperCase() + mIscn[2],
      assembly: asm
    };
  }
  var mBand = /\b((?:1\d|2[0-2]|[1-9]|[XY])[pq]\d+(?:\.\d+)?(?:-[pq]?\d+(?:\.\d+)?)?)\b/i.exec(s);
  return mBand ? { chr: '', start: '', end: '', band: mBand[1], assembly: asm } : null;
};

var canShowTestInfoCard = function(test) {
  if (!test) return false;
  var tt = (test.testType || '').toLowerCase();
  var code = test.classification || '';
  if (code === 'DECLINED') return false;
  if (tt === 'cytogenetics') {
    var v = String(test.variant || '').trim();
    if (!v) return false;
    if (code === 'NEG' && /^46\s*,\s*(?:XX|XY)$/i.test(v)) return false;
    return true;
  }
  return !!(String(test.variant || '').trim() || String(test.protein || '').trim()) && code !== 'NEG';
};

var _positionCard = function(card, anchorEl) {
  if (window.innerWidth <= 640) {
    // phones: a sheet at the bottom of the screen. The on-screen keyboard (open while the variant
    // was being typed) would cover it, so it is closed first.
    card.addClassName('is-mobile');
    var active = document.activeElement;
    if (active && active !== document.body && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName) && active.blur) {
      active.blur();
    }
    return;
  }
  var rect = anchorEl && anchorEl.getBoundingClientRect ? anchorEl.getBoundingClientRect() : null;
  var cardW = Math.min(390, window.innerWidth - 24);
  card.setStyle({ width: cardW + 'px' });
  var cardH = card.offsetHeight || 320;
  var left, top;
  if (rect) {
    left = rect.right + 10;
    if (left + cardW > window.innerWidth - 12) {
      left = rect.left - cardW - 10;
    }
    if (left < 12) {
      left = Math.max(12, Math.min(window.innerWidth - cardW - 12, rect.left));
    }
    top = rect.top - 12;
    if (top + cardH > window.innerHeight - 12) {
      top = Math.max(12, window.innerHeight - cardH - 12);
    }
    if (top < 12) top = 12;
  } else {
    left = Math.max(12, Math.round((window.innerWidth - cardW) / 2));
    top = Math.max(24, Math.round((window.innerHeight - cardH) / 3));
  }
  card.setStyle({ left: Math.round(left) + 'px', top: Math.round(top) + 'px' });
};

/**
 * Opens the variant information card anchored near `anchorEl`.
 *
 * @param {Object} test { gene, variant, protein, classification, zygosity, lab, date, comment }
 * @param {HTMLElement} [anchorEl]
 * @param {Object} [options] { onApply: function(record) }
 */
var showVariantInfoCard = function(test, anchorEl, options) {
  closeVariantInfoCard();
  options = options || {};
  test = test || {};

  var seq = ++_requestSeq;
  var tt = (test.testType || '').toLowerCase();
  var isCnvMode = (tt === 'cytogenetics');
  var isRepeatMode = false;
  var isSeqMode = !isCnvMode && !isRepeatMode;
  var gene = (test.gene || '').trim().toUpperCase();
  var variant = (test.variant || '').trim();
  var protein = (test.protein || '').trim();
  var titleMain = [gene, variant || protein].filter(Boolean).join(' ') || translate('Genetic variant');
  if (isCnvMode) {
    titleMain = [gene, variant].filter(Boolean).join(' ') || translate('Cytogenetics / Microarray (ISCN)');
  } else if (isRepeatMode) {
    var motifStr = protein ? '(' + protein + ')' : '';
    titleMain = [gene, motifStr, variant].filter(Boolean).join(' ') || translate(tt === 'southern' ? 'Southern blot' : 'Repeat expansion (STR / RP-PCR)');
  }

  var card = new Element('div', {
    'class': 'variant-info-card', 'data-no-translate': '1',
    'role': 'dialog',
    'aria-label': titleMain
  });

  // Header
  var header = new Element('div', { 'class': 'variant-card-header' });
  var titleWrap = new Element('div', { 'class': 'variant-card-title-wrap' });
  var titleEl = new Element('div', { 'class': 'variant-card-title' }).update(titleMain.escapeHTML());
  var subtitleEl = new Element('div', { 'class': 'variant-card-subtitle' });
  if (isSeqMode && variant && protein) {
    subtitleEl.update(protein.escapeHTML());
  }
  titleWrap.insert(titleEl).insert(subtitleEl);
  var closeBtn = new Element('button', {
    'type': 'button',
    'class': 'variant-card-close',
    'title': translate('Close'),
    'aria-label': translate('Close')
  }).update('&times;');
  closeBtn.observe('click', function(e) {
    e.stop();
    closeVariantInfoCard();
  });
  header.insert(titleWrap).insert(closeBtn);
  card.insert(header);

  var body = new Element('div', { 'class': 'variant-card-body' });
  if (isSeqMode || isCnvMode) {
    body.insert(new Element('div', { 'class': 'variant-card-loading' })
      .insert(new Element('span', { 'class': 'variant-card-spinner' }))
      .insert(new Element('span').update(translate(isCnvMode ? 'Looking up ISCN, ClinGen & UCSC…' : 'Looking up ClinVar & MyVariant.info…'))));
  }
  card.insert(body);

  var footer = new Element('div', { 'class': 'variant-card-footer' });
  card.insert(footer);

  document.body.appendChild(card);
  _activeCard = card;
  _positionCard(card, anchorEl);

  // Dismiss on Esc or outside click
  var onKey = function(e) {
    if (e.key === 'Escape' || e.keyCode === 27) {
      if (e.stopPropagation) e.stopPropagation();
      closeVariantInfoCard();
    }
  };
  var onOutside = function(e) {
    if (!card.contains(e.target) && !(anchorEl && anchorEl.contains && anchorEl.contains(e.target))) {
      closeVariantInfoCard();
    }
  };
  var bindTimer = setTimeout(function() {
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('mousedown', onOutside, true);
    document.addEventListener('touchstart', onOutside, true);
  }, 0);
  _cleanupFns.push(function() {
    clearTimeout(bindTimer);
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('mousedown', onOutside, true);
    document.removeEventListener('touchstart', onOutside, true);
  });

  var renderLinkList = function(linkList) {
    footer.update('');
    linkList.forEach(function(item) {
      if (!item || !item.url) return;
      var a = new Element('a', {
        'href': item.url,
        'target': '_blank',
        'rel': 'noopener noreferrer',
        'class': 'variant-card-link'
      }).update(item.label.escapeHTML() + ' &#8599;');
      footer.insert(a);
    });
  };

  var renderLinks = function(links) {
    renderLinkList([
      { label: 'ClinVar', url: links.clinvar },
      { label: 'gnomAD', url: links.gnomad },
      { label: 'UCSC', url: links.ucsc },
      { label: 'Franklin', url: links.franklin }
    ]);
  };

  var renderLocalSummary = function(container) {
    var bits = [];
    if (test.classification) {
      var cInfo = classificationInfo(test.classification);
      bits.push(translate('Recorded:') + ' ' + translate(cInfo.label));
    }
    if (test.method) bits.push(test.method);
    var zyg = _zygosityLabel(test.zygosity);
    if (zyg && zyg !== '—') bits.push(zyg);
    if (test.lab) bits.push(test.lab);
    if (test.date) bits.push(test.date);
    if (bits.length) {
      container.insert(new Element('div', { 'class': 'variant-card-local' }).update(bits.join(' · ').escapeHTML()));
    }
  };

  if (isCnvMode) {
    lookupIscn({ variant: variant, protein: protein, method: test.method, classification: test.classification }).then(function(res) {
      if (seq !== _requestSeq || _activeCard !== card) return;
      body.update('');
      if (res.links && res.links.length) {
        renderLinkList(res.links);
      }

      if (options.gender || options.sexAtBirth) {
        var sexMismatch = checkChromosomalSexDiscordance(variant, options.gender, options.sexAtBirth);
        if (sexMismatch) {
          body.insert(new Element('div', { 'class': 'clinical-sex-warning is-in-card' })
            .update('&#9888; ' + formatSexDiscordanceWarning(sexMismatch, translate).escapeHTML()));
        }
      }

      var rec = res.record;
      if (!res.found || !rec) {
        var emptyMsg = res.error === 'network' || res.error === 'offline'
          ? translate('Could not reach ClinGen / UCSC. Check your internet connection or use the links below.')
          : translate('Unrecognized ISCN region. Use the external links below to search ClinGen or DECIPHER.');
        body.insert(new Element('div', { 'class': 'variant-card-empty' }).update(emptyMsg.escapeHTML()));
        renderLocalSummary(body);
        _positionCard(card, anchorEl);
        return;
      }

      if (rec.title && rec.title !== variant) {
        subtitleEl.update(translate(rec.title).escapeHTML());
      }

      var effCode = rec.suggestedClassification || test.classification || '';
      var cnvTone = _badgeTone(effCode, '');
      var bannerLabel = rec.classificationLabel
        ? translate(rec.classificationLabel)
        : translate(classificationInfo(effCode).label);
      var cnvBanner = new Element('div', { 'class': 'variant-card-banner is-' + cnvTone });
      cnvBanner.insert(new Element('div', { 'class': 'variant-card-banner-top' })
        .insert(new Element('span', { 'class': 'variant-card-class' }).update(bannerLabel.escapeHTML())));
      body.insert(cnvBanner);

      var cnvGrid = new Element('dl', { 'class': 'variant-card-grid' });
      var addCnvRow = function(lbl, htmlVal) {
        if (!htmlVal) return;
        cnvGrid.insert(new Element('dt').update(translate(lbl).escapeHTML()));
        cnvGrid.insert(new Element('dd').update(htmlVal));
      };

      if (rec.coordLabel) {
        var coordStr = rec.coordLabel.escapeHTML() + (rec.sizeLabel ? ' · <strong>' + rec.sizeLabel.escapeHTML() + '</strong>' : '');
        addCnvRow('Coordinates', coordStr);
      } else if (protein || test.zygosity) {
        addCnvRow('Size / state', [protein, test.zygosity].filter(Boolean).join(' · ').escapeHTML());
      }

      if (rec.recurrentRegions && rec.recurrentRegions.length) {
        var regHtml = rec.recurrentRegions.map(function(r) {
          var chipCls = r.score === '3' ? 'is-high' : (r.score === '2' ? 'is-mid' : 'is-neutral');
          var badge = '<span class="variant-score ' + chipCls + '">' + r.mode.escapeHTML() + '=' + r.score.escapeHTML() + ' (' + r.overlapPct + '%)</span>';
          var link = r.url
            ? '<a href="' + r.url.escapeHTML() + '" target="_blank" rel="noopener noreferrer">' + r.name.escapeHTML() + ' &#8599;</a>'
            : r.name.escapeHTML();
          return badge + ' ' + link;
        }).join('<br>');
        addCnvRow('ClinGen region', regHtml);
      }

      if (rec.dosageGenes && rec.dosageGenes.length) {
        var geneChips = rec.dosageGenes.map(function(g) {
          var cls = g.score === '3' ? 'is-high' : (g.score === '2' ? 'is-mid' : 'is-neutral');
          var lbl = g.score === '30' ? 'AR' : (g.mode + '=' + g.score);
          return '<span class="variant-score ' + cls + '">' + g.symbol.escapeHTML() + ' ' + lbl.escapeHTML() + '</span>';
        }).join(' ');
        addCnvRow('Dosage genes', geneChips);
      }

      if (typeof rec.codingGeneCount === 'number') {
        var sampleStr = rec.codingGenesSample && rec.codingGenesSample.length
          ? ' (' + rec.codingGenesSample.slice(0, 6).join(', ').escapeHTML() + (rec.codingGeneCount > 6 ? ', …' : '') + ')'
          : '';
        addCnvRow('Coding genes', String(rec.codingGeneCount) + sampleStr);
      }

      if (rec.clinicalNote) {
        addCnvRow('Clinical note', translate(rec.clinicalNote).escapeHTML());
      }

      if (cnvGrid.childNodes.length) body.insert(cnvGrid);

      if (typeof options.onApply === 'function' && (rec.suggestedClassification || rec.sizeLabel)) {
        var applyWrap = new Element('div', { 'class': 'variant-card-actions' });
        var applyBtn = new Element('button', {
          'type': 'button',
          'class': 'variant-card-apply'
        }).update(translate('Apply ISCN data to test'));
        applyBtn.observe('click', function(e) {
          e.stop();
          options.onApply(rec);
          closeVariantInfoCard();
        });
        applyWrap.insert(applyBtn);
        body.insert(applyWrap);
      }

      renderLocalSummary(body);
      _positionCard(card, anchorEl);
    });
    return;
  }

  if (isRepeatMode) {
    var locus = REPEAT_LOCI[gene] || null;
    if (locus && locus.disorder) {
      subtitleEl.update(translate(locus.disorder).escapeHTML());
    }
    var rInfo = classificationInfo(test.classification);
    var rBanner = new Element('div', { 'class': 'variant-card-banner is-' + _badgeTone(rInfo.code, '') });
    rBanner.insert(new Element('div', { 'class': 'variant-card-banner-top' })
      .insert(new Element('span', { 'class': 'variant-card-class' }).update(translate(rInfo.label).escapeHTML())));
    body.insert(rBanner);

    var rGrid = new Element('dl', { 'class': 'variant-card-grid' });
    var addRepRow = function(lbl, val) {
      if (!val) return;
      rGrid.insert(new Element('dt').update(translate(lbl).escapeHTML()));
      rGrid.insert(new Element('dd').update(val.escapeHTML()));
    };
    addRepRow(tt === 'southern' ? 'Fragment / alleles' : 'Alleles (repeats)', variant ? (variant + (protein ? ' (' + protein + ')' : '')) : protein);
    if (locus && locus.hint) addRepRow('Reference ranges', locus.hint);
    if (rGrid.childNodes.length) body.insert(rGrid);
    renderLocalSummary(body);

    renderLinkList([
      { label: 'GeneReviews', url: 'https://www.ncbi.nlm.nih.gov/books/?term=' + encodeURIComponent(gene + ' GeneReviews') },
      { label: 'NCBI Gene', url: 'https://www.ncbi.nlm.nih.gov/gene/?term=' + encodeURIComponent(gene + '[sym] AND human[orgn]') },
      { label: 'gnomAD STR', url: 'https://gnomad.broadinstitute.org/short-tandem-repeats?dataset=gnomad_r4' },
      { label: 'ClinVar', url: 'https://www.ncbi.nlm.nih.gov/clinvar/?term=' + encodeURIComponent(gene + '[gene]') }
    ]);
    _positionCard(card, anchorEl);
    return;
  }

  var transcript = (test.transcript || '').trim();
  var comment = (test.comment || '').trim();
  lookupVariant({ gene: gene, transcript: transcript, variant: variant, protein: protein, comment: comment }).then(function(res) {
    if (seq !== _requestSeq || _activeCard !== card) return;
    body.update('');
    renderLinks(res.links);

    if (!res.found || !res.record) {
      var msg = res.error === 'network' || res.error === 'offline'
        ? translate('Could not reach ClinVar / MyVariant.info. Check your internet connection or use the links below.')
        : translate('Variant not found in ClinVar. Check the HGVS notation (e.g. c.68_69del) or search directly below.');
      body.insert(new Element('div', { 'class': 'variant-card-empty' }).update(msg.escapeHTML()));
      renderLocalSummary(body);
      _positionCard(card, anchorEl);
      return;
    }

    var rec = res.record;
    if (rec.transcript || rec.accession) {
      var subParts = [];
      if (rec.transcript) {
        var canonicalLabel = (rec.hgvsC && variant && rec.hgvsC.toLowerCase() !== variant.toLowerCase())
          ? (rec.transcript + ':' + rec.hgvsC)
          : rec.transcript;
        subParts.push(canonicalLabel);
      }
      if (rec.hgvsP && rec.hgvsP !== variant) subParts.push(rec.hgvsP);
      if (rec.accession) subParts.push(rec.accession);
      subtitleEl.update(subParts.join(' · ').escapeHTML());
    }

    // Classification banner
    var notInClinVar = !rec.variationId && !rec.classificationRaw;
    var tone = _badgeTone(rec.classificationCode, rec.classificationRaw);
    var banner = new Element('div', { 'class': 'variant-card-banner is-' + tone });
    var topRow = new Element('div', { 'class': 'variant-card-banner-top' });
    topRow.insert(new Element('span', { 'class': 'variant-card-class' }).update(
      (rec.classificationRaw || translate(notInClinVar ? 'Not found in ClinVar' : 'Unclassified')).escapeHTML()
    ));
    if (rec.reviewStatus || rec.stars > 0) {
      topRow.insert(new Element('span', {
        'class': 'variant-card-stars',
        'title': rec.reviewStatus || ''
      }).update(_starsHtml(rec.stars)));
    }
    banner.insert(topRow);
    var metaLine = [];
    if (rec.reviewStatus) metaLine.push(rec.reviewStatus);
    if (rec.lastEvaluated) metaLine.push(translate('Evaluated') + ': ' + rec.lastEvaluated);
    if (metaLine.length) {
      banner.insert(new Element('div', { 'class': 'variant-card-review' }).update(metaLine.join(' · ').escapeHTML()));
    }
    body.insert(banner);

    // Key-value metadata rows
    var grid = new Element('dl', { 'class': 'variant-card-grid' });
    var addRow = function(label, valueHtml) {
      if (!valueHtml) return;
      grid.insert(new Element('dt').update(translate(label).escapeHTML()));
      grid.insert(new Element('dd').update(valueHtml));
    };

    var consParts = [];
    if (rec.hgvsP) consParts.push(rec.hgvsP.escapeHTML());
    if (rec.consequence) consParts.push(rec.consequence.escapeHTML());
    if (consParts.length) addRow('Protein / effect', consParts.join(' · '));

    var locParts = [];
    if (rec.grch38 && rec.grch38.label) locParts.push(rec.grch38.label.escapeHTML() + ' (GRCh38)');
    if (rec.rsid) locParts.push(rec.rsid.escapeHTML());
    if (locParts.length) addRow('Position / dbSNP', locParts.join(' · '));

    if (rec.gnomadAf !== null && rec.gnomadAf !== undefined) {
      addRow('gnomAD AF', formatAlleleFrequency(rec.gnomadAf).escapeHTML());
    }

    // In-silico predictors
    var scores = [];
    if (typeof rec.revelScore === 'number' && isFinite(rec.revelScore)) {
      var revCls = rec.revelScore >= 0.773 ? 'is-high' : (rec.revelScore <= 0.29 ? 'is-low' : 'is-mid');
      scores.push('<span class="variant-score ' + revCls + '">REVEL ' + rec.revelScore.toFixed(2) + '</span>');
    }
    if (typeof rec.caddPhred === 'number' && isFinite(rec.caddPhred)) {
      var caddCls = rec.caddPhred >= 25 ? 'is-high' : (rec.caddPhred < 15 ? 'is-low' : 'is-mid');
      scores.push('<span class="variant-score ' + caddCls + '">CADD ' + rec.caddPhred.toFixed(1) + '</span>');
    }
    if (typeof rec.alphaMissenseScore === 'number' && isFinite(rec.alphaMissenseScore)) {
      var amCls = rec.alphaMissenseScore >= 0.564 ? 'is-high' : (rec.alphaMissenseScore <= 0.34 ? 'is-low' : 'is-mid');
      scores.push('<span class="variant-score ' + amCls + '">AlphaMissense ' + rec.alphaMissenseScore.toFixed(2) + '</span>');
    }
    if (rec.siftPred) {
      var siftCls = rec.siftPred === 'Damaging' ? 'is-high' : 'is-low';
      scores.push('<span class="variant-score ' + siftCls + '">SIFT ' + translate(rec.siftPred).escapeHTML() + '</span>');
    }
    if (rec.polyphenPred) {
      var ppCls = rec.polyphenPred === 'Prob. damaging' ? 'is-high' : (rec.polyphenPred === 'Benign' ? 'is-low' : 'is-mid');
      scores.push('<span class="variant-score ' + ppCls + '">PolyPhen-2 ' + translate(rec.polyphenPred).escapeHTML() + '</span>');
    }
    if (!scores.length && rec.vcf && rec.vcf.ref && rec.vcf.alt && rec.vcf.ref.length !== rec.vcf.alt.length) {
      scores.push('<span class="variant-score is-neutral">' + translate('SNV-only predictors (indel)').escapeHTML() + '</span>');
    }
    if (scores.length) {
      addRow('In silico', scores.join(' '));
    }

    if (rec.conditions && rec.conditions.length) {
      var shown = rec.conditions.slice(0, 3).map(function(c) { return c.escapeHTML(); }).join('; ');
      if (rec.conditions.length > 3) shown += ' (+' + (rec.conditions.length - 3) + ')';
      addRow('Conditions', shown);
    }

    if (grid.childNodes.length) {
      body.insert(grid);
    }

    // Optional "Apply to test" button when opened from the clinical editor dialog
    if (typeof options.onApply === 'function' && (rec.classificationCode || rec.hgvsP || rec.hgvsC)) {
      var applyWrap = new Element('div', { 'class': 'variant-card-actions' });
      var applyBtn = new Element('button', {
        'type': 'button',
        'class': 'variant-card-apply'
      }).update(translate(notInClinVar ? 'Apply HGVS data to test' : 'Apply ClinVar data to test'));
      applyBtn.observe('click', function(e) {
        e.stop();
        options.onApply(rec);
        closeVariantInfoCard();
      });
      applyWrap.insert(applyBtn);
      body.insert(applyWrap);
    }

    renderLocalSummary(body);
    _positionCard(card, anchorEl);
  });
};

export { showVariantInfoCard, closeVariantInfoCard, canShowTestInfoCard };
