import { t as ui, alertLocalized, importError, presetLabels } from 'pedigree/i18n';
import PedigreeImport from 'pedigree/model/import';
import PedigreeExport from 'pedigree/model/export';
import InvitaeConverter from 'pedigree/InvitaeConverter';
import DynamicPositionedGraph from 'pedigree/model/dynamicGraph';
import PedigreeEditorParameters from 'pedigree/pedigreeEditorParameters';
import { extractPedigreeXmlFromPdf } from 'pedigree/model/pdfEmbed';
import { computeStandardNumbering } from 'pedigree/model/nomenclature';
import {
  listPeople, getPartners, selectPart, extractPart, mergePedigrees, countPeople
} from 'pedigree/model/pedigreeSplitMerge';

/**
 * "Split or merge pedigrees" (Tools menu).
 *
 *  - Merge: reads a second pedigree (Progeny/Invitae XML, OPX JSON, GA4GH FHIR, PED, GEDCOM,
 *    BOADICEA or a PDF with embedded data) and joins it to the current one through a person
 *    drawn in both, or by making a couple of one person from each.
 *  - Split: keeps one part of the current pedigree around a person (family of origin,
 *    descendants, or one side of a couple), or downloads that part as a separate XML file.
 *
 * Both are single undoable steps. The editor draws one connected family, which is why a
 * merge always needs a link between the two pedigrees.
 *
 * @class SplitMergeDialog
 */

const splitMergeError = presetLabels('splitMergeError');

function detectType(content) {
  var t = content.trim();
  if (t.charAt(0) === '<') return 'invitae';
  if (t.charAt(0) === '{' || t.charAt(0) === '[') {
    try {
      var parsed = JSON.parse(t);
      if (parsed && (parsed.GG || (Array.isArray(parsed) && parsed.length && parsed[0].id !== undefined))) {
        return 'opx';
      }
    } catch (e) {}
    return 'GA4GH';
  }
  if (t.indexOf('0 HEAD') !== -1 || t.indexOf('0 @') !== -1) return 'gedcom';
  if (t.indexOf('BOADICEA') !== -1) return 'BOADICEA';
  return 'ped';
}

/** any supported text format -> serialized graph without layout helpers */
export function parsePedigreeText(content) {
  var type = detectType(content);
  var G;
  if (type === 'opx') {
    var parsed = JSON.parse(content.trim());
    G = PedigreeImport.initFromPhenotipsInternal(parsed.GG || parsed);
  } else if (type === 'invitae') {
    G = PedigreeImport.initFromInvitae(InvitaeConverter.sanitizeInvitaeXML(content));
  } else if (type === 'GA4GH') {
    G = PedigreeImport.initFromGA4GH(content);
  } else if (type === 'gedcom') {
    G = PedigreeImport.initFromGEDCOM(content, false, true);
  } else if (type === 'BOADICEA') {
    G = PedigreeImport.initFromBOADICEA(content, true);
  } else {
    G = PedigreeImport.initFromPED(content, true, false, true);
  }
  return JSON.parse(JSON.stringify(G.makeGWithCollapsedMultiRankEdges().serialize()));
}

function normalizeSearch(str) {
  var s = String(str || '').toLowerCase();
  if (s.normalize) {
    s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }
  return s;
}

function computeNumberingForGG(gg) {
  try {
    if (!gg) {
      return computeStandardNumbering(editor);
    }
    var tmp = DynamicPositionedGraph.makeEmpty(
      PedigreeEditorParameters.attributes.layoutRelativePersonWidth,
      PedigreeEditorParameters.attributes.layoutRelativeOtherWidth
    );
    tmp.fromCollapsedSerialization(gg);
    return computeStandardNumbering({
      getGraph: function() { return tmp; },
      getNode: function(id) {
        return {
          getX: function() { return tmp.DG.positions[id] || 0; },
          getY: function() { return (tmp.DG.ranks[id] || 0) * 100; },
          isVirtual: function() { return false; }
        };
      }
    });
  } catch (e) {
    return { byId: {} };
  }
}

