import { t } from 'pedigree/i18n';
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
  var node = element('button', primary ? 'button opx-hpo-checklist-primary' : 'button secondary', label);
  node.type = 'button';
  node.addEventListener('click', handler);
  wrapper.appendChild(node);
  container.appendChild(wrapper);
  return node;
}

function field(wrapper, text, control) {
  var label = element('label', 'opx-hpo-checklist-field');
  label.append(element('span', null, text), control);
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
    people.set(id, { node: person, label: [number, name].filter(Boolean).join(' · ') || t('checklist.person') + ' #' + id });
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
  var intro = element('p', 'opx-hpo-checklist-note', t('checklist.description'));
  content.appendChild(intro);
  var controls = element('div', 'opx-hpo-checklist-controls');
  var personSelect = element('select', 'opx-hpo-person');
  data.people.forEach(function(entry, id) { option(personSelect, String(id), entry.label); });
  var initialPerson = data.people.has(personId) ? personId : data.graph.getProbandId();
  if (data.people.has(initialPerson)) personSelect.value = String(initialPerson);
  field(controls, t('checklist.review'), personSelect);
  var diseaseSelect = element('select', 'opx-hpo-disease');
  [...data.diseases.entries()].sort(function(a, b) { return a[1].localeCompare(b[1]); })
    .forEach(function([id, label]) { option(diseaseSelect, id, label); });
  field(controls, t('checklist.reference'), diseaseSelect);
  content.appendChild(controls);

  var lookup = element('div', 'opx-hpo-checklist-actions');
  var loadButton = addButton(lookup, t('checklist.load'), load);
  lookup.appendChild(element('small', null, t('checklist.privacy')));
  content.appendChild(lookup);
  var status = element('p', 'opx-hpo-checklist-note');
  status.setAttribute('role', 'status');
  content.appendChild(status);
  var search = element('input', 'opx-hpo-checklist-filter');
  search.type = 'search';
  search.placeholder = t('checklist.filter');
  search.setAttribute('aria-label', search.placeholder);
  search.hidden = true;
  content.appendChild(search);
  var list = element('div', 'opx-hpo-checklist-rows');
  list.hidden = true;
  content.appendChild(list);
  var footer = element('div', 'opx-hpo-checklist-actions opx-hpo-checklist-footer');
  var saveButton = addButton(footer, t('checklist.apply'), save, true);
  addButton(footer, t('common.close'), close);
  content.appendChild(footer);

  var result = null;
  var activeRequest = null;
  var edits = new Map();
  var initial = new Map();
  var previousPerson = personSelect.value;
  var previousDisease = diseaseSelect.value;
  var closed = false;
  var confirmDiscard = function() {
    return !edits.size || window.confirm(t('checklist.discard'));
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
    var shown = result.terms.filter(function(term) {
      return (term.label + ' ' + term.id).toLowerCase().includes(query);
    });
    // Keep the rows in place while the user selects a value. Sort recorded entries on render.
    shown.sort(function(a, b) {
      return Number(initial.get(a.id) === 'unreviewed') - Number(initial.get(b.id) === 'unreviewed');
    });
    if (!shown.length) list.appendChild(element('p', 'opx-hpo-checklist-note', t('checklist.noMatches')));
    shown.forEach(function(term) {
      var row = element('div', 'opx-hpo-checklist-row');
      var link = createHpoLink(term.id, term.label);
      var title = element('div');
      title.append(link || element('span', null, term.label), element('small', null, term.id));
      var answer = element('select');
      answer.setAttribute('aria-label', term.label + ' (' + term.id + ')');
      var original = initial.get(term.id) || 'unreviewed';
      if (original === 'conflict') option(answer, 'conflict', t('checklist.conflict'));
      option(answer, 'unreviewed', t('checklist.unreviewed'));
      option(answer, 'present', t('checklist.present'));
      option(answer, 'absent', t('checklist.absent'));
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
    status.textContent = t('checklist.loading');
    var timer = setTimeout(function() { request.abort(); }, 15000);
    try {
      var loaded = await fetchPhenotypeChecklist(id, fetch, request.signal);
      if (closed || activeRequest !== request) return;
      if (cache.size >= 20) cache.delete(cache.keys().next().value);
      cache.set(id, loaded);
      accept(loaded);
    } catch (error) {
      if (!closed && activeRequest === request) status.textContent = t('checklist.loadFailed');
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
      ? t('checklist.terms', { count: loaded.terms.length })
      : t('checklist.empty');
    if (loaded.truncated) message += ' ' + t('checklist.partial');
    status.textContent = message;
    resetPerson();
  }

  function save() {
    var id = Number(personSelect.value);
    var person = data.people.get(id);
    if (!edits.size || !person) return;
    // Do not apply to a different person if the chart changed while this dialog was open.
    if (data.graph !== ed.getGraph() || ed.getNode(id) !== person.node) {
      status.textContent = t('checklist.changed');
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
    status.textContent = t('checklist.noDiagnosis');
  }
  resetPerson();
  currentDialog = new PhenoTips.widgets.ModalPopup(content, {
    close: { method: close, keys: ['Esc'] }
  }, {
    extraClassName: 'opx-hpo-checklist-modal', title: t('checklist.title'), displayCloseButton: false, removeOnClose: true
  });
  currentDialog.show();
  currentDialog.dialog.setAttribute('data-no-translate', '1');
}
