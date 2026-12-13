import PedigreeEditorParameters from 'pedigree/pedigreeEditorParameters';

/**
 * LabelOptionsSelector allows configuring which information (diagnoses, phenotypes, genes)
 * is displayed in the label rectangle beneath individuals.
 *
 * @class LabelOptionsSelector
 */
var LabelOptionsSelector = Class.create({

  initialize: function () {
    this.dialog = null;
    this.loadSettings();
  },

  loadSettings: function () {
    try {
      var saved = JSON.parse(localStorage.getItem('openpedigree_label_options_v2') || '{}');
      PedigreeEditorParameters.attributes.nameDisplayFormat = saved.nameDisplayFormat || 'full';
      PedigreeEditorParameters.attributes.shortVariantLabels = !!saved.shortVariantLabels; // false by default
      PedigreeEditorParameters.attributes.showDisordersInLabel = !!saved.showDisorders; // false by default
      PedigreeEditorParameters.attributes.showCancersInLabel = saved.showCancers !== undefined ? !!saved.showCancers : !!saved.showDisorders; // false by default; inherits legacy showDisorders
      PedigreeEditorParameters.attributes.showHPOInLabel = !!saved.showHPO; // false by default
      PedigreeEditorParameters.attributes.showGenesInLabel = !!saved.showGenes; // false by default
      PedigreeEditorParameters.attributes.showCommentsInLabel = saved.showComments !== undefined ? !!saved.showComments : true; // true by default
      PedigreeEditorParameters.attributes.showLabelPrefixes = !!saved.showPrefixes; // false by default
      PedigreeEditorParameters.attributes.showTestsInLabel = saved.showTests !== undefined ? !!saved.showTests : true; // true by default
      PedigreeEditorParameters.attributes.summarizeNegativeTestsInLabel = !!saved.summarizeNegativeTests;
      PedigreeEditorParameters.attributes.showIdentifierInLabel = saved.showIdentifier !== undefined ? !!saved.showIdentifier : true; // true by default
      PedigreeEditorParameters.attributes.colorByDisorder = saved.colorByDisorder !== undefined ? !!saved.colorByDisorder : true; // true by default
      PedigreeEditorParameters.attributes.groupCancersInLegend = !!saved.groupCancersInLegend; // false by default
      PedigreeEditorParameters.attributes.colorByGene = saved.colorByGene !== undefined ? !!saved.colorByGene : true; // true by default
      PedigreeEditorParameters.attributes.showAncestryInLabel = !!saved.showAncestry; // false by default
      if (window.editor && editor.getDisorderLegend && editor.getDisorderLegend()) {
        editor.getDisorderLegend().setEnabled(PedigreeEditorParameters.attributes.colorByDisorder);
        if (editor.getDisorderLegend().setGroupCancers) {
          editor.getDisorderLegend().setGroupCancers(PedigreeEditorParameters.attributes.groupCancersInLegend);
        }
      }
      if (window.editor && editor.getHPOLegend && editor.getHPOLegend() && editor.getHPOLegend().setGroupCancers) {
        editor.getHPOLegend().setGroupCancers(PedigreeEditorParameters.attributes.groupCancersInLegend);
      }
      if (window.editor && editor.getGeneLegend && editor.getGeneLegend()) {
        editor.getGeneLegend().setEnabled(PedigreeEditorParameters.attributes.colorByGene);
      }
    } catch (e) {
      // localStorage may not be available
    }
  },

  saveSettings: function (settings) {
    var attrs = PedigreeEditorParameters.attributes;
    var nextNameFormat = settings.nameDisplayFormat || 'full';
    var nextShortVariants = !!settings.shortVariantLabels;
    var nextShowDisorders = !!settings.showDisorders;
    var nextShowCancers = settings.showCancers !== undefined ? !!settings.showCancers : !!settings.showDisorders;
    var nextShowHPO = !!settings.showHPO;
    var nextShowGenes = !!settings.showGenes;
    var nextShowComments = settings.showComments !== undefined ? !!settings.showComments : true;
    var nextShowPrefixes = !!settings.showPrefixes;
    var nextShowTests = settings.showTests !== undefined ? !!settings.showTests : true;
    var nextSummarizeNeg = !!settings.summarizeNegativeTests;
    var nextShowId = settings.showIdentifier !== undefined ? !!settings.showIdentifier : true;
    var nextShowAncestry = !!settings.showAncestry;

    var labelsChanged =
      nextNameFormat !== (attrs.nameDisplayFormat || 'full') ||
      nextShortVariants !== !!attrs.shortVariantLabels ||
      nextShowDisorders !== !!attrs.showDisordersInLabel ||
      nextShowCancers !== !!attrs.showCancersInLabel ||
      nextShowHPO !== !!attrs.showHPOInLabel ||
      nextShowGenes !== !!attrs.showGenesInLabel ||
      nextShowComments !== (attrs.showCommentsInLabel !== false) ||
      nextShowPrefixes !== !!attrs.showLabelPrefixes ||
      nextShowTests !== (attrs.showTestsInLabel !== false) ||
      nextSummarizeNeg !== !!attrs.summarizeNegativeTestsInLabel ||
      nextShowId !== (attrs.showIdentifierInLabel !== false) ||
      nextShowAncestry !== !!attrs.showAncestryInLabel;

    attrs.nameDisplayFormat = nextNameFormat;
    attrs.shortVariantLabels = nextShortVariants;
    attrs.showDisordersInLabel = nextShowDisorders;
    attrs.showCancersInLabel = nextShowCancers;
    attrs.showHPOInLabel = nextShowHPO;
    attrs.showGenesInLabel = nextShowGenes;
    attrs.showCommentsInLabel = nextShowComments;
    attrs.showLabelPrefixes = nextShowPrefixes;
    attrs.showTestsInLabel = nextShowTests;
    attrs.summarizeNegativeTestsInLabel = nextSummarizeNeg;
    attrs.showIdentifierInLabel = nextShowId;
    attrs.showAncestryInLabel = nextShowAncestry;

    var colorByDisorder = settings.colorByDisorder !== undefined ? !!settings.colorByDisorder : true;
    var disorderColorChanged = colorByDisorder !== (attrs.colorByDisorder !== false);
    attrs.colorByDisorder = colorByDisorder;
    var groupCancersInLegend = !!settings.groupCancersInLegend;
    attrs.groupCancersInLegend = groupCancersInLegend;
    if (window.editor && editor.getDisorderLegend && editor.getDisorderLegend()) {
      editor.getDisorderLegend().setEnabled(colorByDisorder);
      if (editor.getDisorderLegend().setGroupCancers) {
        editor.getDisorderLegend().setGroupCancers(groupCancersInLegend);
      }
    }
    if (window.editor && editor.getHPOLegend && editor.getHPOLegend() && editor.getHPOLegend().setGroupCancers) {
      editor.getHPOLegend().setGroupCancers(groupCancersInLegend);
    }

    var colorByGene = settings.colorByGene !== undefined ? !!settings.colorByGene : true;
    var geneColorChanged = colorByGene !== (attrs.colorByGene !== false);
    attrs.colorByGene = colorByGene;
    if (window.editor && editor.getGeneLegend && editor.getGeneLegend()) {
      editor.getGeneLegend().setEnabled(colorByGene);
    }

    if ((disorderColorChanged || geneColorChanged) && window.editor && editor.getView && editor.getView().updateAllNodeColors) {
      editor.getView().updateAllNodeColors();
    }

    try {
      localStorage.setItem('openpedigree_label_options_v2', JSON.stringify(settings));
    } catch (e) { }

    if (labelsChanged && window.editor && editor.getView && editor.getView().updateAllLabels) {
      editor.getView().updateAllLabels();
    }
  },

  show: function () {
    var _this = this;

    var mainDiv = new Element('div', { 'class': 'label-options-dialog-content' });

    // Compact layout: short labels in two columns; the longer explanations are tooltips
    var optionsList = new Element('div', { 'class': 'label-options-list label-options-compact' });

    var createOptionRow = function (id, title, desc, checked) {
      var row = new Element('label', { 'class': 'label-option-chip', 'for': id, 'title': desc });
      var cb = new Element('input', {
        'type': 'checkbox',
        'id': id,
        'class': 'label-option-checkbox'
      });
      cb.checked = checked;
      row.insert(cb);
      row.insert(new Element('span', { 'class': 'label-option-title' }).update(title));
      return { row: row, input: cb };
    };

    var identifierOpt = createOptionRow('cb-show-identifier', 'Identifier',
      'Display the external identifier (e.g. [ID-123]) under each person.',
      PedigreeEditorParameters.attributes.showIdentifierInLabel !== false);

    var disordersOpt = createOptionRow('cb-show-disorders', 'Diagnoses',
      'Display non-cancer clinical diagnoses (e.g. Fabry disease, Down syndrome) on affected individuals.',
      PedigreeEditorParameters.attributes.showDisordersInLabel === true);

    var cancersOpt = createOptionRow('cb-show-cancers', 'Cancers',
      'Display cancer diagnoses (e.g. Breast cancer dx 51y, Ovarian cancer) in a separate group under each person.',
      PedigreeEditorParameters.attributes.showCancersInLabel === true);

    var hpoOpt = createOptionRow('cb-show-hpo', 'Phenotypes (HPO)',
      'Display Human Phenotype Ontology terms (e.g. Microcephaly, Seizures) on individuals.',
      PedigreeEditorParameters.attributes.showHPOInLabel);

    var testsOpt = createOptionRow('cb-show-tests', 'Genetic tests',
      'Display each test result (e.g. BRCA1 c.68_69del P, MSH2 −) on tested individuals.',
      PedigreeEditorParameters.attributes.showTestsInLabel !== false);

    var summarizeTestsOpt = createOptionRow('cb-summarize-negative-tests', 'Summarize normal/negative tests',
      'Combine multiple normal or negative results into one line. Full results remain in the clinical test editor.',
      PedigreeEditorParameters.attributes.summarizeNegativeTestsInLabel);

    var commentsOpt = createOptionRow('cb-show-comments', 'Comments',
      'Display free-text clinical notes or testing status (e.g. untested) on individuals.',
      PedigreeEditorParameters.attributes.showCommentsInLabel !== false);

    var ancestryOpt = createOptionRow('cb-show-ancestry', 'Ancestry',
      'Display the recorded ancestry (e.g. Ashkenazi Jewish, East Asian) under each person.',
      PedigreeEditorParameters.attributes.showAncestryInLabel === true);

    var genesOpt = createOptionRow('cb-show-genes', 'Candidate genes (old files)',
      'Display candidate genes recorded by earlier versions, before structured test results.',
      PedigreeEditorParameters.attributes.showGenesInLabel);

    var prefixesOpt = createOptionRow('cb-show-prefixes', 'Category symbols',
      'Prefix entries with compact visual indicators (⬢ Diagnosis, ◆ Cancer, ◈ Phenotype, ⧓ Gene, 🗎︎ Comment) for clarity.',
      PedigreeEditorParameters.attributes.showLabelPrefixes);

    var colorDisorderOpt = createOptionRow('cb-color-by-disorder', 'Colour by disorder',
      'Fill the symbol of affected people with the disorder colour, and show the disorders legend.',
      PedigreeEditorParameters.attributes.colorByDisorder !== false);

    var groupCancersLegendOpt = createOptionRow('cb-group-cancers-legend', 'Group cancers in legend',
      'Show cancer conditions in a separate "Cancers" section in the legend (and in SVG/PNG/PDF exports).',
      PedigreeEditorParameters.attributes.groupCancersInLegend === true);

    var colorGeneOpt = createOptionRow('cb-color-by-gene', 'Colour by gene',
      'Fill the symbol of people with a positive test (and candidate genes from older files) with the gene colour, and show the gene legend.',
      PedigreeEditorParameters.attributes.colorByGene !== false);

    var overlay = editor.getOverlay ? editor.getOverlay() : null;
    var numberingOpt = createOptionRow('cb-show-numbering', 'Numbering (I-1, II-3)',
      'Number generations with Roman numerals and individuals from left to right, as in clinical pedigree notation.',
      !!(overlay && overlay.isNumberingVisible()));

    var inbreedingOpt = createOptionRow('cb-show-inbreeding', 'Inbreeding coefficient (F)',
      "Write Wright's inbreeding coefficient of the children (e.g. F = 1/16 for first cousins) above the line of each consanguineous couple.",
      !!(overlay && overlay.isInbreedingVisible()));

    var nameCard = new Element('label', {
      'class': 'label-option-name-row', 'for': 'select-name-format',
      'title': "Choose how much of each individual's name to display on the pedigree chart."
    });
    var nameTitle = new Element('span', { 'class': 'label-option-section' }).update('Name');

    var nameSelect = new Element('select', {
      'id': 'select-name-format',
      'class': 'label-option-select'
    });
    var nameOptions = [
      { value: 'full', text: 'Full Name' },
      { value: 'first_last', text: 'First & Last Name' },
      { value: 'first', text: 'First Name Only' },
      { value: 'none', text: 'Hide Names' }
    ];
    var currentFormat = PedigreeEditorParameters.attributes.nameDisplayFormat || 'full';
    nameOptions.forEach(function (opt) {
      var optEl = new Element('option', { 'value': opt.value }).update(opt.text);
      if (opt.value === currentFormat) {
        optEl.selected = true;
      }
      nameSelect.insert(optEl);
    });

    nameCard.insert(nameTitle);
    nameCard.insert(nameSelect);

    var variantCard = new Element('label', {
      'class': 'label-option-name-row', 'for': 'select-variant-format',
      'title': 'Choose whether coding variants on the chart use standard HGVS (c.1205G>A) or short 1-letter protein notation (W402X) when a protein change is recorded.'
    });
    var variantTitle = new Element('span', { 'class': 'label-option-section' }).update('Variants');
    var variantSelect = new Element('select', {
      'id': 'select-variant-format',
      'class': 'label-option-select'
    });
    var variantOptions = [
      { value: 'hgvs', text: 'HGVS (c.1205G>A)' },
      { value: 'short_protein', text: 'Short protein (W402X)' }
    ];
    var currentVarFormat = PedigreeEditorParameters.attributes.shortVariantLabels ? 'short_protein' : 'hgvs';
    variantOptions.forEach(function (opt) {
      var optEl = new Element('option', { 'value': opt.value }).update(opt.text);
      if (opt.value === currentVarFormat) {
        optEl.selected = true;
      }
      variantSelect.insert(optEl);
    });
    variantCard.insert(variantTitle);
    variantCard.insert(variantSelect);

    var section = function (title, rows) {
      var box = new Element('div', { 'class': 'label-options-group' });
      box.insert(new Element('div', { 'class': 'label-option-section' }).update(title));
      var grid = new Element('div', { 'class': 'label-options-grid' });
      rows.forEach(function (r) { grid.insert(r.row); });
      box.insert(grid);
      return box;
    };

    optionsList.insert(nameCard);
    optionsList.insert(variantCard);
    optionsList.insert(section('Show under each person', [identifierOpt, disordersOpt, cancersOpt, hpoOpt, testsOpt, ancestryOpt, commentsOpt, prefixesOpt, genesOpt, summarizeTestsOpt]));
    optionsList.insert(section('Chart', [colorDisorderOpt, groupCancersLegendOpt, colorGeneOpt, numberingOpt, inbreedingOpt]));
    mainDiv.insert(optionsList);

    numberingOpt.input.observe('change', function () {
      overlay && overlay.setNumberingVisible(numberingOpt.input.checked);
    });
    inbreedingOpt.input.observe('change', function () {
      overlay && overlay.setInbreedingVisible(inbreedingOpt.input.checked);
    });

    var applyCurrentValues = function () {
      var varVal = variantSelect.value || (variantSelect.getValue ? variantSelect.getValue() : 'hgvs');
      _this.saveSettings({
        nameDisplayFormat: nameSelect.value || (nameSelect.getValue ? nameSelect.getValue() : 'full'),
        shortVariantLabels: varVal === 'short_protein',
        showIdentifier: identifierOpt.input.checked,
        showDisorders: disordersOpt.input.checked,
        showCancers: cancersOpt.input.checked,
        showHPO: hpoOpt.input.checked,
        showGenes: genesOpt.input.checked,
        showComments: commentsOpt.input.checked,
        showPrefixes: prefixesOpt.input.checked,
        showTests: testsOpt.input.checked,
        summarizeNegativeTests: summarizeTestsOpt.input.checked,
        showAncestry: ancestryOpt.input.checked,
        colorByDisorder: colorDisorderOpt.input.checked,
        groupCancersInLegend: groupCancersLegendOpt.input.checked,
        colorByGene: colorGeneOpt.input.checked
      });
    };

    nameSelect.observe('change', applyCurrentValues);
    variantSelect.observe('change', applyCurrentValues);
    identifierOpt.input.observe('change', applyCurrentValues);
    disordersOpt.input.observe('change', applyCurrentValues);
    cancersOpt.input.observe('change', applyCurrentValues);
    hpoOpt.input.observe('change', applyCurrentValues);
    genesOpt.input.observe('change', applyCurrentValues);
    commentsOpt.input.observe('change', applyCurrentValues);
    testsOpt.input.observe('change', applyCurrentValues);
    summarizeTestsOpt.input.observe('change', applyCurrentValues);
    ancestryOpt.input.observe('change', applyCurrentValues);
    colorDisorderOpt.input.observe('change', applyCurrentValues);
    groupCancersLegendOpt.input.observe('change', applyCurrentValues);
    colorGeneOpt.input.observe('change', applyCurrentValues);
    prefixesOpt.input.observe('change', applyCurrentValues);

    var buttons = new Element('div', { 'class': 'buttons label-options-buttons' });
    var closeBtn = new Element('input', {
      'type': 'button',
      'value': 'Done',
      'class': 'button label-options-done-btn'
    });
    buttons.insert(new Element('span', { 'class': 'buttonwrapper' }).insert(closeBtn));
    mainDiv.insert(buttons);

    var onDone = function (event) {
      if (event) {
        try { event.stop(); } catch (err) { }
      }
      applyCurrentValues();
      _this.hide();
    };
    closeBtn.observe('click', onDone);
    closeBtn.observe('touchend', onDone);

    this.dialog = new PhenoTips.widgets.ModalPopup(
      mainDiv,
      {
        close: {
          method: function () { _this.hide(); },
          keys: ['Esc']
        }
      },
      {
        extraClassName: 'label-options-modal-box',
        title: 'Label Display Options',
        displayCloseButton: true,
        removeOnClose: true
      }
    );

    this.dialog.show();
  },

  hide: function () {
    if (this.dialog) {
      var d = this.dialog;
      this.dialog = null;
      d.close();
      if (d.dialog && d.dialog.parentNode) {
        d.dialog.remove();
      }
    }
  }
});

export default LabelOptionsSelector;
