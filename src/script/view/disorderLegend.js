import Raphael from 'pedigree/raphael';
import { isInt } from 'pedigree/model/helpers';
import Disorder from 'pedigree/disorder';
import Legend from 'pedigree/view/legend';
import PedigreeEditorParameters from 'pedigree/pedigreeEditorParameters';
import { INVITAE_PALETTE, AUTO_ORDER, normalizeHex } from 'pedigree/model/conditionColors';
import { mondoId, omimId } from 'pedigree/model/conditionIds';
import { createMondoLink } from 'pedigree/view/ontologyLink';
import { addMondoSearch } from 'pedigree/view/mondoSearch';
import { clone, isCancer } from 'pedigree/model/clinicalData';
import { t as ui } from 'pedigree/i18n';
import { conditionError } from 'pedigree/view/clinicalLabels';

/**
 * Class responsible for keeping track of disorders and their properties, and for
 * caching disorders data as loaded from the OMIM database.
 * This information is graphically displayed in a 'Legend' box.
 *
 * @class DisorderLegend
 * @constructor
 */
var DisorgerLegend = Class.create(Legend, {

  initialize: function ($super) {
    $super(ui('person.disorders'));

    this._disorderCache = {};
    this._displayMode = PedigreeEditorParameters.attributes.disorderChartMode ||
      (PedigreeEditorParameters.attributes.colorByDisorder === false ? 'none' : 'all');
    this._enabled = this._displayMode !== 'none';
    this._groupCancers = !!PedigreeEditorParameters.attributes.groupCancersInLegend;

    this._cancerLegendBox = new Element('div', {
      'class': 'legend-box cancer-legend-box',
      'data-legend-kind': 'cancers', 'data-no-translate': '1'
    });
    this._cancerLegendBox.hide();
    var legendContainer = $('legend-container');
    if (legendContainer) {
      legendContainer.insert(this._cancerLegendBox);
    }
    this._cancerLegendBox.insert(new Element('h2', { 'class': 'legend-title' }).update(ui('condition.cancers')));
    this._cancerList = new Element('ul', { 'class': 'disorder-list' });
    this._cancerLegendBox.insert(this._cancerList);
    Element.observe(this._cancerLegendBox, 'mouseover', function () {
      $$('.menu-box').invoke('setOpacity', .1);
    });
    Element.observe(this._cancerLegendBox, 'mouseout', function () {
      $$('.menu-box').invoke('setOpacity', 1);
    });

    this._specialDisordersRegexps = [new RegExp('^1BrCa', 'i'),
    new RegExp('^2BrCa', 'i'),
    new RegExp('^OvCa', 'i'),
    new RegExp('^ProCa', 'i'),
    new RegExp('^PanCa', 'i')];

    this._autoColors = {}; // automatic colour of each condition, used again when a chosen colour is removed

    var _this = this;
    document.observe('pedigree:info:changed', function () {
      _this._applyChosenColors();
      _this._applyDisplayNames();
    });
    document.observe('pedigree:condition:rename', function (event) {
      _this._onRename(event);
    });
    document.observe('pedigree:condition:link-mondo', function (event) {
      _this._applyMondoLink(event.memo);
    });
    var closeOutside = function (event) {
      if (_this._picker && !event.findElement('.condition-color-picker') && !event.findElement('.disorder-color') && !event.findElement('.disorder-name')) {
        _this._closePicker();
      }
    };
    // touchstart too: on touch screens the canvas takes the touch and no mousedown follows
    document.observe('mousedown', closeOutside);
    document.observe('touchstart', closeOutside);
  },

  /** Colour chosen by the user for this condition (saved with the pedigree), or '' */
  _getChosenColor: function (disorderID) {
    try {
      var info = editor.getPedigreeInfo && editor.getPedigreeInfo();
      if (!info) return '';
      var chosen = info.getConditionColor(disorderID);
      if (chosen) return chosen;
      var dObj = this.getDisorder(disorderID);
      if (dObj && dObj.getName) {
        var byName = info.getConditionColor(Disorder.sanitizeID(dObj.getName()));
        if (byName) return byName;
      }
      return '';
    } catch (e) {
      return '';
    }
  },

  /**
   * Shows each condition in the colour chosen for it (or its automatic colour) in the legend,
   * the person menus and the pedigree.
   */
  _applyChosenColors: function () {
    for (var id in this._affectedNodes) {
      if (!this._affectedNodes.hasOwnProperty(id)) continue;
      var color = this._getChosenColor(id);
      if (!color) {
        if (!this._autoColors[id]) {
          delete this._objectColors[id];
          this._autoColors[id] = this._generateColor(id);
        }
        color = this._autoColors[id];
      }
      this._setColor(id, color);
    }
    if (this._picker) {
      this._refreshPicker();
    }
  },

  _setColor: function (disorderID, color) {
    if (this._objectColors[disorderID] === color) return;
    this._objectColors[disorderID] = color;
    var li = this._getListElementForObjectWithID(disorderID);
    var bubble = li && li.down('.disorder-color');
    if (bubble) bubble.style.backgroundColor = color;
    document.fire('disorder:color', { 'id': disorderID, color: color });
    (this._affectedNodes[disorderID] || []).forEach(function (nodeID) {
      var node = editor.getNode(nodeID);
      node && node.getGraphics() && node.getGraphics().updateDisorderShapes && node.getGraphics().updateDisorderShapes();
    });
  },

  // -------------------------------------------------------------------------------------------
  // Colour picker: opens from the colour square of a condition in the legend

  _openPicker: function (disorderID, anchor) {
    this._closePicker();
    var _this = this;
    var picker = new Element('div', { 'class': 'condition-color-picker', 'data-no-translate': '1' });

    // name (free-text conditions and coded ones alike; 'affected' is the generic shading and keeps its name)
    if (disorderID !== 'affected') {
      var code = mondoId(disorderID);
      var info = code && editor.getPedigreeInfo && editor.getPedigreeInfo();
      if (code) {
        var term = createMondoLink(code, ui('ontology.openMondo') + ': ' + code);
        term.classList.add('condition-mondo-link');
        picker.insert(term);
      }
      picker.insert(new Element('div', { 'class': 'condition-color-title' }).update(code ? ui('condition.displayName') : ui('person.name')));
      var nameRow = new Element('div', { 'class': 'condition-name-row' });
      var nameInput = new Element('input', { 'type': 'text', 'class': 'condition-name-input', 'value': this.getDisplayName(disorderID) });
      var renameBtn = new Element('button', { 'type': 'button', 'class': 'condition-rename' }).update(ui('condition.rename'));
      var renameError = new Element('div', { role: 'alert', 'class': 'condition-field-error' });
      var doRename = function () {
        var error = _this.renameCondition(disorderID, nameInput.value);
        if (error) {
          renameError.textContent = conditionError(error);
          nameInput.setAttribute('aria-invalid', 'true');
        }
      };
      nameInput.observe('input', function () {
        renameError.textContent = '';
        nameInput.removeAttribute('aria-invalid');
      });
      renameBtn.observe('click', doRename);
      nameInput.observe('keydown', function (event) {
        if (event.keyCode === 13) {
          event.stop();
          doRename();
        } else if (event.keyCode === 27) {
          event.stop();
          _this._closePicker();
        }
      });
      nameRow.insert(nameInput).insert(renameBtn);
      picker.insert(nameRow).insert(renameError);
      if (code) {
        var note = new Element('div', { 'class': 'condition-label-note' });
        note.textContent = ui('condition.labelNote');
        picker.insert(note);
        if (info && info.getConditionLabel && info.getConditionLabel(disorderID)) {
          var restore = new Element('button', { type: 'button', 'class': 'condition-color-reset condition-label-reset' });
          restore.textContent = ui('condition.restore');
          restore.observe('click', function () { _this.renameCondition(disorderID, ''); });
          picker.insert(restore);
        }
      } else {
        picker.addClassName('condition-picker-with-search');
        this._disposeMondoSearch = addMondoSearch(picker, {
          name: this.getDisplayName(disorderID),
          isUsed: function (code) { return _this._hasMondo(code); },
          link: function (code, term) { return _this._linkMondo(disorderID, code, term); },
          close: function () { _this._closePicker(); }
        });
      }
    }

    picker.insert(new Element('div', { 'class': 'condition-color-title' }).update(ui('condition.color')));

    var swatches = new Element('div', { 'class': 'condition-color-swatches' });
    INVITAE_PALETTE.forEach(function (hex) {
      var sw = new Element('button', { 'type': 'button', 'class': 'condition-color-swatch', 'title': hex, 'data-color': hex });
      sw.style.backgroundColor = hex;
      sw.observe('click', function () { _this._chooseColor(disorderID, hex); });
      swatches.insert(sw);
    });
    picker.insert(swatches);

    var row = new Element('div', { 'class': 'condition-color-row' });
    var custom = new Element('input', { 'type': 'color', 'class': 'condition-color-custom' });
    custom.observe('change', function () { _this._chooseColor(disorderID, custom.value); });
    var customLabel = new Element('label', { 'class': 'condition-color-custom-label' }).insert(custom)
      .insert(new Element('span').update(ui('condition.otherColor')));
    row.insert(customLabel);
    var reset = new Element('button', { 'type': 'button', 'class': 'condition-color-reset' }).update(ui('condition.automaticColor'));
    reset.observe('click', function () { _this._chooseColor(disorderID, ''); });
    row.insert(reset);
    picker.insert(row);

    document.body.insert(picker);
    var r = anchor.getBoundingClientRect();
    var left = Math.max(8, Math.min(r.left, window.innerWidth - picker.offsetWidth - 8));
    var top = r.bottom + 6;
    if (top + picker.offsetHeight > window.innerHeight - 8) top = Math.max(8, r.top - picker.offsetHeight - 6);
    picker.style.left = left + 'px';
    picker.style.top = top + 'px';

    this._picker = picker;
    this._pickerID = disorderID;
    this._refreshPicker();
    var input = picker.down('.condition-name-input');
    if (input) {
      input.focus();
      input.select();
    }
  },

  _hasMondo: function (code) {
    return Object.keys(this._affectedNodes).some(function (id) { return mondoId(id) === code; });
  },

  _linkMondo: function (fromID, value, ontologyName) {
    var code = mondoId(value);
    if (!code) return 'Enter a MONDO code with seven digits.';
    if (fromID === 'affected' || mondoId(fromID) || !this._hasAffectedNodes(fromID)) return;
    if (this._hasMondo(code)) {
      return 'This MONDO code is already used in this pedigree. No diagnoses were merged.';
    }
    var toID = Disorder.sanitizeID(code);
    var label = this.getDisplayName(fromID);
    var fromKeys = [String(fromID), Disorder.desanitizeID(String(fromID)), label];
    var nodes = this._affectedNodes[fromID].slice();
    var before = [], after = [];
    // Verify every case before changing any; never overwrite conflicting clinical details.
    for (var i = 0; i < nodes.length; i++) {
      var node = editor.getNode(nodes[i]);
      if (!node || !node.getDisorders) continue;
      var disorders = node.getDisorders().slice();
      if (!disorders.some(function (d) { return String(d) === String(fromID); })) continue;
      var details = node.getDisorderDetails();
      var nextDetails = Object.assign({}, details);
      var keys = Object.keys(details).filter(function (key) { return fromKeys.indexOf(key) >= 0 || mondoId(key) === code; });
      var clinical = keys.length ? details[keys[0]] : {};
      if (keys.some(function (key) { return JSON.stringify(details[key]) !== JSON.stringify(clinical); })) {
        return 'This diagnosis has conflicting details. No changes were made.';
      }
      keys.forEach(function (key) { delete nextDetails[key]; });
      nextDetails[code] = Object.assign({}, clinical, { ontologyLabel: ontologyName || clinical.ontologyLabel || label });
      var oldOmim = omimId(fromID);
      if (oldOmim && !nextDetails[code].omim) nextDetails[code].omim = oldOmim;
      before.push({ id: nodes[i], disorders: disorders, details: details });
      after.push({ id: nodes[i], disorders: disorders.map(function (d) { return String(d) === String(fromID) ? toID : d; }), details: nextDetails });
    }
    if (!after.length) return;
    var info = editor.getPedigreeInfo();
    var oldInfo = info.get(), newInfo = info.get();
    newInfo.conditionColors[toID] = this.getObjectColor(fromID);
    delete newInfo.conditionColors[fromID];
    newInfo.conditionLabels[code] = label;
    var cascade = editor.getCascadeTestingDialog();
    var oldCascade = cascade.getPedigreeState();
    var newCascade = this._remapCascadeCondition(oldCascade, fromKeys, toID);
    var description = ui('condition.linked') + ': ' + label + ' (' + code + ')';
    // Use the selected OLS label immediately. The original chart label stays in conditionLabels.
    if (ontologyName) this._disorderCache[toID] = new Disorder(toID, ontologyName);
    this._closePicker();
    document.fire('pedigree:condition:link-mondo', {
      state: { nodes: after, info: newInfo, cascade: newCascade },
      previous: { nodes: before, info: oldInfo, cascade: newCascade ? oldCascade : null },
      _opxDesc: description
    });
  },

  _remapCascadeCondition: function (state, fromKeys, toID) {
    if (!state) return null;
    var changed = false;
    var remap = function (id) {
      if (fromKeys.indexOf(String(id)) < 0) return id;
      changed = true;
      return toID;
    };
    var condition = Array.isArray(state.condition) ? state.condition.map(remap) : remap(state.condition);
    // The dialog stores condition parameters separately for each inheritance mode.
    // Work on a copy so undo still has the original condition keys.
    var model = state.model && clone(state.model);
    var remapParams = function (params) {
      if (!params || typeof params !== 'object') return;
      var oldKey = fromKeys.find(function (key) { return Object.prototype.hasOwnProperty.call(params, key); });
      if (oldKey === undefined) return;
      params[toID] = params[oldKey];
      fromKeys.forEach(function (key) { delete params[key]; });
      changed = true;
    };
    if (model) {
      remapParams(model.conditionParams);
      Object.keys(model).forEach(function (mode) {
        remapParams(model[mode] && model[mode].conditionParams);
      });
    }
    return changed ? Object.assign({}, state, { condition: condition, model: model }) : null;
  },

  _applyMondoLink: function (memo) {
    var state = memo.state;
    state.nodes.forEach(function (entry) {
      var node = editor.getNode(entry.id);
      node.setDisorders(entry.disorders.slice());
      node.setDisorderDetails(entry.details);
      editor.getGraph().setProperties(entry.id, node.getProperties());
    });
    editor.getPedigreeInfo().load(state.info);
    if (state.cascade) editor.getCascadeTestingDialog().loadPedigreeState(clone(state.cascade));
    if (!memo.noUndoRedo) {
      editor.getActionStack().addState(
        { eventName: 'pedigree:condition:link-mondo', memo: { state: state, _opxDesc: memo._opxDesc } },
        { eventName: 'pedigree:condition:link-mondo', memo: { state: memo.previous } }
      );
    }
  },

  // -------------------------------------------------------------------------------------------
  // Renaming: every person with the condition gets the new name, keeping its colour and
  // diagnosis details. One undo step.

  _renameError: function (fromID, toID) {
    if (mondoId(toID)) return 'Use the MONDO search below to link a code.';
    if (toID === 'affected' || this._hasAffectedNodes(toID)) {
      return 'Another diagnosis already uses this name. No diagnoses were merged.';
    }
    // Removed diagnoses can still have details in imported or edited records.
    var toKey = Disorder.desanitizeID(String(toID));
    var conflict = this._affectedNodes[fromID].some(function (id) {
      var node = editor.getNode(id);
      var details = node && node.getDisorderDetails && node.getDisorderDetails();
      return details && (Object.prototype.hasOwnProperty.call(details, toID) ||
        Object.prototype.hasOwnProperty.call(details, toKey));
    });
    if (conflict) return 'This diagnosis has conflicting details. No changes were made.';
  },

  /**
   * @param {String} disorderID current id
   * @param {String} newName the name to show from now on
   */
  renameCondition: function (disorderID, newName) {
    newName = String(newName || '').replace(/\s+/g, ' ').trim();
    if (!this._hasAffectedNodes(disorderID)) return;
    var code = mondoId(disorderID);
    if (code) {
      var info = editor.getPedigreeInfo && editor.getPedigreeInfo();
      if (!info || !info.setConditionLabel) return;
      var canonical = this.getDisorder(disorderID).getName();
      var before = this.getDisplayName(disorderID);
      var label = newName === canonical || newName === code ? '' : newName;
      this._closePicker();
      info.setConditionLabel(code, label, ui('condition.renamed') + ' ' + before + ' → ' + (label || canonical));
      return;
    }
    if (!newName) return;
    var toID = Disorder.sanitizeID(newName);
    if (toID === disorderID) {
      this._closePicker();
      return;
    }
    var error = this._renameError(disorderID, toID);
    if (error) return error;
    var oldName = this.getDisorder(disorderID).getName();
    this._closePicker();
    document.fire('pedigree:condition:rename', {
      fromID: disorderID,
      toID: toID,
      nodes: this._affectedNodes[disorderID].slice(0),
      _opxDesc: ui('condition.renamed') + ' ' + oldName + ' → ' + newName
    });
  },

  _onRename: function (event) {
    var memo = event.memo || {};
    var fromID = memo.fromID, toID = memo.toID;
    if (!fromID || !toID || fromID === toID || !this._hasAffectedNodes(fromID)) return;
    if (mondoId(fromID) || this._renameError(fromID, toID)) return;

    // keep the colour: a chosen colour moves to the new name; an automatic one is reused
    var info = editor.getPedigreeInfo && editor.getPedigreeInfo();
    if (info && info.renameConditionColor) {
      info.renameConditionColor(fromID, toID);
    }
    if (!this._objectColors.hasOwnProperty(toID)) {
      this._objectColors[toID] = this.getObjectColor(fromID);
      this._autoColors[toID] = this._autoColors[fromID] || this._objectColors[toID];
    }

    // diagnosis details are keyed by condition name (or id)
    var fromKeys = [Disorder.desanitizeID(fromID), fromID, this.getDisorder(fromID).getName()];
    var toKey = Disorder.desanitizeID(toID);

    (memo.nodes || []).forEach(function (nodeID) {
      var node = editor.getNode(nodeID);
      if (!node || !node.getDisorders) return;
      var list = [];
      node.getDisorders().forEach(function (d) {
        var id = (d === fromID) ? toID : d;
        if (list.indexOf(id) === -1) list.push(id);
      });
      var details = node.getDisorderDetails ? node.getDisorderDetails() : {};
      fromKeys.forEach(function (k) {
        if (k && details.hasOwnProperty(k)) {
          if (!details.hasOwnProperty(toKey)) {
            details[toKey] = details[k];
            // A manually renamed diagnosis no longer has a verified identity.
            delete details[toKey].ontologyLabel;
            delete details[toKey].omim;
          }
          delete details[k];
        }
      });
      node.setDisorders(list);
      node.setDisorderDetails && node.setDisorderDetails(details);
      editor.getGraph().setProperties(nodeID, node.getProperties());
    });

    if (!memo.noUndoRedo && editor.getActionStack) {
      // Undo restores the saved state as a whole.
      editor.getActionStack().addState({ eventName: 'pedigree:condition:rename', memo: memo }, null);
    }
  },

  _refreshPicker: function () {
    if (!this._picker) return;
    if (!this._hasAffectedNodes(this._pickerID)) {
      this._closePicker();
      return;
    }
    var current = normalizeHex(this.getObjectColor(this._pickerID));
    var chosen = this._getChosenColor(this._pickerID);
    this._picker.select('.condition-color-swatch').each(function (sw) {
      if (sw.readAttribute('data-color') === current) {
        sw.addClassName('selected');
      } else {
        sw.removeClassName('selected');
      }
    });
    var custom = this._picker.down('.condition-color-custom');
    if (custom && current) custom.value = current.toLowerCase();
    var reset = this._picker.down('.condition-color-row .condition-color-reset');
    if (reset) reset.disabled = !chosen;
  },

  _closePicker: function () {
    if (this._disposeMondoSearch) {
      this._disposeMondoSearch();
      this._disposeMondoSearch = null;
    }
    if (this._picker) {
      this._picker.remove();
    }
    this._picker = null;
    this._pickerID = null;
  },

  _chooseColor: function (disorderID, color) {
    var info = editor.getPedigreeInfo && editor.getPedigreeInfo();
    if (!info) return;
    var name = this.getDisorder(disorderID).getName();
    info.setConditionColor(disorderID, color, ui('condition.changedColor') + ' ' + name);
  },

  setEnabled: function ($super, enabled) {
    this.setDisplayMode(enabled ? (this._displayMode === 'none' ? 'all' : (this._displayMode || 'all')) : 'none');
  },

  setDisplayMode: function (mode) {
    var normalized = (mode === 'cancers_only' || mode === 'none') ? mode : 'all';
    this._displayMode = normalized;
    this._enabled = normalized !== 'none';
    if (!this._enabled) {
      this._closePicker();
    }
    var _this = this;
    Object.keys(this._affectedNodes).forEach(function (id) {
      _this._placeItem(id);
    });
    this._applyVisibility();
  },

  getDisplayMode: function () {
    return this._displayMode || (this._enabled ? 'all' : 'none');
  },

  isDisorderVisible: function (disorderID) {
    var mode = this.getDisplayMode();
    if (mode === 'none') return false;
    if (mode === 'cancers_only') return this._isCancerDisorder(disorderID);
    return true;
  },

  setGroupCancers: function (enabled) {
    this._groupCancers = !!enabled;
    var _this = this;
    Object.keys(this._affectedNodes).forEach(function (id) {
      _this._placeItem(id);
    });
    this._applyVisibility();
  },

  isGroupingCancers: function () {
    return !!this._groupCancers;
  },

  _isCancerDisorder: function (disorderID) {
    var d = this._disorderCache && this._disorderCache[disorderID];
    var name = (d && d.getName && d.getName() !== 'loading...') ? d.getName() : Disorder.desanitizeID(disorderID);
    return isCancer(name);
  },

  _targetListFor: function (disorderID) {
    var mode = this.getDisplayMode();
    if ((mode === 'cancers_only' || (mode === 'all' && this._groupCancers)) && this._cancerList && this._isCancerDisorder(disorderID)) {
      return this._cancerList;
    }
    return this._list;
  },

  _placeItem: function (disorderID) {
    var item = this._getListElementForObjectWithID(disorderID);
    var targetList = this._targetListFor(disorderID);
    if (!item || !targetList || item.parentNode === targetList) {
      return false;
    }
    if (item.parentNode) {
      if (typeof item.parentNode.removeChild === 'function') {
        item.parentNode.removeChild(item);
      } else if (typeof item.remove === 'function') {
        item.remove();
      }
    }
    targetList.insert(item);
    return true;
  },

  _getListElementForObjectWithID: function ($super, id) {
    var el = $super(id);
    if (el) return el;
    var targetId = this._getPrefix() + '-' + id;
    var children = (this._cancerList && this._cancerList.childElements) ? this._cancerList.childElements() : [];
    for (var i = 0; i < children.length; i++) {
      if (children[i].id === targetId) return children[i];
    }
    return null;
  },

  _hasVisibleNode: function (id) {
    var nodes = this._affectedNodes[id];
    if (!nodes || !nodes.length) return false;
    for (var i = 0; i < nodes.length; i++) {
      if (this._isNodeVisibleOnChart(nodes[i])) return true;
    }
    return false;
  },

  _applyVisibility: function () {
    var mode = this.getDisplayMode();
    if (!this.isEnabled() || mode === 'none') {
      this._legendBox.hide();
      this._cancerLegendBox && this._cancerLegendBox.hide();
      return;
    }
    if (mode === 'cancers_only') {
      this._legendBox.hide();
      if (!this._cancerLegendBox) return;
      var hasVisibleCancers = false;
      for (var cid in this._affectedNodes) {
        if (!this._affectedNodes.hasOwnProperty(cid)) continue;
        if (this._isCancerDisorder(cid) && this._hasVisibleNode(cid)) {
          hasVisibleCancers = true;
          break;
        }
      }
      if (hasVisibleCancers) {
        this._cancerLegendBox.show();
      } else {
        this._cancerLegendBox.hide();
      }
      return;
    }
    if (!this._groupCancers || !this._cancerLegendBox) {
      this._cancerLegendBox && this._cancerLegendBox.hide();
      if (this._hasVisibleCases()) {
        this._legendBox.show();
      } else {
        this._legendBox.hide();
      }
      return;
    }
    var hasDisorders = false;
    var hasCancers = false;
    for (var id in this._affectedNodes) {
      if (!this._affectedNodes.hasOwnProperty(id)) continue;
      if (this._hasVisibleNode(id)) {
        if (this._isCancerDisorder(id)) {
          hasCancers = true;
        } else {
          hasDisorders = true;
        }
        if (hasDisorders && hasCancers) break;
      }
    }
    if (hasDisorders) {
      this._legendBox.show();
    } else {
      this._legendBox.hide();
    }
    if (hasCancers) {
      this._cancerLegendBox.show();
    } else {
      this._cancerLegendBox.hide();
    }
  },

  _getPrefix: function (id) {
    return 'disorder';
  },

  _nodeHasObject: function (node, id) {
    return !!(node && node.getDisorders && node.getDisorders().indexOf(id) !== -1);
  },

  _onObjectRemoved: function (disorderID) {
    delete this._autoColors[disorderID];
    if (this._pickerID === disorderID) this._closePicker();
  },

  /**
     * Returns the disorder object with the given ID. If object is not in cache yet
     * returns a newly created one which may have the disorder name & other attributes not loaded yet
     *
     * @method getDisorder
     * @return {Object}
     */
  getDisorder: function (disorderID) {
    if (!isInt(disorderID)) {
      disorderID = Disorder.sanitizeID(disorderID);
    }
    if (!this._disorderCache.hasOwnProperty(disorderID)) {
      var whenNameIsLoaded = function () {
        this._updateDisorderName(disorderID);
      };
      this._disorderCache[disorderID] = new Disorder(disorderID, null, whenNameIsLoaded.bind(this));
    }
    return this._disorderCache[disorderID];
  },

  /**
     * Registers an occurrence of a disorder. If disorder hasn't been documented yet,
     * designates a color for it.
     *
     * @method addCase
     * @param {Number|String} disorderID ID for this disorder taken from the OMIM database
     * @param {String} disorderName The name of the disorder
     * @param {Number} nodeID ID of the Person who has this disorder
     */
  addCase: function ($super, disorderID, disorderName, nodeID) {
    if (!this._disorderCache.hasOwnProperty(disorderID)) {
      this._disorderCache[disorderID] = new Disorder(disorderID, disorderName);
    }

    $super(disorderID, disorderName, nodeID);
    if ((this.getDisplayMode() === 'cancers_only' || this._groupCancers) && this._placeItem(disorderID)) {
      this._applyVisibility();
    }
  },

  /** Display text only. getDisorder() still supplies the original clinical concept. */
  getDisplayName: function (disorderID) {
    if (disorderID === 'affected') return ui('person.affected');
    var info = editor.getPedigreeInfo && editor.getPedigreeInfo();
    var label = info && info.getConditionLabel && info.getConditionLabel(disorderID);
    if (label) return label;
    var name = this.getDisorder(disorderID).getName();
    return name && name !== 'loading...' ? name : Disorder.desanitizeID(String(disorderID));
  },

  _applyDisplayNames: function () {
    var changed = false;
    Object.keys(this._affectedNodes).forEach(function (id) {
      var item = this._getListElementForObjectWithID(id);
      var name = item && item.down('.disorder-name');
      if (!name) return;
      var label = this.getDisplayName(id);
      if (name.textContent === label) return;
      name.textContent = label;
      changed = true;
    }, this);
    if (changed && editor.getView && editor.getView().updateAllLabels) editor.getView().updateAllLabels();
  },

  /**
     * Updates the displayed disorder name for the given disorder
     *
     * @method _updateDisorderName
     * @param {Number} disorderID The identifier of the disorder to update
     * @private
     */
  _updateDisorderName: function (disorderID) {
    var item = this._getListElementForObjectWithID(disorderID);
    var name = item && item.down('.disorder-name');
    if (name) {
      name.textContent = this.getDisplayName(disorderID);
    }
    if ((this.getDisplayMode() === 'cancers_only' || this._groupCancers) && this._placeItem(disorderID)) {
      this._applyVisibility();
    }
    var chosen = this._getChosenColor(disorderID);
    if (chosen) {
      this._setColor(disorderID, chosen);
    }
    if (window.editor && editor.getView && editor.getView().updateAllLabels) { editor.getView().updateAllLabels(); }
  },

  /**
     * Generate the element that will display information about the given disorder in the legend
     *
     * @method _generateElement
     * @param {Number} disorderID The id for the disorder, taken from the OMIM database
     * @param {String} name The human-readable disorder name
     * @return {HTMLLIElement} List element to be insert in the legend
     */
  _generateElement: function ($super, disorderID, name) {
    var chosen = this._getChosenColor(disorderID);
    if (chosen) {
      this._objectColors[disorderID] = chosen;
      document.fire('disorder:color', { 'id': disorderID, color: chosen });
    } else if (!this._objectColors.hasOwnProperty(disorderID)) {
      var color = this._generateColor(disorderID);
      this._objectColors[disorderID] = color;
      this._autoColors[disorderID] = color;
      document.fire('disorder:color', { 'id': disorderID, color: color });
    }

    var item = $super(disorderID, '');
    var label = item.down('.disorder-name');
    if (label) label.textContent = this.getDisplayName(disorderID) || name;
    var bubble = item.down('.disorder-color');
    if (bubble) {
      var _this = this;
      bubble.addClassName('editable-color');
      bubble.title = ui('condition.changeColor');
      var toggle = function (event) {
        event.stop();
        if (_this._picker && _this._pickerID === disorderID) {
          _this._closePicker();
        } else {
          _this._openPicker(disorderID, bubble);
        }
      };
      bubble.observe('click', toggle);
      var nameEl = item.down('.disorder-name');
      if (nameEl) {
        nameEl.addClassName('editable-name');
        nameEl.title = ui('condition.changeName');
        nameEl.observe('click', toggle);
      }
    }
    return item;
  },

  /**
     * Generates a CSS color.
     * Has preference for some predefined colors that can be distinguished in gray-scale
     * and are distint from gene colors.
     *
     * @method generateColor
     * @return {String} CSS color
     */
  _generateColor: function (disorderID) {
    if (this._objectColors.hasOwnProperty(disorderID)) {
      return this._objectColors[disorderID];
    }

    // check special disorder prefixes
    for (var i = 0; i < this._specialDisordersRegexps.length; i++) {
      if (disorderID.match(this._specialDisordersRegexps[i]) !== null) {
        for (var disorder in this._objectColors) {
          if (this._objectColors.hasOwnProperty(disorder)) {
            if (disorder.match(this._specialDisordersRegexps[i]) !== null) {
              return this._objectColors[disorder];
            }
          }
        }
        break;
      }
    }

    var usedColors = Object.values(this._objectColors),
      // Invitae palette: red first, then muted clinical colors
      prefColors = AUTO_ORDER.map(function (i) { return INVITAE_PALETTE[i]; });
    usedColors.each(function (color) {
      prefColors = prefColors.without(color);
    });
    if (disorderID == 'affected') {
      if (usedColors.indexOf(INVITAE_PALETTE[0]) > -1) {
        return '#990000';
      } else {
        return INVITAE_PALETTE[0];
      }
    }
    if (prefColors.length > 0) {
      return prefColors[0];
    } else {
      var randomColor = Raphael.getColor();
      while (randomColor == '#ffffff' || usedColors.indexOf(randomColor) != -1) {
        randomColor = '#' + ((1 << 24) * Math.random() | 0).toString(16);
      }
      return randomColor;
    }
  }
});

export default DisorgerLegend;
