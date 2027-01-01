import Disorder from 'pedigree/disorder';
import { translate, translateChoice, getLanguage } from 'pedigree/i18n';
import { attachGeneSearch } from 'pedigree/view/geneSearch';
import {
  CLASSIFICATIONS, ZYGOSITIES,
  HETEROPLASMY_SUGGESTIONS, CYTOGENETICS_STATE_SUGGESTIONS, METHOD_SUGGESTIONS, splitTranscriptVariant,
  TEST_TYPES, STR_LOCUS_TO_GENE, CONTRALATERAL_FIELD, DIAGNOSIS_TYPES,
  classificationsForTestType, isMitochondrialTest, isNonEmptyTest,
  normalizeTest, normalizeTests, normalizeDetail, normalizeDetails,
  suggestedFields, isCancer, clone, classificationInfo, extractStrAlleles
} from 'pedigree/model/clinicalData';
import { describeKinship, relationshipName, isRealPerson } from 'pedigree/model/kinship';
import { computeStandardNumbering } from 'pedigree/model/nomenclature';
import { showVariantInfoCard, closeVariantInfoCard } from 'pedigree/view/variantInfoCard';
import { checkChromosomalSexDiscordance, formatSexDiscordanceWarning } from 'pedigree/model/iscnLookup';
import { parseGeneticText } from 'pedigree/model/geneticTextParser';

var _datalistSeq = 0;

/**
 * Editor for a person's genetic/cytogenetic test results and diagnosis details (including cancer
 * details such as laterality, histology, receptors, grade and stage). Changes are applied as a
 * single property change, so they can be undone in one step and show up in the history.
 *
 * @class ClinicalDetailsDialog
 */
