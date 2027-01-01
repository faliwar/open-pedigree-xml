import { translate } from 'pedigree/i18n';
import { mondoId } from 'pedigree/model/conditionIds';
import { isRealPerson } from 'pedigree/model/kinship';
import { computeStandardNumbering } from 'pedigree/model/nomenclature';
import { applyPhenotypeChecklist, fetchPhenotypeChecklist, phenotypeStatus } from 'pedigree/model/phenotypeChecklist';
import { createHpoLink } from 'pedigree/view/ontologyLink';

var cache = new Map();
var currentDialog = null;

function element(tag, className, label) {
  var node = document.createElement(tag);
  if (className) node.className = className;
  if (label !== undefined) node.textContent = label;
  return node;
}

function option(select, value, label) {
  var node = element('option', null, label);
  node.value = value;
  select.appendChild(node);
}

function addButton(container, label, handler, primary) {
  var wrapper = element('span', 'buttonwrapper');
  var node = element('button', primary ? 'button opx-hpo-checklist-primary' : 'button secondary', translate(label));
  node.type = 'button';
  node.addEventListener('click', handler);
  wrapper.appendChild(node);
  container.appendChild(wrapper);
  return node;
}

function field(wrapper, text, control) {
  var label = element('label', 'opx-hpo-checklist-field');
  label.append(element('span', null, translate(text)), control);
  wrapper.appendChild(label);
}

function records(ed) {
  var graph = ed.getGraph();
  var numbers = computeStandardNumbering(ed).byId;
  var people = new Map();
  var diseases = new Map();
  for (var id = 0; id <= graph.getMaxNodeId(); id++) {
    if (!isRealPerson(graph, id)) continue;
    var person = ed.getNode(id);
    if (!person || (person.isVirtual && person.isVirtual())) continue;
    var name = person.getName && person.getName();
    var number = numbers[id] && numbers[id].label;
    people.set(id, { node: person, label: [number, name].filter(Boolean).join(' · ') || translate('Person') + ' #' + id });
    (person.getDisorders() || []).forEach(function(key) {
      var code = mondoId(key);
      if (!code || diseases.has(code)) return;
      var disease = ed.getDisorderLegend().getDisorder(key);
      var label = disease && disease.getName();
      diseases.set(code, label && label !== 'loading...' && label !== code ? label + ' (' + code + ')' : code);
    });
  }
  return { people: people, diseases: diseases, graph: graph };
}