function annotatePeople(people, ggOrNull) {
  var numbering = computeNumberingForGG(ggOrNull);
  var byId = (numbering && numbering.byId) || {};
  var enriched = people.map(function(p) {
    var info = byId[p.id];
    var copy = Object.assign({}, p);
    copy.pedigreeId = info ? info.label : '';
    copy._gen = info ? info.generation : 9999;
    copy._idx = info ? info.index : p.id;
    return copy;
  });
  enriched.sort(function(a, b) {
    return (a._gen - b._gen) || (a._idx - b._idx) || (a.id - b.id);
  });
  return enriched;
}

function personLabel(p) {
  var sex = p.gender === 'M' ? '♂' : (p.gender === 'F' ? '♀' : '◇');
  var idTag = (p.pedigreeId || ('#' + p.id)) + ' · ';
  var name = p.name || (ui('checklist.person') + ' #' + p.id);
  var label = idTag + sex + ' ' + name;
  if (p.birthYear) label += ' (' + p.birthYear + ')';
  if (p.externalID) label += ' [' + p.externalID + ']';
  if (p.isProband) label += ' — ' + ui('splitMerge.proband');
  return label;
}

function downloadText(text, fileName, mime) {
  var blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
  if (typeof window.saveAs === 'function') {
    window.saveAs(blob, fileName);
    return;
  }
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  setTimeout(function() { document.body.removeChild(a); URL.revokeObjectURL(url); }, 100);
}