var ClinicalDetailsDialog = Class.create({

  initialize: function() {
    this.dialog = null;
    this._node = null;
  },

  show: function(node) {
    var _this = this;
    if (!node || !node.getGeneticTests) {
      return;
    }
    if (this.dialog) {
      this.hide();
    }
    this._node = node;
    this._tests = node.getGeneticTests();
    this._details = node.getDisorderDetails();
    this._disorders = (node.getDisorders() || []).filter(function(d) { return d !== 'affected'; });

    var content = new Element('div', { 'class': 'clinical-dialog-content', 'data-no-translate': '1' });
    var who = node.getName ? node.getName() : '';
    if (who) {
      content.insert(new Element('p', { 'class': 'clinical-who' }).update(who.escapeHTML()));
    }

    // ---------------------------------------------------------------- genetic tests
    var testsSection = new Element('section', { 'class': 'clinical-section' });
    testsSection.insert(new Element('h3').update(translate('Genetic test results')));
    var testsList = new Element('div', { 'class': 'clinical-tests' });
    testsSection.insert(testsList);
    var addTestBtn = new Element('button', { 'type': 'button', 'class': 'clinical-add' }).update('+ ' + translate('Add test result'));
    // results written as text (lab report, medical record): split into the fields
    var pasteBtn = new Element('button', { 'type': 'button', 'class': 'clinical-add clinical-paste-toggle',
      'title': translate('Paste the result as written in the report or medical record: gene, variant, zygosity and classification are filled in') })
      .update('&#128203; ' + translate('From text'));
    var addRow = new Element('div', { 'class': 'clinical-add-row' }).insert(addTestBtn).insert(pasteBtn);
    var pasteBox = new Element('div', { 'class': 'clinical-paste' });
    var pasteText = new Element('textarea', { 'class': 'clinical-input clinical-paste-text', 'rows': 3,
      'placeholder': translate('Paste report text: SNV (BRCA1 c.68_69del), mtDNA (MT-TL1 m.3243A>G 65%), karyotype (47,XY,+21), array (arr 22q11.21x1) or repeat (FMR1 29/85 CGG)…') });
    var pasteGo = new Element('button', { 'type': 'button', 'class': 'clinical-add clinical-paste-go' }).update(translate('Extract'));
    var pasteStatus = new Element('span', { 'class': 'clinical-paste-status', 'role': 'status' });
    pasteBox.insert(pasteText).insert(new Element('div', { 'class': 'clinical-paste-actions' }).insert(pasteGo).insert(pasteStatus));
    pasteBox.hide();
    testsSection.insert(addRow);
    testsSection.insert(pasteBox);
    content.insert(testsSection);
    pasteBtn.observe('click', function() {
      if (pasteBox.visible()) {
        pasteBox.hide();
        return;
      }
      pasteBox.show();
      pasteStatus.update('');
      pasteText.focus();
    });
    pasteGo.observe('click', function() {
      var found = parseGeneticText(pasteText.value);
      if (!found.length) {
        pasteStatus.update(translate('No genetic test recognised. Check the text (e.g. BRCA1 c.68_69del, 47,XY,+21, del 22q11.21, FMR1 29/85 CGG).'));
        pasteStatus.addClassName('is-warning');
        return;
      }
      pasteStatus.removeClassName('is-warning');
      // a blank result (just added) is replaced rather than kept empty
      _this._tests = _this._tests.filter(isNonEmptyTest);
      var first = _this._tests.length;
      found.forEach(function(t) { _this._tests.push(normalizeTest(t)); });
      renderTests();
      var rows = testsList.select('.clinical-test');
      rows.slice(first).forEach(function(r) { r.addClassName('is-new'); });
      rows[first] && rows[first].scrollIntoView({ block: 'nearest' });
      var missingGene = found.some(function(t) {
        var tt = (t.testType || '').toLowerCase();
        return (!tt || tt === 'targeted') && !isMitochondrialTest(t) && !t.gene;
      });
      pasteStatus.update((found.length === 1 ? translate('1 result filled in') : found.length + ' ' + translate('results filled in')) +
        ' — ' + translate(missingGene ? 'add the missing gene and check the fields before saving.' : 'check the fields before saving.'));
      pasteText.value = '';
    });

    // Candidate genes from older files (the former "Genes" field): kept, and convertible
    this._candidateGenes = (node.getGenes() || []).slice(0);
    var legacyBox = new Element('div', { 'class': 'clinical-legacy' });
    testsSection.insert({ top: legacyBox });
    testsSection.insert({ top: testsSection.down('h3') });
    var renderLegacy = function() {
      legacyBox.update('');
      if (!_this._candidateGenes.length) {
        legacyBox.hide();
        return;
      }
      legacyBox.show();
      legacyBox.insert(new Element('div', { 'class': 'clinical-legacy-text' })
        .insert(new Element('strong').update(translate('Candidate genes (older files):') + ' '))
        .insert(_this._candidateGenes.join(', ').escapeHTML())
        .insert(new Element('div', { 'class': 'clinical-legacy-hint' }).update(
          translate('Older versions stored genes without a result. Convert them to test results to record the result, variant and laboratory.'))));
      var convert = new Element('button', { 'type': 'button', 'class': 'clinical-add' }).update(translate('Convert to test results'));
      convert.observe('click', function() {
        _this._candidateGenes.forEach(function(g) {
          var exists = _this._tests.some(function(t) { return (t.gene || '').toUpperCase() === g.toUpperCase(); });
          if (!exists) {
            _this._tests.push({ gene: g, testType: '', classification: '', variant: '', protein: '', zygosity: '', lab: '', date: '', comment: '' });
          }
        });
        _this._candidateGenes = [];
        renderLegacy();
        renderTests();
      });
      legacyBox.insert(convert);
    };

    var renderTests = function() {
      testsList.update('');
      if (!_this._tests.length) {
        testsList.insert(new Element('p', { 'class': 'clinical-empty' }).update(translate('No test results recorded.')));
        return;
      }
      _this._tests.forEach(function(test, idx) {
        testsList.insert(_this._testRow(test, function() {
          _this._tests.splice(idx, 1);
          renderTests();
        }));
      });
    };
    addTestBtn.observe('click', function() {
      _this._tests.push({ gene: '', testType: '', classification: '', variant: '', protein: '', zygosity: '', lab: '', date: '', comment: '' });
      renderTests();
      var inputs = testsList.select('.clinical-gene');
      inputs.length && inputs[inputs.length - 1].focus();
    });
    renderTests();
    renderLegacy();

    // Findings already recorded for other people of the pedigree: one choice adds it here as a test
    // for the familial variant / rearrangement / CNV / repeat, then one click gives the result
    var familyVariants = this._familyVariants(node.getID());
    if (familyVariants.length) {
      var copySelect = new Element('select', { 'class': 'clinical-input clinical-copy-select',
        'title': translate('Add a variant already recorded for a relative, to record this person\'s result for it') });
      copySelect.insert(new Element('option', { 'value': '' }).update('&#8615; ' + translate('Variant from a relative…')));
      familyVariants.forEach(function(fv, i) {
        copySelect.insert(new Element('option', { 'value': String(i) }).update(fv.label.escapeHTML()));
      });
      addRow.insert(copySelect);
      var copyBar = new Element('div', { 'class': 'clinical-copy-bar', 'role': 'status' });
      copyBar.hide();
      addRow.insert({ after: copyBar });

      copySelect.observe('change', function() {
        var fv = familyVariants[parseInt(copySelect.value, 10)];
        copySelect.value = '';
        if (!fv) return;
        var src = fv.test;
        var srcType = (src.testType || '').toLowerCase();
        var nextType = (!srcType || srcType === 'targeted') ? 'targeted' : srcType;
        var sameVariant = function(t) {
          return (t.gene || '').toUpperCase() === (src.gene || '').toUpperCase() &&
            (t.variant || '') === (src.variant || '') &&
            ((t.testType || '') === nextType || (!t.testType && nextType === 'targeted'));
        };
        _this._tests = _this._tests.filter(isNonEmptyTest);
        var idx = -1;
        _this._tests.forEach(function(t, i) { if (sameVariant(t)) idx = i; });
        if (idx < 0) {
          _this._tests.push({
            gene: src.gene || '',
            transcript: src.transcript || '',
            variant: src.variant || '',
            protein: src.protein || '',
            zygosity: '',
            method: '',
            testType: nextType,
            classification: '',
            lab: '',
            date: '',
            comment: src.comment || ''
          });
          idx = _this._tests.length - 1;
        }
        renderTests();
        var row = testsList.select('.clinical-test')[idx];
        row && row.addClassName('is-new');
        row && row.scrollIntoView({ block: 'nearest' });

        var targetTest = _this._tests[idx];
        copyBar.update('');
        copyBar.insert(new Element('span', { 'class': 'clinical-copy-text' })
          .update(fv.desc.escapeHTML() + ' — ' + translate('result for this person:')));
        var setResult = function(carrier) {
          var curIdx = _this._tests.indexOf(targetTest);
          if (curIdx < 0) return;
          if (carrier) {
            targetTest.classification = src.classification || 'POS';
            if (isMitochondrialTest(targetTest)) {
              targetTest.zygosity = src.zygosity || 'Heteroplasmy';
            } else if (!srcType || srcType === 'targeted') {
              targetTest.zygosity = src.zygosity || 'het';
            } else if (srcType === 'array' || srcType === 'cnv') {
              targetTest.zygosity = src.zygosity || '';
            }
          } else {
            targetTest.classification = 'NEG';
            targetTest.zygosity = '';
            if (srcType === 'karyotype') {
              var g = node.getGender ? node.getGender() : 'U';
              targetTest.variant = g === 'F' ? '46,XX' : (g === 'M' ? '46,XY' : '');
            } else if (srcType === 'repeat' || srcType === 'southern' || extractStrAlleles(src.variant)) {
              targetTest.variant = '';
            }
          }
          renderTests();
          var r = testsList.select('.clinical-test')[curIdx];
          r && r.addClassName('is-new');
          copyBar.hide();
        };
        var yes = new Element('button', { 'type': 'button', 'class': 'clinical-add clinical-copy-btn is-carrier' }).update(translate('Carrier'));
        var no = new Element('button', { 'type': 'button', 'class': 'clinical-add clinical-copy-btn' }).update(translate('Not a carrier'));
        yes.observe('click', function() { setResult(true); });
        no.observe('click', function() { setResult(false); });
        copyBar.insert(yes).insert(no);
        copyBar.show();
      });
    }

    // ---------------------------------------------------------------- diagnosis details
    var dxSection = new Element('section', { 'class': 'clinical-section' });
    dxSection.insert(new Element('h3').update(translate('Diagnosis details')));
    if (!this._disorders.length) {
      dxSection.insert(new Element('p', { 'class': 'clinical-empty' }).update(
        translate('No disorders recorded. Add them under Disorders in the properties menu.')));
    }
    var typeList = new Element('datalist', { 'id': 'clinical-dx-types' });
    // values stay in English: they are written to the XML as Progeny uses them
    DIAGNOSIS_TYPES.forEach(function(t) { typeList.insert(new Element('option', { 'value': t })); });
    dxSection.insert(typeList);
    this._disorders.forEach(function(id) {
      dxSection.insert(_this._disorderCard(id));
    });
    content.insert(dxSection);

    // ---------------------------------------------------------------- buttons
    var buttons = new Element('div', { 'class': 'clinical-buttons' });
    var saveBtn = new Element('input', { 'type': 'button', 'class': 'button clinical-save', 'value': translate('Save') });
    var cancelBtn = new Element('input', { 'type': 'button', 'class': 'button secondary', 'value': translate('Cancel') });
    saveBtn.observe('click', function() { _this._save(); });
    cancelBtn.observe('click', function() { _this.hide(); });
    buttons.insert(new Element('span', { 'class': 'buttonwrapper' }).insert(cancelBtn));
    buttons.insert(new Element('span', { 'class': 'buttonwrapper' }).insert(saveBtn));
    content.insert(buttons);

    this.dialog = new PhenoTips.widgets.ModalPopup(content, {
      close: { method: function() { _this.hide(); }, keys: ['Esc'] }
    }, {
      extraClassName: 'clinical-modal-box',
      title: translate('Genetic tests and diagnosis details'),
      displayCloseButton: true,
      removeOnClose: true
    });
    this.dialog.show();
  },

  /**
   * Findings in other people of the pedigree (positive, balanced, premutation, or VUS results), each
   * once, with who has it: [{ test, desc, label }], blood relatives closest first.
   */
  _familyVariants: function(selfId) {
    var graph = editor.getGraph();
    var numbering = {};
    try { numbering = computeStandardNumbering(editor).byId || {}; } catch (e) {}
    var cache = {};
    var lang = getLanguage();
    var byKey = {};
    var list = [];
    for (var id = 0; id <= graph.getMaxNodeId(); id++) {
      if (id === selfId || !isRealPerson(graph, id)) continue;
      var other = editor.getNode(id);
      var tests = (other && other.getGeneticTests) ? other.getGeneticTests() : [];
      if (!tests.length) continue;
      var kin = null;
      try { kin = describeKinship(graph, selfId, id, cache); } catch (e) {}
      var who = (kin && kin.degree >= 1) ? relationshipName(kin, other.getGender ? other.getGender() : 'U', lang) : '';
      var name = (other.getFirstName && other.getFirstName()) || '';
      var std = numbering[id] && numbering[id].label;
      var person = [who, name, std].filter(Boolean).join(' · ') || ('#' + id);
      tests.forEach(function(t) {
        var tt = (t.testType || '').toLowerCase();
        var info = classificationInfo(t.classification);
        if (info.code === 'NEG' || info.code === 'DECLINED' || info.result === 'negative') return;
        if (tt === 'cytogenetics') {
          if (!t.variant || /^46\s*,\s*(?:XX|XY)$/i.test(t.variant)) return;
        } else {
          if (!t.gene && !isMitochondrialTest(t)) return;
          if (!(t.variant || t.protein)) return;
        }

        var key = [tt || 'seq', (t.gene || '').toUpperCase(), (t.transcript || '').toUpperCase(), t.variant || '', t.protein || ''].join('|');
        if (!byKey[key]) {
          byKey[key] = {
            test: {
              gene: (t.gene || '').toUpperCase(),
              transcript: t.transcript || '',
              variant: t.variant || '',
              protein: t.protein || '',
              testType: tt,
              classification: info.code,
              zygosity: t.zygosity || '',
              comment: /^NM_/.test(t.comment || '') ? t.comment : ''
            },
            people: [],
            degree: 99
          };
          list.push(byKey[key]);
        }
        byKey[key].people.push(person);
        if (kin && kin.degree >= 1) byKey[key].degree = Math.min(byKey[key].degree, kin.degree);
      });
    }
    list.sort(function(a, b) { return a.degree - b.degree; });
    return list.map(function(v) {
      var t = v.test;
      var desc = [t.gene, t.variant || t.protein].filter(Boolean).join(' ');
      var who = v.people.slice(0, 2).join(', ') + (v.people.length > 2 ? ' +' + (v.people.length - 2) : '');
      return {
        test: t,
        desc: desc,
        label: desc + (t.classification ? ' (' + classificationInfo(t.classification).short + ')' : '') + ' — ' + who
      };
    });
  },

  // Field configuration derived from testType (Molecular/Targeted vs Cytogenetics/ISCN) + mitochondrial status
  _fieldSpecForTest: function(test) {
    var tt = (test.testType || '').toLowerCase();
    if (tt === 'cytogenetics') {
      return {
        hideGene: true,
        geneLabel: 'Gene',
        genePlaceholder: '',
        variantLabel: 'ISCN Result',
        variantPlaceholder: 'e.g. 46,XX or arr[GRCh38] 22q11.21(...)x1',
        proteinLabel: 'Size / Resolution (optional)',
        proteinPlaceholder: 'e.g., 2.5 Mb, 550 bphs, GRCh38',
        zygosityMode: 'cytogenetics',
        zygosityLabel: 'Metaphases / State',
        zygosityPlaceholder: 'e.g. 20 metaphases, Non-mosaic, Mosaic',
        lookupMode: 'cytogenetics'
      };
    }
    if (isMitochondrialTest(test)) {
      return {
        hideGene: false,
        geneLabel: 'Mitochondrial gene',
        genePlaceholder: 'e.g. MT-TL1, MT-ND4',
        variantLabel: 'Variant (HGVS m.)',
        variantPlaceholder: 'e.g. m.3243A>G',
        proteinLabel: 'Protein / tRNA',
        proteinPlaceholder: 'e.g. tRNA-Leu or p.Arg340His',
        zygosityMode: 'heteroplasmy',
        zygosityLabel: 'Heteroplasmy',
        zygosityPlaceholder: 'e.g. 65% (blood) or Homoplasmy',
        lookupMode: 'clinvar'
      };
    }
    return {
      hideGene: false,
      geneLabel: 'Gene',
      genePlaceholder: 'e.g. BRCA1, FMR1, HTT',
      variantLabel: 'Variant (HGVS c. / g.)',
      variantPlaceholder: 'e.g. c.181T>G, c.123_456del, 60/35',
      proteinLabel: 'Protein (HGVS p.)',
      proteinPlaceholder: 'Optional for intronic, CNV & repeats',
      zygosityMode: 'nuclear',
      zygosityLabel: 'Zygosity',
      zygosityPlaceholder: '',
      lookupMode: 'clinvar'
    };
  },

  // One editable test result row whose fields adapt dynamically to testType and mitochondrial notation
  _testRow: function(test, onRemove) {
    var _this = this;
    var node = this._node;
    var row = new Element('div', { 'class': 'clinical-test' });
    var seqId = ++_datalistSeq;

    var resultOf = function() {
      for (var i = 0; i < CLASSIFICATIONS.length; i++) {
        if (CLASSIFICATIONS[i].code === (test.classification || '')) return CLASSIFICATIONS[i].result || 'pending';
      }
      return 'pending';
    };

    var buildRowContents = function() {
      row.update('');
      var tt = (test.testType || '').toLowerCase();
      var currentMito = isMitochondrialTest(test);
      var spec = _this._fieldSpecForTest(test);

      var field = function(label, input, cls) {
        var wrap = new Element('label', { 'class': 'clinical-field ' + (cls || '') });
        wrap.insert(new Element('span', { 'class': 'clinical-label' }).update(translate(label)));
        wrap.insert(input);
        return wrap;
      };
      var text = function(key, placeholder, cls, listId) {
        var input = new Element('input', {
          'type': 'text',
          'class': 'clinical-input ' + (cls || ''),
          'value': test[key] || '',
          'placeholder': placeholder ? translate(placeholder) : ''
        });
        if (listId) input.writeAttribute('list', listId);
        input.observe('input', function() { test[key] = input.value; });
        return input;
      };
      var select = function(key, options, onChangeExtra) {
        var sel = new Element('select', { 'class': 'clinical-input' });
        var opts = options.slice(0);
        if (test[key] && !opts.some(function(o) { return o.code === test[key]; })) {
          opts.unshift({ code: test[key], label: test[key], custom: true });
        }
        opts.forEach(function(o) {
          var opt = new Element('option', { 'value': o.code });
          opt.textContent = o.custom ? o.label : translate(o.label);
          if ((test[key] || '') === o.code) opt.selected = true;
          sel.insert(opt);
        });
        sel.observe('change', function() {
          test[key] = sel.value;
          row.writeAttribute('data-result', resultOf());
          if (onChangeExtra) onChangeExtra(sel.value);
        });
        return sel;
      };

      // A datalist commits its value to the record. Only the label is localized.
      var suggestion = function(value) {
        return new Element('option', { 'value': value, 'label': translate(value) });
      };
      if (tt === 'cytogenetics') {
        var iscnList = new Element('datalist', { 'id': 'clinical-iscn-' + seqId });
        ['46,XX', '46,XY', '45,X', '47,XX,+21', '47,XY,+21', '47,XXY',
          '46,XX,t(11;22)(q23;q11.2)', '45,XX,rob(13;14)(q10;q10)',
          'arr[GRCh38] 22q11.21(18912231_21465672)x1'].forEach(function(k) {
          iscnList.insert(new Element('option', { 'value': k }));
        });
        var resList = new Element('datalist', { 'id': 'clinical-res-' + seqId });
        ['400 bphs', '550 bphs', '700 bphs', 'GRCh38', 'GRCh37'].forEach(function(b) {
          resList.insert(new Element('option', { 'value': b }));
        });
        var stateList = new Element('datalist', { 'id': 'clinical-cyto-state-' + seqId });
        CYTOGENETICS_STATE_SUGGESTIONS.forEach(function(c) { stateList.insert(suggestion(c)); });
        row.insert(iscnList).insert(resList).insert(stateList);
      }
      var hetList = new Element('datalist', { 'id': 'clinical-het-' + seqId });
      HETEROPLASMY_SUGGESTIONS.forEach(function(h) { hetList.insert(suggestion(h)); });
      var methodList = new Element('datalist', { 'id': 'clinical-method-' + seqId });
      METHOD_SUGGESTIONS.forEach(function(m) { methodList.insert(suggestion(m)); });
      row.insert(hetList).insert(methodList);

      // 1. Test type selector (3 options: Molecular/Sequencing, Targeted, Cytogenetics/Microarray)
      var typeSelect = select('testType', TEST_TYPES, function(nextType) {
        test.testType = nextType;
        if (nextType === 'cytogenetics') {
          test.gene = '';
          test.transcript = '';
        }
        var allowed = classificationsForTestType(nextType).map(function(c) { return c.code; });
        if (test.classification && allowed.indexOf(test.classification) === -1) {
          test.classification = '';
        }
        buildRowContents();
      });

      // 2. Gene & Reference Transcript (hidden for Cytogenetics / Microarray)
      var geneInput = text('gene', spec.genePlaceholder, 'clinical-gene', '');
      var transcriptInput = text('transcript', 'e.g., NM_000492.4', 'clinical-transcript', '');
      var methodInput = text('method', 'e.g., WGS, WES, Panel, MLPA, TP-PCR, G-banding', 'clinical-method', 'clinical-method-' + seqId);

      // 3. Result / Classification (options tailored to testType)
      var resultSelect = select('classification', classificationsForTestType(tt, test.classification));

      // 4. Variant (HGVS c./g./m.) or ISCN Result
      var varListId = tt === 'cytogenetics' ? ('clinical-iscn-' + seqId) : '';
      var variantInput = text('variant', spec.variantPlaceholder, 'clinical-variant-input', varListId);

      // 5. Protein (HGVS p.) or Technique / Platform
      var protListId = tt === 'cytogenetics' ? ('clinical-res-' + seqId) : '';
      var proteinInput = text('protein', spec.proteinPlaceholder, 'clinical-protein-input', protListId);

      // 6. Zygosity / Heteroplasmy / Metaphases & State
      var zygWrap = new Element('div', { 'class': 'clinical-zyg-slot' });
      var renderZygositySlot = function(activeSpec) {
        zygWrap.update('');
        var zEl;
        if (activeSpec.zygosityMode === 'heteroplasmy') {
          zEl = text('zygosity', activeSpec.zygosityPlaceholder, 'clinical-heteroplasmy', 'clinical-het-' + seqId);
        } else if (activeSpec.zygosityMode === 'cytogenetics') {
          zEl = text('zygosity', activeSpec.zygosityPlaceholder, 'clinical-cell-count', 'clinical-cyto-state-' + seqId);
        } else {
          zEl = select('zygosity', ZYGOSITIES);
        }
        zygWrap.insert(field(activeSpec.zygosityLabel, zEl, 'clinical-w-zyg'));
      };
      renderZygositySlot(spec);

      var geneWrap = field(spec.geneLabel, geneInput, 'clinical-w-gene');
      var varWrap = field(spec.variantLabel, variantInput, 'clinical-w-variant');
      var protWrap = field(spec.proteinLabel, proteinInput, 'clinical-w-variant');

      // Live mitochondrial detection when typing MT-* gene or m. variant (no focus loss!)
      var syncMitoDynamicLabels = function() {
        if (tt === 'cytogenetics') return;
        var nowMito = isMitochondrialTest(test);
        if (nowMito === currentMito) return;
        currentMito = nowMito;
        var nextSpec = _this._fieldSpecForTest(test);
        geneWrap.down('.clinical-label').update(translate(nextSpec.geneLabel));
        geneInput.placeholder = translate(nextSpec.genePlaceholder);
        varWrap.down('.clinical-label').update(translate(nextSpec.variantLabel));
        variantInput.placeholder = translate(nextSpec.variantPlaceholder);
        protWrap.down('.clinical-label').update(translate(nextSpec.proteinLabel));
        proteinInput.placeholder = translate(nextSpec.proteinPlaceholder);
        if (!nowMito && test.zygosity && ZYGOSITIES.every(function(z) { return z.code !== test.zygosity; })) {
          test.zygosity = '';
        }
        renderZygositySlot(nextSpec);
      };

      var onGeneChanged = function(rawVal) {
        var norm = String(rawVal || '').trim().toUpperCase().replace(/^C(\d+)ORF/, 'C$1orf');
        if (STR_LOCUS_TO_GENE[norm]) norm = STR_LOCUS_TO_GENE[norm];
        test.gene = norm;
        geneInput.value = norm;
        syncMitoDynamicLabels();
      };
      geneInput.observe('change', function() { onGeneChanged(geneInput.value); });
      geneInput.observe('input', function() {
        test.gene = geneInput.value;
        syncMitoDynamicLabels();
      });

      var date = new Element('input', { 'type': 'date', 'class': 'clinical-input', 'value': /^\d{4}-\d{2}-\d{2}$/.test(test.date || '') ? test.date : '' });
      if (test.date && !/^\d{4}-\d{2}-\d{2}$/.test(test.date)) {
        date = text('date', 'YYYY-MM-DD');
      } else {
        date.observe('change', function() { test.date = date.value; });
      }

      row.insert(field('Test type', typeSelect, 'clinical-w-type'));
      if (!spec.hideGene) {
        row.insert(geneWrap);
        attachGeneSearch(geneInput, function(symbol) { onGeneChanged(symbol); });
        row.insert(field('Reference Transcript (optional)', transcriptInput, 'clinical-w-transcript'));
      }
      row.insert(field('Method / Assay (optional)', methodInput, 'clinical-w-method'));
      row.insert(field('Result', resultSelect, 'clinical-w-result'));
      row.insert(varWrap);
      row.insert(protWrap);
      row.insert(zygWrap);
      row.insert(field('Laboratory', text('lab'), 'clinical-w-lab'));
      row.insert(field('Report date', date, 'clinical-w-date'));
      row.insert(field('Comment', text('comment'), 'clinical-w-comment'));

      var personGender = (node && node.getGender && node.getGender()) ? node.getGender() : 'U';
      var personSab = (node && node.getSexAtBirth && node.getSexAtBirth()) ? node.getSexAtBirth() : '';

      var lookupBtn = new Element('button', {
        'type': 'button',
        'class': 'clinical-variant-lookup',
        'title': translate(spec.lookupMode === 'clinvar'
          ? 'Look up variant classification in ClinVar / MyVariant.info'
          : 'Look up ISCN region, ClinGen dosage sensitivity & syndromes')
      }).update(spec.lookupMode === 'clinvar' ? '&#128269; ClinVar' : '&#128269; ISCN / ClinGen');

      var sexWarnEl = new Element('div', { 'class': 'clinical-sex-warning' });
      var syncSexDiscordance = function() {
        var mismatch = checkChromosomalSexDiscordance(test.variant, personGender, personSab);
        if (mismatch) {
          sexWarnEl.update('&#9888; ' + formatSexDiscordanceWarning(mismatch, translate).escapeHTML());
          sexWarnEl.show();
        } else {
          sexWarnEl.update('');
          sexWarnEl.hide();
        }
      };
      syncSexDiscordance();

      var handleVariantInput = function() {
        var raw = variantInput.value;
        if (tt !== 'cytogenetics') {
          var split = splitTranscriptVariant(raw);
          if (split.transcript) {
            test.transcript = split.transcript;
            transcriptInput.value = split.transcript;
            test.variant = split.variant;
            variantInput.value = split.variant;
          } else {
            test.variant = raw;
          }
        } else {
          test.variant = raw;
        }
        syncMitoDynamicLabels();
        syncSexDiscordance();
      };
      variantInput.observe('input', handleVariantInput);
      variantInput.observe('change', handleVariantInput);
      if (tt === 'cytogenetics') {
        variantInput.observe('change', function() {
          var v = variantInput.value.trim();
          if (/^46\s*,\s*(?:XX|XY)$/i.test(v) && !test.classification) {
            test.classification = 'NEG';
            resultSelect.value = 'NEG';
          } else if (v && !/^46\s*,\s*(?:XX|XY)$/i.test(v) && test.classification === 'NEG') {
            test.classification = /(?:^|,)(?:t|rob|inv)\(/i.test(v) && !/(?:^|,)(?:[+-]|del|dup|der)/i.test(v) ? 'BAL' : 'P';
            resultSelect.value = test.classification;
          }
          row.writeAttribute('data-result', resultOf());
          syncSexDiscordance();
        });
      }
      lookupBtn.observe('click', function(e) {
        e.stop();
        if (!(test.variant || '').trim() && !(test.protein || '').trim()) {
          variantInput.focus();
          return;
        }
        showVariantInfoCard(test, lookupBtn, {
          gender: personGender,
          sexAtBirth: personSab,
          onApply: spec.lookupMode === 'clinvar' ? function(rec) {
            if (rec.classificationCode) {
              test.classification = rec.classificationCode;
              resultSelect.value = rec.classificationCode;
              row.writeAttribute('data-result', resultOf());
            }
            if (rec.hgvsC && !test.variant) {
              test.variant = rec.hgvsC;
              variantInput.value = rec.hgvsC;
            }
            if (!test.protein) {
              var userTxBase = (test.transcript || '').trim().split('.')[0].toUpperCase();
              var recTxBase = (rec.transcript || '').trim().split('.')[0].toUpperCase();
              var pToApply = (userTxBase && recTxBase && userTxBase !== recTxBase)
                ? (rec.queriedHgvsP || '')
                : (rec.queriedHgvsP || rec.hgvsP || '');
              if (pToApply) {
                test.protein = pToApply;
                proteinInput.value = pToApply;
              }
            }
            if (rec.transcript && !test.transcript && tt !== 'cytogenetics') {
              test.transcript = rec.transcript;
              transcriptInput.value = rec.transcript;
            }
          } : function(rec) {
            if (rec.suggestedClassification) {
              test.classification = rec.suggestedClassification;
              resultSelect.value = rec.suggestedClassification;
              row.writeAttribute('data-result', resultOf());
            }
            if (rec.sizeLabel && !test.protein) {
              test.protein = rec.sizeLabel;
              proteinInput.value = rec.sizeLabel;
            }
          }
        });
      });
      row.insert(lookupBtn);
      row.insert(sexWarnEl);

      var remove = new Element('button', { 'type': 'button', 'class': 'clinical-remove', 'title': translate('Remove'), 'aria-label': translate('Remove') }).update('&times;');
      remove.observe('click', onRemove);
      row.insert(remove);
      row.writeAttribute('data-result', resultOf());
    };

    buildRowContents();
    return row;
  },

  // Details card for one disorder
  _disorderCard: function(id) {
    var name = Disorder.desanitizeID(id);
    var display = name;
    try {
      var d = editor.getDisorderLegend().getDisorder(id);
      if (d && d.getName && d.getName() !== 'loading...') display = d.getName();
    } catch (e) {}
    var detail = normalizeDetail(this._details[name] || this._details[id]);
    this._details[name] = detail;
    if (name !== id) delete this._details[id];

    var card = new Element('div', { 'class': 'clinical-dx' });
    card.insert(new Element('h4').update(display.escapeHTML() + (isCancer(display) ? ' <span class="clinical-tag">' + translate('cancer') + '</span>' : '')));
    var grid = new Element('div', { 'class': 'clinical-dx-grid' });
    card.insert(grid);

    var input = function(key, placeholder, listId) {
      var el = new Element('input', { 'type': 'text', 'class': 'clinical-input', 'value': detail[key] || '', 'placeholder': placeholder ? translate(placeholder) : '' });
      if (listId) el.writeAttribute('list', listId);
      el.observe('input', function() { detail[key] = el.value; });
      return el;
    };
    var field = function(label, el, cls) {
      return new Element('label', { 'class': 'clinical-field ' + (cls || '') })
        .insert(new Element('span', { 'class': 'clinical-label' }).update(translate(label)))
        .insert(el);
    };
    grid.insert(field('Basis of diagnosis', input('type', 'e.g. Clinical Diagnosis', 'clinical-dx-types'), 'clinical-w-wide'));
    grid.insert(field('Age at onset', input('onset', 'e.g. 45'), 'clinical-w-age'));
    grid.insert(field('Age at diagnosis', input('atdiag', 'e.g. 51'), 'clinical-w-age'));

    // detail fields: suggested ones (cancer) first, then any other recorded field
    var fieldsBox = new Element('div', { 'class': 'clinical-dx-grid clinical-dx-fields' });
    card.insert(fieldsBox);
    var findField = function(fname) {
      for (var i = 0; i < detail.fields.length; i++) {
        if (detail.fields[i].name.toLowerCase() === fname.toLowerCase()) return detail.fields[i];
      }
      return null;
    };
    var addFieldEditor = function(fname, options, removable) {
      var f = findField(fname);
      if (!f) {
        f = { name: fname, value: '' };
        detail.fields.push(f);
      }
      var el;
      if (options) {
        el = new Element('select', { 'class': 'clinical-input' });
        var opts = options.slice(0);
        if (f.value && opts.indexOf(f.value) === -1) opts.push(f.value);
        opts.forEach(function(o) {
          var opt = new Element('option', { 'value': o });
          opt.textContent = o ? translateChoice(o, options) : '—';
          if (o === f.value) opt.selected = true;
          el.insert(opt);
        });
        el.observe('change', function() { f.value = el.value; });
      } else {
        el = new Element('input', { 'type': 'text', 'class': 'clinical-input', 'value': f.value });
        el.observe('input', function() { f.value = el.value; });
      }
      var label = fname;
      if (!removable) {
        if (fname === 'Breast') label = translate('Breast (laterality)');
        else if (fname === CONTRALATERAL_FIELD) label = translate('Age at contralateral diagnosis');
        else label = translate(fname);
      }
      var wrap = new Element('label', { 'class': 'clinical-field clinical-w-field' })
        .insert(new Element('span', { 'class': 'clinical-label' }).update(label.escapeHTML()))
        .insert(el);
      if (removable) {
        wrap.addClassName('is-removable');
        var rm = new Element('button', { 'type': 'button', 'class': 'clinical-remove clinical-remove-small', 'title': translate('Remove') }).update('&times;');
        rm.observe('click', function(e) {
          e.stop();
          detail.fields = detail.fields.filter(function(x) { return x !== f; });
          wrap.remove();
        });
        wrap.insert(rm);
      }
      fieldsBox.insert(wrap);
    };
    var suggested = suggestedFields(display);
    suggested.forEach(function(s) { addFieldEditor(s.name, s.options, false); });
    detail.fields.slice(0).forEach(function(f) {
      var isSuggested = suggested.some(function(s) { return s.name.toLowerCase() === f.name.toLowerCase(); });
      if (!isSuggested) addFieldEditor(f.name, null, true);
    });

    var addRow = new Element('div', { 'class': 'clinical-add-field' });
    var newName = new Element('input', { 'type': 'text', 'class': 'clinical-input', 'placeholder': translate('New field, e.g. Ki-67') });
    var addBtn = new Element('button', { 'type': 'button', 'class': 'clinical-add' }).update('+ ' + translate('Add field'));
    addBtn.observe('click', function() {
      var fname = newName.value.trim();
      if (!fname || findField(fname)) return;
      addFieldEditor(fname, null, true);
      newName.value = '';
    });
    addRow.insert(newName).insert(addBtn);
    card.insert(addRow);

    card.insert(field('Note', input('note'), 'clinical-w-full'));
    return card;
  },

  _save: function() {
    var node = this._node;
    if (!node) return;
    var tests = normalizeTests(this._tests);
    // drop empty suggested fields so files stay clean (imported fields are kept as they were)
    var original = node.getDisorderDetails();
    var details = clone(this._details);
    Object.keys(details).forEach(function(name) {
      var imported = (original[name] && original[name].fields) || [];
      details[name].fields = (details[name].fields || []).filter(function(f) {
        return (f.value || '').trim() !== '' || imported.some(function(o) { return o.name === f.name; });
      });
    });
    details = normalizeDetails(details);

    var properties = {};
    if (JSON.stringify(tests) !== JSON.stringify(normalizeTests(node.getGeneticTests()))) {
      properties.setGeneticTests = tests;
    }
    if (JSON.stringify(details) !== JSON.stringify(normalizeDetails(original))) {
      properties.setDisorderDetails = details;
    }
    if (this._candidateGenes.length !== (node.getGenes() || []).length) {
      properties.setGenes = this._candidateGenes.slice(0); // candidate genes converted to tests
    }
    if (Object.keys(properties).length) {
      document.fire('pedigree:node:setproperty', { nodeID: node.getID(), properties: properties });
    }
    this.hide();
  },

  hide: function() {
    closeVariantInfoCard();
    if (this.dialog) {
      var d = this.dialog;
      this.dialog = null;
      try {
        d.close();
      } catch (e) {
        // already closed by its own X button
      }
      if (d.dialog && d.dialog.parentNode) {
        d.dialog.remove();
      }
    }
    this._node = null;
  }
});

export default ClinicalDetailsDialog;