export function showPhenotypeChecklist(ed, personId) {
  if (currentDialog) return;
  var data = records(ed);
  var content = element('div', 'opx-hpo-checklist');
  content.setAttribute('data-no-translate', '1');
  var intro = element('p', 'opx-hpo-checklist-note', translate('Review findings for a diagnosis without assigning it to this person. The list does not confirm or rule out a diagnosis.'));
  content.appendChild(intro);
  var controls = element('div', 'opx-hpo-checklist-controls');
  var personSelect = element('select', 'opx-hpo-person');
  data.people.forEach(function(entry, id) { option(personSelect, String(id), entry.label); });
  var initialPerson = data.people.has(personId) ? personId : data.graph.getProbandId();
  if (data.people.has(initialPerson)) personSelect.value = String(initialPerson);
  field(controls, 'Person to review', personSelect);
  var diseaseSelect = element('select', 'opx-hpo-disease');
  [...data.diseases.entries()].sort(function(a, b) { return a[1].localeCompare(b[1]); })
    .forEach(function([id, label]) { option(diseaseSelect, id, label); });
  field(controls, 'Reference diagnosis (MONDO)', diseaseSelect);
  content.appendChild(controls);

  var lookup = element('div', 'opx-hpo-checklist-actions');
  var loadButton = addButton(lookup, 'Load HPO checklist', load);
  lookup.appendChild(element('small', null, translate('Only the public MONDO code is sent to Monarch. No person or pedigree data are sent.')));
  content.appendChild(lookup);
  var status = element('p', 'opx-hpo-checklist-note');
  status.setAttribute('role', 'status');
  content.appendChild(status);
  var search = element('input', 'opx-hpo-checklist-filter');
  search.type = 'search';
  search.placeholder = translate('Filter by HPO name or code');
  search.setAttribute('aria-label', search.placeholder);
  search.hidden = true;
  content.appendChild(search);
  var list = element('div', 'opx-hpo-checklist-rows');
  list.hidden = true;
  content.appendChild(list);
  var footer = element('div', 'opx-hpo-checklist-actions opx-hpo-checklist-footer');
  var saveButton = addButton(footer, 'Apply findings', save, true);
  addButton(footer, 'Close', close);
  content.appendChild(footer);

  var result = null;
  var activeRequest = null;
  var edits = new Map();
  var initial = new Map();
  var previousPerson = personSelect.value;
  var previousDisease = diseaseSelect.value;
  var closed = false;
  var confirmDiscard = function() {
    return !edits.size || window.confirm(translate('Discard unapplied checklist changes?'));
  };

  function resetPerson() {
    edits.clear();
    initial.clear();
    var person = data.people.get(Number(personSelect.value));
    if (person && result) {
      var present = person.node.getHPO(), absent = person.node.getHPOAbsent();
      result.terms.forEach(function(term) { initial.set(term.id, phenotypeStatus(term.id, present, absent)); });
    }
    render();
  }

  function render() {
    list.replaceChildren();
    search.hidden = list.hidden = !result || !result.terms.length;
    saveButton.disabled = edits.size === 0;
    if (!result || !result.terms.length) return;
    var query = search.value.trim().toLowerCase();
    var shown = result.terms.filter(function(t) {
      return (t.label + ' ' + t.id).toLowerCase().includes(query);
    });
    // Keep the rows in place while the user selects a value. Sort recorded entries on render.
    shown.sort(function(a, b) {
      return Number(initial.get(a.id) === 'unreviewed') - Number(initial.get(b.id) === 'unreviewed');
    });
    if (!shown.length) list.appendChild(element('p', 'opx-hpo-checklist-note', translate('No matching HPO terms.')));
    shown.forEach(function(term) {
      var row = element('div', 'opx-hpo-checklist-row');
      var link = createHpoLink(term.id, term.label);
      var title = element('div');
      title.append(link || element('span', null, term.label), element('small', null, term.id));
      var answer = element('select');
      answer.setAttribute('aria-label', term.label + ' (' + term.id + ')');
      var original = initial.get(term.id) || 'unreviewed';
      if (original === 'conflict') option(answer, 'conflict', translate('Conflicting records'));
      option(answer, 'unreviewed', translate('Not assessed'));
      option(answer, 'present', translate('Present'));
      option(answer, 'absent', translate('Absent (assessed)'));
      answer.value = edits.get(term.id) || original;
      answer.addEventListener('change', function() {
        if (answer.value === original) edits.delete(term.id);
        else edits.set(term.id, answer.value);
        saveButton.disabled = edits.size === 0;
      });
      row.append(title, answer);
      list.appendChild(row);
    });
  }

  async function load() {
    if (activeRequest || !diseaseSelect.value || !confirmDiscard()) return;
    var id = diseaseSelect.value;
    result = null;
    resetPerson();
    if (cache.has(id)) {
      accept(cache.get(id));
      return;
    }
    var request = new AbortController();
    activeRequest = request;
    loadButton.disabled = true;
    status.textContent = translate('Loading HPO annotations from Monarch…');
    var timer = setTimeout(function() { request.abort(); }, 15000);
    try {
      var loaded = await fetchPhenotypeChecklist(id, fetch, request.signal);
      if (closed || activeRequest !== request) return;
      if (cache.size >= 20) cache.delete(cache.keys().next().value);
      cache.set(id, loaded);
      accept(loaded);
    } catch (error) {
      if (!closed && activeRequest === request) status.textContent = translate('Could not load HPO annotations. Try again later.');
    } finally {
      clearTimeout(timer);
      if (activeRequest === request) {
        activeRequest = null;
        loadButton.disabled = false;
      }
    }
  }

  function accept(loaded) {
    result = loaded;
    var message = loaded.terms.length
      ? loaded.terms.length + ' ' + translate('HPO terms from Monarch (direct annotations)')
      : translate('No direct HPO annotations for this MONDO code in Monarch.');
    if (loaded.truncated) message += ' ' + translate('The list is partial.');
    status.textContent = message;
    resetPerson();
  }

  function save() {
    var id = Number(personSelect.value);
    var person = data.people.get(id);
    if (!edits.size || !person) return;
    // Do not apply to a different person if the chart changed while this dialog was open.
    if (data.graph !== ed.getGraph() || ed.getNode(id) !== person.node) {
      status.textContent = translate('The pedigree changed. Reopen this checklist before applying findings.');
      return;
    }
    var next = applyPhenotypeChecklist(person.node.getHPO(), person.node.getHPOAbsent(), edits);
    result.terms.forEach(function(term) {
      if (edits.has(term.id) && edits.get(term.id) !== 'unreviewed') ed.getHPOLegend().rememberTerm(term.id, term.label);
    });
    document.fire('pedigree:node:setproperty', {
      nodeID: id, properties: { setHPO: next.present, setHPOAbsent: next.absent }
    });
    edits.clear();
    close();
  }

  function close() {
    if (closed || !confirmDiscard()) return;
    closed = true;
    if (activeRequest) activeRequest.abort();
    var modal = currentDialog;
    currentDialog = null;
    modal.close();
    if (modal.dialog && modal.dialog.parentNode) modal.dialog.remove();
  }

  personSelect.addEventListener('change', function() {
    if (!confirmDiscard()) { personSelect.value = previousPerson; return; }
    previousPerson = personSelect.value;
    resetPerson();
  });
  diseaseSelect.addEventListener('change', function() {
    if (!confirmDiscard()) { diseaseSelect.value = previousDisease; return; }
    previousDisease = diseaseSelect.value;
    if (activeRequest) activeRequest.abort();
    activeRequest = null;
    loadButton.disabled = false;
    status.textContent = '';
    search.value = '';
    result = null;
    resetPerson();
  });
  search.addEventListener('input', render);
  if (!data.people.size || !data.diseases.size) {
    controls.hidden = lookup.hidden = true;
    status.textContent = translate('Record a diagnosis with a MONDO code in the pedigree to use this checklist.');
  }
  resetPerson();
  currentDialog = new PhenoTips.widgets.ModalPopup(content, {
    close: { method: close, keys: ['Esc'] }
  }, {
    extraClassName: 'opx-hpo-checklist-modal', title: translate('HPO checklist'), displayCloseButton: false, removeOnClose: true
  });
  currentDialog.show();
}