var SplitMergeDialog = Class.create({

  initialize: function() {
    this.dialog = null;
    this._incoming = null;
    this._tab = 'merge';
  },

  show: function(tab) {
    var _this = this;
    if (this.dialog) this.hide();
    if (tab) this._tab = tab;
    this._incoming = null;

    var content = new Element('div', { 'class': 'splitmerge-content', 'data-no-translate': '1' });
    var tabs = new Element('div', { 'class': 'splitmerge-tabs', 'role': 'tablist' });
    var mergeTab = new Element('button', { 'type': 'button', 'class': 'splitmerge-tab', 'role': 'tab' })
      .update('<i class="fas fa-object-group"></i> ' + ui('splitMerge.mergeTab'));
    var splitTab = new Element('button', { 'type': 'button', 'class': 'splitmerge-tab', 'role': 'tab' })
      .update('<i class="fas fa-object-ungroup"></i> ' + ui('splitMerge.splitTab'));
    tabs.insert(mergeTab).insert(splitTab);
    content.insert(tabs);

    var mergePane = this._buildMergePane();
    var splitPane = this._buildSplitPane();
    content.insert(mergePane).insert(splitPane);

    var select = function(which) {
      _this._tab = which;
      mergePane.setStyle({ display: which === 'merge' ? '' : 'none' });
      splitPane.setStyle({ display: which === 'split' ? '' : 'none' });
      mergeTab[which === 'merge' ? 'addClassName' : 'removeClassName']('active');
      splitTab[which === 'split' ? 'addClassName' : 'removeClassName']('active');
      mergeTab.setAttribute('aria-selected', which === 'merge');
      splitTab.setAttribute('aria-selected', which === 'split');
    };
    mergeTab.observe('click', function() { select('merge'); });
    splitTab.observe('click', function() { select('split'); });
    select(this._tab);

    this.dialog = new PhenoTips.widgets.ModalPopup(content, {
      close: { method: function() { _this.hide(); }, keys: ['Esc'] }
    }, {
      extraClassName: 'splitmerge-modal-box',
      title: ui('menu.splitMerge'),
      displayCloseButton: true,
      removeOnClose: true
    });
    this.dialog.show();
  },

  hide: function() {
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
  },

  _currentGG: function() {
    return editor.getGraph().toCollapsedSerialization();
  },

  _field: function(labelText, control) {
    var wrap = new Element('div', { 'class': 'splitmerge-field' });
    wrap.insert(new Element('span', { 'class': 'splitmerge-label' }).update(ui(labelText)));
    wrap.insert(control);
    return wrap;
  },

  /**
   * Searchable dropdown (combobox) for picking a person by name, standard ID (e.g. II-3) or external ID.
   */
  _createPersonCombobox: function(people, selectedId, onChange) {
    var wrap = new Element('div', { 'class': 'splitmerge-combo' });
    var inputWrap = new Element('div', { 'class': 'splitmerge-combo-wrap' });
    var input = new Element('input', {
      'type': 'text',
      'class': 'splitmerge-combo-input',
      'autocomplete': 'off',
      'role': 'combobox',
      'aria-autocomplete': 'list',
      'aria-expanded': 'false',
      'placeholder': ui('splitMerge.lookup')
    });
    var toggleBtn = new Element('button', {
      'type': 'button',
      'class': 'splitmerge-combo-toggle',
      'tabindex': '-1',
      'title': ui('splitMerge.showAll')
    }).update('<i class="fas fa-chevron-down"></i>');
    inputWrap.insert(input).insert(toggleBtn);
    var list = new Element('div', { 'class': 'splitmerge-combo-list', 'role': 'listbox', 'style': 'display:none' });
    wrap.insert(inputWrap).insert(list);

    var items = [];
    var filtered = [];
    var activeIdx = -1;
    var isOpen = false;
    var currentValue = '';

    var findItem = function(idStr) {
      for (var i = 0; i < items.length; i++) {
        if (String(items[i].person.id) === String(idStr)) return items[i];
      }
      return null;
    };

    var syncInputText = function() {
      var found = findItem(currentValue);
      input.value = found ? found.label : '';
    };

    var updateActiveHighlight = function() {
      var opts = list.select('.splitmerge-combo-option');
      for (var i = 0; i < opts.length; i++) {
        if (i === activeIdx) {
          opts[i].addClassName('active');
          if (opts[i].scrollIntoView) opts[i].scrollIntoView({ block: 'nearest' });
        } else {
          opts[i].removeClassName('active');
        }
      }
    };

    var pick = function(id, fire) {
      currentValue = (id !== null && id !== undefined) ? String(id) : '';
      combo.value = currentValue;
      syncInputText();
      close(false);
      if (fire && typeof onChange === 'function') {
        onChange(currentValue);
      }
    };

    var renderList = function(query) {
      list.update('');
      var q = normalizeSearch(query).trim();
      var tokens = q ? q.split(/\s+/) : [];
      filtered = tokens.length === 0 ? items.slice() : items.filter(function(it) {
        for (var t = 0; t < tokens.length; t++) {
          if (it.searchKey.indexOf(tokens[t]) === -1) return false;
        }
        return true;
      });
      activeIdx = -1;
      if (filtered.length === 0) {
        list.insert(new Element('div', { 'class': 'splitmerge-combo-empty' }).update(ui('splitMerge.noMatch').escapeHTML()));
        return;
      }
      filtered.forEach(function(it, idx) {
        var opt = new Element('div', {
          'class': 'splitmerge-combo-option' + (String(it.person.id) === currentValue ? ' selected' : ''),
          'role': 'option',
          'data-id': it.person.id
        }).update(it.label.escapeHTML());
        if (String(it.person.id) === currentValue) {
          activeIdx = idx;
        }
        opt.observe('mousedown', function(ev) {
          ev.preventDefault();
          pick(it.person.id, true);
        });
        list.insert(opt);
      });
      updateActiveHighlight();
    };

    var open = function(showAll) {
      isOpen = true;
      list.setStyle({ display: '' });
      input.setAttribute('aria-expanded', 'true');
      renderList(showAll ? '' : input.value);
    };

    var close = function(restore) {
      isOpen = false;
      list.setStyle({ display: 'none' });
      input.setAttribute('aria-expanded', 'false');
      activeIdx = -1;
      if (restore) syncInputText();
    };

    input.observe('focus', function() {
      try { input.select(); } catch (e) {}
      open(true);
    });

    input.observe('click', function() {
      if (!isOpen) {
        try { input.select(); } catch (e) {}
        open(true);
      }
    });

    input.observe('input', function() {
      open(false);
    });

    input.observe('blur', function() {
      setTimeout(function() {
        if (!wrap.contains(document.activeElement)) {
          close(true);
        }
      }, 120);
    });

    input.observe('keydown', function(ev) {
      var key = ev.key || ev.keyCode;
      if (key === 'ArrowDown' || key === 40) {
        ev.preventDefault();
        if (!isOpen) {
          open(true);
        } else if (filtered.length > 0) {
          activeIdx = (activeIdx + 1) % filtered.length;
          updateActiveHighlight();
        }
      } else if (key === 'ArrowUp' || key === 38) {
        ev.preventDefault();
        if (!isOpen) {
          open(true);
        } else if (filtered.length > 0) {
          activeIdx = (activeIdx <= 0) ? filtered.length - 1 : activeIdx - 1;
          updateActiveHighlight();
        }
      } else if (key === 'Enter' || key === 13) {
        if (isOpen && filtered.length > 0) {
          ev.preventDefault();
          var target = filtered[activeIdx >= 0 ? activeIdx : 0];
          pick(target.person.id, true);
        }
      } else if (key === 'Escape' || key === 'Esc' || key === 27) {
        if (isOpen) {
          ev.stopPropagation();
          ev.preventDefault();
          close(true);
        }
      }
    });

    toggleBtn.observe('mousedown', function(ev) {
      ev.preventDefault();
    });
    toggleBtn.observe('click', function() {
      if (isOpen) {
        close(true);
      } else {
        input.focus();
        open(true);
      }
    });

    var combo = {
      element: wrap,
      value: '',
      setPeople: function(listPeopleArr, selId) {
        items = (listPeopleArr || []).map(function(p) {
          var label = personLabel(p);
          return {
            person: p,
            label: label,
            searchKey: normalizeSearch(label + ' #' + p.id + ' ' + (p.pedigreeId || '') + ' ' + (p.externalID || ''))
          };
        });
        var initial = (selId !== null && selId !== undefined) ? selId : (items.length ? items[0].person.id : '');
        pick(initial, false);
      },
      setValue: function(id, fire) {
        pick(id, !!fire);
      }
    };

    if (people) {
      combo.setPeople(people, selectedId);
    }
    return combo;
  },

  _radio: function(name, value, labelText, checked, hint) {
    var wrap = new Element('label', { 'class': 'splitmerge-radio' });
    var input = new Element('input', { 'type': 'radio', 'name': name, 'value': value });
    input.checked = !!checked;
    var text = new Element('span').update('<b>' + ui(labelText) + '</b>' +
      (hint ? '<br><small>' + ui(hint) + '</small>' : ''));
    wrap.insert(input).insert(text);
    return wrap;
  },

  _button: function(label, cls, handler) {
    var b = new Element('input', { 'type': 'button', 'value': ui(label), 'class': 'button ' + (cls || '') });
    b.observe('click', function() { handler(b); });
    return new Element('span', { 'class': 'buttonwrapper' }).insert(b);
  },

  // ------------------------------------------------------------------ merge

  _buildMergePane: function() {
    var _this = this;
    var pane = new Element('div', { 'class': 'splitmerge-pane splitmerge-merge' });
    pane.insert(new Element('p', { 'class': 'splitmerge-intro' }).update(ui('splitMerge.mergeIntro')));

    var text = new Element('textarea', { 'class': 'splitmerge-text', 'rows': 5,
      'placeholder': ui('splitMerge.paste') });
    pane.insert(text);

    var fileInput = new Element('input', { 'type': 'file', 'style': 'display:none',
      'accept': '.xml,.json,.ped,.ged,.gedcom,.boadicea,.txt,.pdf' });
    var status = new Element('div', { 'class': 'splitmerge-status' });
    var linkBox = new Element('div', { 'class': 'splitmerge-link', 'style': 'display:none' });

    var incomingPeople = [];
    var readText = function() {
      status.removeClassName('error');
      try {
        if (!text.value.trim()) throw ui('importDialog.empty');
        _this._incoming = parsePedigreeText(text.value);
      } catch (err) {
        _this._incoming = null;
        incomingPeople = [];
        linkBox.setStyle({ display: 'none' });
        status.addClassName('error');
        status.update((ui('splitMerge.readError') + importError(String(err))).escapeHTML());
        return;
      }
      status.update(ui('splitMerge.readCount', { count: countPeople(_this._incoming) }).escapeHTML());
      incomingPeople = annotatePeople(listPeople(_this._incoming), _this._incoming);
      otherCombo.setPeople(incomingPeople, null);
      autoMatch();
      linkBox.setStyle({ display: '' });
    };

    fileInput.observe('change', function() {
      var f = fileInput.files && fileInput.files[0];
      if (!f) return;
      var fr = new FileReader();
      if (f.name.toLowerCase().endsWith('.pdf')) {
        fr.onload = function(e) {
          extractPedigreeXmlFromPdf(e.target.result).then(function(xml) {
            if (!xml) {
              status.addClassName('error');
              status.update(ui('importDialog.pdfNoData').escapeHTML());
              return;
            }
            text.value = xml;
            readText();
          });
        };
        fr.readAsArrayBuffer(f);
      } else {
        fr.onload = function(e) { text.value = e.target.result; readText(); };
        fr.readAsText(f, 'UTF-8');
      }
      try { fileInput.value = ''; } catch (e) {}
    });

    var actions = new Element('div', { 'class': 'splitmerge-actions' });
    actions.insert(this._button('splitMerge.selectFile', 'secondary', function() { fileInput.click(); }));
    actions.insert(this._button('splitMerge.read', '', readText));
    pane.insert(fileInput).insert(actions).insert(status);

    // how the two pedigrees connect
    var people = annotatePeople(listPeople(this._currentGG()), null);
    var proband = people.filter(function(p) { return p.isProband; })[0];
    var thisCombo = this._createPersonCombobox(people, proband ? proband.id : null, function() { autoMatch(); });
    var otherCombo = this._createPersonCombobox([], null);

    // pick the same name in both pedigrees when there is one
    var autoMatch = function() {
      if (!_this._incoming) return;
      var mine = people.filter(function(p) { return String(p.id) === thisCombo.value; })[0];
      if (!mine || !mine.name) return;
      var match = incomingPeople.filter(function(p) {
        return p.name && p.name.toLowerCase() === mine.name.toLowerCase();
      })[0];
      if (match) otherCombo.setValue(match.id);
    };

    linkBox.insert(new Element('div', { 'class': 'splitmerge-section' }).update(ui('splitMerge.connection')));
    linkBox.insert(this._radio('splitmerge-linktype', 'same', 'splitMerge.same', true,
      'splitMerge.sameHint'));
    linkBox.insert(this._radio('splitmerge-linktype', 'partners', 'splitMerge.partners', false,
      'splitMerge.partnerHint'));
    linkBox.insert(this._field('splitMerge.current', thisCombo.element));
    linkBox.insert(this._field('splitMerge.incoming', otherCombo.element));

    var mergeActions = new Element('div', { 'class': 'splitmerge-actions' });
    mergeActions.insert(this._button('splitMerge.merge', '', function() {
      var typeInput = linkBox.down('input[name="splitmerge-linktype"]:checked');
      var link = {
        type: typeInput ? typeInput.value : 'same',
        baseId: parseInt(thisCombo.value, 10),
        incomingId: parseInt(otherCombo.value, 10)
      };
      var merged;
      try {
        merged = mergePedigrees(_this._currentGG(), _this._incoming, link).gg;
      } catch (err) {
        alertLocalized(ui('splitMerge.mergeError') + splitMergeError(String(err)));
        return;
      }
      try {
        editor.getSaveLoadEngine().createGraphFromSplitMerge(merged);
      } catch (err) {
        alertLocalized(ui('splitMerge.mergeError') + splitMergeError(String(err)));
        return;
      }
      _this.hide();
    }));
    linkBox.insert(mergeActions);
    pane.insert(linkBox);
    return pane;
  },

  // ------------------------------------------------------------------ split

  _buildSplitPane: function() {
    var _this = this;
    var gg = this._currentGG();
    var people = annotatePeople(listPeople(gg), null);
    var total = countPeople(gg);
    var pane = new Element('div', { 'class': 'splitmerge-pane splitmerge-split' });
    pane.insert(new Element('p', { 'class': 'splitmerge-intro' }).update(ui('splitMerge.splitIntro')));

    var proband = people.filter(function(p) { return p.isProband; })[0];
    var personCombo = this._createPersonCombobox(people, proband ? proband.id : null, function() { refresh(); });
    pane.insert(this._field('splitMerge.around', personCombo.element));

    var modes = new Element('div', { 'class': 'splitmerge-modes' });
    modes.insert(this._radio('splitmerge-mode', 'origin', 'splitMerge.origin', true,
      'splitMerge.originHint'));
    modes.insert(this._radio('splitmerge-mode', 'descendants', 'splitMerge.descendants', false,
      'splitMerge.descendantsHint'));
    var sideRadio = this._radio('splitmerge-mode', 'side', 'splitMerge.side', false,
      'splitMerge.sideHint');
    modes.insert(sideRadio);
    var partnerSel = new Element('select', { 'class': 'splitmerge-select' });
    var partnerField = this._field('splitMerge.partner', partnerSel);
    partnerField.addClassName('splitmerge-partner');
    modes.insert(partnerField);
    pane.insert(modes);

    var preview = new Element('div', { 'class': 'splitmerge-preview' });
    pane.insert(preview);

    var current = null;
    var refresh = function() {
      var personId = parseInt(personCombo.value, 10);
      var partners = getPartners(gg, personId).filter(function(c) { return c.partnerId !== null; });
      var byId = {};
      people.forEach(function(p) { byId[p.id] = p; });
      var prevPartner = partnerSel.value;
      partnerSel.update('');
      partners.forEach(function(c) {
        var p = byId[c.partnerId];
        if (!p) return;
        partnerSel.insert(new Element('option', { 'value': c.partnerId }).update(personLabel(p).escapeHTML()));
      });
      if (prevPartner) partnerSel.value = prevPartner;
      var sideInput = sideRadio.down('input');
      sideInput.disabled = partnerSel.options.length === 0;
      partnerSel.disabled = sideInput.disabled;
      var modeInput = modes.down('input[name="splitmerge-mode"]:checked');
      if (sideInput.disabled && modeInput === sideInput) {
        modes.down('input[value="origin"]').checked = true;
        modeInput = modes.down('input[value="origin"]');
      }
      partnerField.setStyle({ opacity: sideInput.disabled ? '0.5' : '1' });

      current = null;
      preview.removeClassName('error');
      try {
        var mode = modeInput.value;
        var keep = selectPart(gg, mode, personId, mode === 'side' ? parseInt(partnerSel.value, 10) : undefined);
        current = extractPart(gg, keep, personId);
      } catch (err) {
        preview.addClassName('error');
        preview.update(splitMergeError(String(err)).escapeHTML());
        return;
      }
      var kept = listPeople(current);
      var names = kept.map(function(p) { return p.name || (ui('checklist.person') + ' #' + p.id); });
      var shown = names.slice(0, 15).join(', ') + (names.length > 15 ? ', …' : '');
      preview.update('<b>' + (ui('splitMerge.keeps') + ' ' + kept.length + ' ' + ui('search.ofTotal', { count: total })).escapeHTML() +
        '</b>: ' + shown.escapeHTML());
      if (kept.length >= total) {
        preview.insert(new Element('div', { 'class': 'splitmerge-note' }).update(ui('splitMerge.whole').escapeHTML()));
      }
    };
    partnerSel.observe('change', refresh);
    modes.select('input[name="splitmerge-mode"]').each(function(r) { r.observe('click', refresh); });
    refresh();

    var actions = new Element('div', { 'class': 'splitmerge-actions' });
    actions.insert(this._button('splitMerge.keep', '', function() {
      if (!current) return;
      try {
        editor.getSaveLoadEngine().createGraphFromSplitMerge(current);
      } catch (err) {
        alertLocalized(ui('splitMerge.splitError') + splitMergeError(String(err)));
        return;
      }
      _this.hide();
    }));
    actions.insert(this._button('splitMerge.download', 'secondary', function() {
      if (!current) return;
      try {
        downloadText(_this._partAsXML(current), 'open-pedigree-part.xml', 'application/xml;charset=utf-8');
      } catch (err) {
        alertLocalized(ui('splitMerge.splitError') + splitMergeError(String(err)));
      }
    }));
    pane.insert(actions);
    return pane;
  },

  /** a part of the pedigree as Progeny/Invitae XML, without touching the open pedigree */
  _partAsXML: function(partGG) {
    var tmp = DynamicPositionedGraph.makeEmpty(PedigreeEditorParameters.attributes.layoutRelativePersonWidth,
      PedigreeEditorParameters.attributes.layoutRelativeOtherWidth);
    tmp.fromCollapsedSerialization(partGG);
    // cascade choices refer to people of the whole pedigree: not saved with the part
    return PedigreeExport.exportAsInvitae(tmp.DG, 'all', { skipCascade: true });
  }
});

export default SplitMergeDialog;
