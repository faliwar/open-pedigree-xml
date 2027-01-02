import test from 'node:test';
import assert from 'node:assert/strict';

// Minimal PrototypeJS-like Class/Element/DOM stubs to exercise real view modules in Node
globalThis.Class = {
  create(parentOrMethods, maybeMethods) {
    const hasParent = typeof parentOrMethods === 'function';
    const parent = hasParent ? parentOrMethods : null;
    const methods = hasParent ? maybeMethods : parentOrMethods;

    const ctor = function () {
      if (this.initialize) {
        this.initialize.apply(this, arguments);
      }
    };

    if (parent) {
      ctor.prototype = Object.create(parent.prototype);
      ctor.prototype.constructor = ctor;
    }

    for (const [name, fn] of Object.entries(methods)) {
      if (typeof fn === 'function' && parent && typeof parent.prototype[name] === 'function') {
        const superFn = parent.prototype[name];
        const params = fn.toString().match(/^[^(]*\(([^)]*)\)/);
        const firstArg = params && params[1] ? params[1].split(',')[0].trim() : '';
        if (firstArg === '$super') {
          ctor.prototype[name] = function (...args) {
            return fn.call(this, superFn.bind(this), ...args);
          };
          continue;
        }
      }
      ctor.prototype[name] = fn;
    }
    ctor.addMethods = methods => Object.assign(ctor.prototype, methods);
    return ctor;
  }
};

if (!Array.prototype.without) {
  Array.prototype.without = function (...values) {
    return this.filter((item) => !values.includes(item));
  };
}
if (!Array.prototype.each) {
  Array.prototype.each = Array.prototype.forEach;
}
if (!String.prototype.escapeHTML) {
  String.prototype.escapeHTML = function () {
    return String(this).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  };
}

class FakeElement {
  constructor(tagName, attrs = {}) {
    this.tagName = String(tagName || 'div').toUpperCase();
    this.attributes = { ...attrs };
    this.id = attrs.id || '';
    this.className = attrs.class || '';
    this.title = attrs.title || '';
    this.value = attrs.value || '';
    this.checked = false;
    this.selected = false;
    this.focused = false;
    this.style = { display: '' };
    this.children = [];
    this.parentNode = null;
    this.textContent = '';
    this._listeners = {};
    if (this.id) {
      domById.set(this.id, this);
    }
  }
  visible() {
    return this.style.display !== 'none';
  }
  focus() {
    this.focused = true;
  }
  show() {
    this.style.display = '';
    return this;
  }
  hide() {
    this.style.display = 'none';
    return this;
  }
  update(html) {
    this.children = [];
    this.textContent = String(html ?? '');
    return this;
  }
  insert(arg) {
    if (arg && typeof arg === 'object' && !(arg instanceof FakeElement) && arg.top) {
      arg.top.parentNode = this;
      this.children.unshift(arg.top);
      registerSubtree(arg.top);
      return this;
    }
    if (arg instanceof FakeElement) {
      arg.parentNode = this;
      this.children.push(arg);
      registerSubtree(arg);
    }
    return this;
  }
  remove() {
    if (this.id && domById.get(this.id) === this) {
      domById.delete(this.id);
    }
    if (this.parentNode) {
      this.parentNode.children = this.parentNode.children.filter((c) => c !== this);
      this.parentNode = null;
    }
  }
  childElements() {
    return this.children.slice();
  }
  down(selector) {
    const matchClass = selector.startsWith('.') ? selector.slice(1) : null;
    const queue = [...this.children];
    while (queue.length > 0) {
      const cur = queue.shift();
      if (matchClass && cur.className.split(/\s+/).includes(matchClass)) {
        return cur;
      }
      queue.push(...cur.children);
    }
    return null;
  }
  select() {
    return [];
  }
  addClassName(cls) {
    const parts = new Set(this.className.split(/\s+/).filter(Boolean));
    parts.add(cls);
    this.className = [...parts].join(' ');
  }
  removeClassName(cls) {
    this.className = this.className.split(/\s+/).filter((c) => c && c !== cls).join(' ');
  }
  writeAttribute(k, v) {
    this.attributes[k] = v;
    return this;
  }
  readAttribute(k) {
    return this.attributes[k];
  }
  setStyle(styles) {
    Object.assign(this.style, styles);
    return this;
  }
  observe(evt, fn) {
    (this._listeners[evt] = this._listeners[evt] || []).push(fn);
    return this;
  }
}

const domById = new Map();
function registerSubtree(el) {
  if (el.id) domById.set(el.id, el);
  el.children.forEach(registerSubtree);
}

globalThis.Element = Object.assign(FakeElement, {
  observe(el, evt, fn) {
    if (el && el.observe) el.observe(evt, fn);
  }
});
globalThis.$ = (id) => (typeof id === 'string' ? domById.get(id) || null : id);
globalThis.$$ = () => ({ invoke() {} });

globalThis.document = {
  documentElement: { getAttribute: () => 'en' },
  body: new FakeElement('body'),
  observe() {},
  fire() {},
  querySelectorAll() {
    return [];
  }
};

const storage = new Map();
globalThis.localStorage = {
  getItem: (k) => (storage.has(k) ? storage.get(k) : null),
  setItem: (k, v) => storage.set(k, String(v)),
  clear: () => storage.clear()
};

const { default: PedigreeEditorParameters } = await import('../src/script/pedigreeEditorParameters.js');
const { default: PedigreeOverlay } = await import('../src/script/view/pedigreeOverlay.js');
const { default: DisorderLegend } = await import('../src/script/view/disorderLegend.js');
const { default: LabelOptionsSelector } = await import('../src/script/view/labelOptionsSelector.js');
const { t: ui } = await import('../src/script/i18n.js');

function createMockPaper() {
  const elements = [];
  const makeEl = (type, extra = {}) => {
    const el = {
      type,
      attrs: { ...extra },
      removed: false,
      node: {
        attributes: {},
        style: {},
        setAttribute(k, v) {
          this.attributes[k] = v;
        },
        getAttribute(k) {
          return this.attributes[k];
        }
      },
      attr(a) {
        if (typeof a === 'object') Object.assign(this.attrs, a);
        return this;
      },
      getBBox() {
        return { x: (this.attrs.x || 0) - 20, y: (this.attrs.y || 0) - 8, width: 40, height: 16 };
      },
      toFront() {
        return this;
      },
      insertAfter() {
        return this;
      },
      click() {
        return this;
      },
      remove() {
        this.removed = true;
      }
    };
    elements.push(el);
    return el;
  };
  return {
    elements,
    text: (x, y, content) => makeEl('text', { x, y, text: content }),
    rect: (x, y, w, h, r) => makeEl('rect', { x, y, width: w, height: h, r }),
    circle: (x, y, r) => makeEl('circle', { x, y, r }),
    path: (d) => makeEl('path', { path: d })
  };
}

test('PedigreeOverlay omits Wright inbreeding coefficient (F) when consanguineous couple is in a collapsed branch', () => {
  // Pedigree:
  // 7 (M) + 8 (F) -> siblings 3 (M) and 5 (F)
  // 3 (M) + 4 (F) -> cousin 1 (M)
  // 5 (F) + 6 (M) -> cousin 2 (F)
  // Relationship 9 joins first cousins 1 and 2 -> F = 1/16
  // Proband 0 is on another branch; collapsing person 3 hides the branch containing couple 9.
  let branchCollapsed = false;
  const hiddenWhenCollapsed = new Set([1, 2, 9]);

  const parentsMap = {
    0: [],
    7: [],
    8: [],
    4: [],
    6: [],
    3: [7, 8],
    5: [7, 8],
    1: [3, 4],
    2: [5, 6],
    9: [1, 2]
  };

  const nodes = {};
  for (let id = 0; id <= 9; id++) {
    nodes[id] = {
      getID: () => id,
      getX: () => 100 + id * 30,
      getY: () => 200,
      isVirtual: () => false,
      getCollapsed: () => (id === 3 ? branchCollapsed : false),
      getHistoryUnknown: () => false,
      getArtRole: () => '',
      getArtKey: () => null,
      getArtLinks: () => [],
      ...(id === 9
        ? {
            getConsanguinity: () => 'A',
            getRelationDegree: () => '',
            isArtLink: () => false
          }
        : {})
    };
  }

  const graph = {
    getMaxNodeId: () => 9,
    isRelationship: (id) => id === 9,
    isPerson: (id) => id !== 9,
    isPlaceholder: () => false,
    isVirtualDummyChild: () => false,
    isVirtualParent: () => false,
    isAdopted: () => false,
    isConsangrRelationship: (id) => id === 9,
    isSingleParentRelationship: () => false,
    isParentlessRelationship: () => false,
    isHiddenBranch: (id) => branchCollapsed && hiddenWhenCollapsed.has(id),
    getBranchSize: (id) => (id === 3 ? 2 : 0),
    getGender: (id) => ([7, 3, 6, 1, 0].includes(id) ? 'M' : 'F'),
    getProperties: () => ({}),
    getParentRelationship: () => null,
    DG: {
      GG: {
        getParents: (id) => parentsMap[id] || []
      }
    }
  };

  const paper = createMockPaper();
  globalThis.editor = {
    getPaper: () => paper,
    getGraph: () => graph,
    getNode: (id) => nodes[id] || null,
    getWorkspace: () => ({ background: null, getWorkArea: () => new FakeElement('div') })
  };

  const overlay = new PedigreeOverlay();
  overlay.setInbreedingVisible(true);

  const activeInbreedingLabels = () =>
    paper.elements.filter(
      (el) => !el.removed && el.type === 'text' && el.node.getAttribute('data-opx-overlay') === 'inbreeding'
    );

  assert.equal(activeInbreedingLabels().length, 1, 'F label is drawn when couple is visible');
  assert.equal(activeInbreedingLabels()[0].attrs.text, 'F = 6.25%');

  // Collapse the branch containing the consanguineous couple
  branchCollapsed = true;
  overlay.redraw();
  assert.equal(activeInbreedingLabels().length, 0, 'F label is removed when couple branch is collapsed');

  // Expand the branch again
  branchCollapsed = false;
  overlay.redraw();
  assert.equal(activeInbreedingLabels().length, 1, 'F label returns when couple branch is expanded');
});

test('editing a person keeps offline HPO labels only for findings still recorded', async () => {
  // Load the editor first, as in the browser, to initialize the circular view imports.
  await import('../src/script/pedigree.js');
  const { default: Person } = await import('../src/script/view/person.js');
  const { default: HPOLegend } = await import('../src/script/view/hpoLegend.js');
  const legend = Object.assign(Object.create(HPOLegend.prototype), {
    _termCache: {}, addCase() {}, removeCase() {}
  });
  globalThis.editor = { getHPOLegend: () => legend };
  const person = Object.assign(Object.create(Person.prototype), {
    _id: 0, _gender: 'F', _comments: '',
    _graphics: { removeAdoptedShape() {}, updateChildlessStatusLabel() {}, updateSexAtBirthLabel() {} }
  });
  const labels = { 'HP:0001250': 'Seizure', 'HP:0001249': 'Intellectual disability' };
  person.assignProperties({
    gender: 'F', hpoTerms: ['HP:0001250'], hpoAbsent: ['HP:0001249'], hpoLabels: labels
  });
  assert.equal(legend.getTerm('HP:0001250').getName(), 'Seizure');
  assert.equal(person.getHPOAbsentName('HP:0001249'), 'Intellectual disability');
  assert.deepEqual(person.getProperties().hpoLabels, labels);
  person.setHPOAbsent(['HP:0001250']);
  assert.deepEqual(person.getProperties().hpoLabels, { 'HP:0001250': 'Seizure' });
  person.setHPOAbsent([]);
  assert.equal(person.getProperties().hpoLabels, undefined);
});

test('loading the next pedigree clears imported HPO names before rendering new people', async () => {
  await import('../src/script/pedigree.js');
  const { default: View } = await import('../src/script/view.js');
  const { default: SaveLoadEngine } = await import('../src/script/saveLoadEngine.js');
  const { default: HPOLegend } = await import('../src/script/view/hpoLegend.js');
  const { default: Helper } = await import('../src/script/DefaultFhirTerminologyHelper.js');
  const { default: Invitae } = await import('../src/script/InvitaeConverter.js');
  const id = 'HP:0001250';
  const legend = Object.create(HPOLegend.prototype);
  legend.resetTerms();
  legend.rememberTerm(id, 'First family');
  const names = [];
  const view = Object.assign(Object.create(View.prototype), {
    _nodeMap: {}, unmarkAll() {}, _syncBranchVisibility() {}, _syncLegends() {}, scheduleLabelSpacing() {},
    addNode() {
      legend.rememberTerm(id, 'Second family');
      names.push(legend.getTerm(id).getName());
    }
  });
  const graph = { isValidID: () => true, isRelationship: () => false };
  globalThis.editor = { getGraph: () => graph, getView: () => view, getHPOLegend: () => legend };
  const engine = new SaveLoadEngine({});
  engine._applyLoadedGraph({ new: [0] });
  assert.deepEqual(names, ['Second family']);
  const helper = new Helper();
  assert.equal(helper.getCodeableConceptFromPhenotype(id).coding[0].display, 'Second family');
  assert.equal(Invitae._resolveOntologyName(id, 'hpo'), 'Second family');
  engine._applyLoadedGraph({ new: [] });
  assert.equal(Object.keys(legend._termCache).length, 0);
});

test('rename rejects MONDO codes and occupied keys before touching either diagnosis', () => {
  const legend = Object.assign(Object.create(DisorderLegend.prototype), {
    _affectedNodes: { Migraine: [0, 1], Other__diagnosis: [0], MONDO__0005277: [0] }
  });
  const details = { Migraine: { atdiag: '39' }, 'MONDO:0005277': { atdiag: '54' } };
  globalThis.editor = {
    getNode: id => ({ getDisorderDetails: () => id ? { 'Prior condition': { atdiag: '12' } } : details })
  };
  assert.match(legend.renameCondition('Migraine', 'MONDO:0005277'), /MONDO search/);
  assert.match(legend.renameCondition('Migraine', 'mondo_0005278'), /MONDO search/);
  assert.match(legend.renameCondition('Migraine', 'Other diagnosis'), /already uses/);
  assert.match(legend.renameCondition('Migraine', 'Prior condition'), /conflicting details/);
  assert.match(legend._linkMondo('Migraine', 'MONDO:0005277'), /already used/);
  legend._onRename({ memo: { fromID: 'Migraine', toID: 'MONDO__0005277', nodes: [0] } });
  assert.deepEqual(details, { Migraine: { atdiag: '39' }, 'MONDO:0005277': { atdiag: '54' } });
});

test('linking MONDO preserves per-mode cascade parameters and the previous state for undo', async () => {
  const { default: CascadeTestingDialog } = await import('../src/script/view/cascadeTestingDialog.js');
  globalThis.editor = {};
  const dialog = new CascadeTestingDialog();
  const legend = Object.create(DisorderLegend.prototype);
  const oldId = 'Breast__cancer', newId = 'MONDO__0007254';
  dialog._inUse = true;
  dialog._mode = 'AD';
  dialog._condition = [oldId, 'Ovarian__cancer'];
  dialog._model = {
    AD: { penetrance: 100, conditionParams: {
      [oldId]: { penetrance: 42, phenocopy: 2 },
      Ovarian__cancer: { penetrance: 35 }
    } },
    AR: { conditionParams: { 'Breast cancer': { curve: '20:10 60:80' } } }
  };
  const before = dialog.getPedigreeState();
  const snapshot = structuredClone(before);
  const after = legend._remapCascadeCondition(before, [oldId, 'Breast cancer'], newId);
  dialog.loadPedigreeState(after);
  const specs = dialog._phenotypeSpecs(dialog._getModel());
  assert.deepEqual(specs.map(s => [s.condition, s.pen, s.phenocopy]), [
    [newId, 0.42, 0.02], ['Ovarian__cancer', 0.35, 0.001]
  ]);
  assert.deepEqual(dialog._getModel('AR').conditionParams, { [newId]: { curve: '20:10 60:80' } });
  assert.ok(!(oldId in dialog._getModel().conditionParams));
  assert.deepEqual(before, snapshot);
  dialog.loadPedigreeState(before);
  assert.deepEqual(dialog.getPedigreeState(), snapshot);
  localStorage.clear();
});

test('DisorderLegend hides conditions of collapsed or deleted/renumbered individuals', () => {
  domById.clear();
  const workArea = new FakeElement('div', { id: 'work-area' });
  let hiddenSet = new Set();
  const viewNodes = new Map();

  const makePersonNode = (id, disorders) => ({
    _id: id,
    _disorders: [...disorders],
    getID() { return this._id; },
    getDisorders() { return this._disorders; },
    isVirtual: () => false,
    isHiddenBranch: () => hiddenSet.has(id),
    getGraphics: () => ({ updateDisorderShapes() {}, highlight() {}, unHighlight() {} })
  });

  viewNodes.set(0, makePersonNode(0, []));
  viewNodes.set(1, makePersonNode(1, ['Fabry__disease']));
  viewNodes.set(5, makePersonNode(5, ['Fabry__disease', 'Huntington__disease']));

  const graph = {
    isValidID: (id) => viewNodes.has(Number(id)),
    isPerson: (id) => viewNodes.has(Number(id)),
    isVirtualParent: () => false,
    isVirtualDummyChild: () => false,
    isPlaceholder: () => false,
    isHiddenBranch: (id) => hiddenSet.has(Number(id))
  };

  globalThis.editor = {
    getWorkspace: () => ({ getWorkArea: () => workArea }),
    getGraph: () => graph,
    getView: () => ({
      getNode: (id) => viewNodes.get(Number(id)) || null,
      updateAllLabels() {},
      updateAllNodeColors() {}
    }),
    getNode: (id) => viewNodes.get(Number(id)) || null,
    getPedigreeInfo: () => null
  };

  const legend = new DisorderLegend();
  legend.addCase('Fabry__disease', 'Fabry disease', 1);
  legend.addCase('Fabry__disease', 'Fabry disease', 5);
  legend.addCase('Huntington__disease', 'Huntington disease', 5);

  const fabryItem = legend._getListElementForObjectWithID('Fabry__disease');
  const hdItem = legend._getListElementForObjectWithID('Huntington__disease');
  assert.equal(legend._legendBox.style.display, '', 'legend box is visible');
  assert.equal(fabryItem.down('.disorder-cases').textContent, '2&nbsp;cases');
  assert.equal(hdItem.style.display, '', 'Huntington item is visible');

  // 1) Collapse branch containing node 5: Huntington disappears from legend and Fabry drops to 1 case
  hiddenSet = new Set([5]);
  legend.syncWithView();
  assert.equal(hdItem.style.display, 'none', 'condition exclusive to hidden branch is hidden');
  assert.equal(fabryItem.style.display, '', 'condition still on visible node 1 remains shown');
  assert.equal(fabryItem.down('.disorder-cases').textContent, '1&nbsp;case');

  // If node 1 were also hidden, the entire Disorders legend box hides
  hiddenSet = new Set([1, 5]);
  legend.syncWithView();
  assert.equal(legend._legendBox.style.display, 'none', 'legend box hides when all affected individuals are hidden');

  // Expanding restores both items and counts
  hiddenSet = new Set();
  legend.syncWithView();
  assert.equal(legend._legendBox.style.display, '');
  assert.equal(hdItem.style.display, '');
  assert.equal(fabryItem.down('.disorder-cases').textContent, '2&nbsp;cases');

  // 2) Delete an earlier node so node 5 shifts down to ID 4, then delete node 4:
  // replaceIDs + removeCase / syncWithView must leave zero ghost entries
  const node5 = viewNodes.get(5);
  viewNodes.delete(5);
  node5._id = 4;
  viewNodes.set(4, node5);
  legend.replaceIDs({ 5: 4 });

  // Now remove node 4 completely
  viewNodes.delete(4);
  legend.removeCase('Huntington__disease', 4);
  legend.removeCase('Fabry__disease', 4);
  legend.syncWithView();

  assert.equal(legend._hasAffectedNodes('Huntington__disease'), false, 'Huntington is completely removed after renumbered node is deleted');
  assert.equal(legend._getListElementForObjectWithID('Huntington__disease'), null);
  assert.equal(fabryItem.down('.disorder-cases').textContent, '1&nbsp;case');
});

test('LabelOptionsSelector supports Diagnoses chart display modes (all, cancers_only, none) and legacy migration', t => {
  domById.clear();
  storage.clear();
  const workArea = new FakeElement('div', { id: 'work-area' });
  let colorUpdates = 0;
  let labelUpdates = 0;

  const graph = {
    isValidID: (id) => id === 0 || id === 1,
    isPerson: (id) => id === 0 || id === 1,
    isVirtualParent: () => false,
    isVirtualDummyChild: () => false,
    isPlaceholder: () => false,
    isHiddenBranch: () => false
  };

  let disorderLegend;
  const geneLegend = { setEnabled() {}, isEnabled: () => true };

  globalThis.editor = {
    getWorkspace: () => ({ getWorkArea: () => workArea }),
    getGraph: () => graph,
    getDisorderLegend: () => disorderLegend,
    getGeneLegend: () => geneLegend,
    getView: () => ({
      getNode: (id) => ({
        getDisorders: () => (id === 1 ? ['Breast__cancer'] : ['Fabry__disease']),
        isVirtual: () => false
      }),
      updateAllNodeColors() { colorUpdates++; },
      updateAllLabels() { labelUpdates++; }
    }),
    getPedigreeInfo: () => null
  };

  disorderLegend = new DisorderLegend();
  disorderLegend.addCase('Fabry__disease', 'Fabry disease', 0);
  disorderLegend.addCase('Breast__cancer', 'Breast cancer', 1);
  assert.equal(disorderLegend.isEnabled(), true);
  assert.equal(disorderLegend.getDisplayMode(), 'all');
  assert.equal(disorderLegend.isDisorderVisible('Fabry__disease'), true);
  assert.equal(disorderLegend.isDisorderVisible('Breast__cancer'), true);
  assert.equal(disorderLegend._legendBox.style.display, '');

  const selector = new LabelOptionsSelector();
  assert.equal(PedigreeEditorParameters.attributes.disorderChartMode, 'all');
  assert.equal(PedigreeEditorParameters.attributes.colorByDisorder, true);

  // Switch Chart Diagnoses to Hide ('none')
  selector.saveSettings({ disorderChartMode: 'none', colorByGene: true });
  assert.equal(PedigreeEditorParameters.attributes.disorderChartMode, 'none');
  assert.equal(PedigreeEditorParameters.attributes.colorByDisorder, false);
  assert.equal(disorderLegend.isEnabled(), false);
  assert.equal(disorderLegend.isDisorderVisible('Fabry__disease'), false);
  assert.equal(disorderLegend.isDisorderVisible('Breast__cancer'), false);
  assert.equal(disorderLegend._legendBox.style.display, 'none', 'Disorders legend box is hidden when mode is none');
  assert.equal(disorderLegend._cancerLegendBox.style.display, 'none', 'Cancers legend box is hidden when mode is none');
  assert.equal(colorUpdates, 1, 'triggers node colour refresh');
  assert.equal(labelUpdates, 0, 'does not trigger full label refresh');

  // Reloading settings from localStorage preserves disorderChartMode = 'none'
  const reloaded = new LabelOptionsSelector();
  assert.ok(reloaded);
  assert.equal(PedigreeEditorParameters.attributes.disorderChartMode, 'none');
  assert.equal(PedigreeEditorParameters.attributes.colorByDisorder, false);
  assert.equal(disorderLegend.isEnabled(), false);

  // Switch Chart Diagnoses to Cancers only while keeping Diagnoses under person enabled
  selector.saveSettings({ disorderChartMode: 'cancers_only', showDisorders: true, colorByGene: true });
  assert.equal(PedigreeEditorParameters.attributes.disorderChartMode, 'cancers_only');
  assert.equal(PedigreeEditorParameters.attributes.colorByDisorder, true);
  assert.equal(PedigreeEditorParameters.attributes.showDisordersInLabel, true);
  assert.equal(disorderLegend.isEnabled(), true);
  assert.equal(disorderLegend.isDisorderVisible('Fabry__disease'), false, 'non-cancer disorder is excluded from colours in cancers_only mode');
  assert.equal(disorderLegend.isDisorderVisible('Breast__cancer'), true, 'cancer disorder remains visible in cancers_only mode');
  assert.equal(disorderLegend._legendBox.style.display, 'none', 'Disorders box is hidden in cancers_only mode');
  assert.equal(disorderLegend._cancerLegendBox.style.display, '', 'Cancers box is shown in cancers_only mode');
  assert.equal(colorUpdates, 2);
  assert.equal(labelUpdates, 1, 'showDisorders toggle updates labels');

  // Switch Chart Diagnoses back to All diagnoses
  selector.saveSettings({ disorderChartMode: 'all', showDisorders: true, colorByGene: true });
  assert.equal(PedigreeEditorParameters.attributes.disorderChartMode, 'all');
  assert.equal(disorderLegend.isDisorderVisible('Fabry__disease'), true);
  assert.equal(disorderLegend._legendBox.style.display, '', 'Disorders legend box reappears in all mode');
  assert.equal(disorderLegend._cancerLegendBox.style.display, 'none', 'Cancers box hides when groupCancersInLegend is false');
  assert.equal(colorUpdates, 3);
  assert.equal(labelUpdates, 1);

  // Legacy localStorage with colorByDisorder: false migrates to disorderChartMode: 'none'
  localStorage.setItem('openpedigree_label_options_v2', JSON.stringify({ colorByDisorder: false }));
  const migrated = new LabelOptionsSelector();
  assert.ok(migrated);
  assert.equal(PedigreeEditorParameters.attributes.disorderChartMode, 'none');
  assert.equal(PedigreeEditorParameters.attributes.colorByDisorder, false);

  // Verify Portuguese translations
  t.mock.method(document.documentElement, 'getAttribute', () => 'pt-BR');
  assert.equal(ui('labels.allDiagnoses'), 'Todos os diagnósticos');
  assert.equal(ui('labels.cancersOnly'), 'Apenas cânceres');
  assert.equal(ui('labels.hide'), 'Ocultar');
});

test('SearchPanel ("Find people") places "Name, ID or comment" first and selects it by default', async () => {
  const { default: SearchPanel } = await import('../src/script/view/searchPanel.js');
  domById.clear();
  const workArea = new FakeElement('div', { id: 'work-area' });

  const graph = {
    getMaxNodeId: () => 0,
    isPerson: (id) => id === 0,
    isPlaceholder: () => false,
    isVirtualDummyChild: () => false,
    isVirtualParent: () => false,
    getProbandId: () => 0
  };

  globalThis.editor = {
    getGraph: () => graph,
    getNode: (id) => (id === 0 ? { getDisorders: () => [], getHPO: () => [], getGeneticTests: () => [], getAncestry: () => [] } : null),
    getOverlay: () => ({
      clearSearchHighlight() {},
      setSearchHighlight() {},
      setSearchLegendVisible() {}
    })
  };

  const panel = new SearchPanel();
  panel.show();

  assert.equal(panel._filters.length, 1);
  assert.equal(panel._filters[0].field, 'name', 'default filter field is "name" ("Name, ID or comment")');
  assert.equal(panel._filters[0].op, 'contains');

  const fieldSelect = panel._panel.down('.search-field');
  assert.ok(fieldSelect, 'filter field select is rendered');
  const options = fieldSelect.childElements();
  assert.ok(options.length > 0);
  assert.equal(options[0].value, 'name', '"Name, ID or comment" is the first option in the dropdown');
  assert.equal(options[0].textContent, 'Name, ID or comment');
  assert.equal(options[0].selected, true);

  // Clearing resets back to "name" as default
  panel._filters = [{ field: 'sex', op: 'is', value: 'F', value2: '' }];
  panel.clear();
  assert.equal(panel._filters.length, 1);
  assert.equal(panel._filters[0].field, 'name', 'clear() resets default filter to "name"');
});

test('italicizeGeneSpansOnSvgText wraps only gene symbols in italic <tspan> and renders Helvetica-Oblique in PDF', async () => {
  const fs = await import('node:fs');
  const { italicizeGeneSpansOnSvgText } = await import('../src/script/view/graphicHelpers.js');

  function makeSvgNode(tag, text = '') {
    return {
      nodeType: 1,
      tagName: tag,
      attributes: {},
      childNodes: text ? [{ nodeType: 3, textContent: text }] : [],
      get firstChild() { return this.childNodes[0] || null; },
      get textContent() { return this.childNodes.map((c) => c.textContent).join(''); },
      setAttribute(k, v) { this.attributes[k] = v; },
      getAttribute(k) { return this.attributes[k]; },
      appendChild(child) { this.childNodes.push(child); return child; },
      removeChild(child) {
        const idx = this.childNodes.indexOf(child);
        if (idx >= 0) this.childNodes.splice(idx, 1);
        return child;
      }
    };
  }

  const fakeDoc = {
    createElementNS(_ns, tag) { return makeSvgNode(tag); },
    createTextNode(str) { return { nodeType: 3, textContent: String(str) }; }
  };

  const line0 = makeSvgNode('tspan', '⧓\u00A0CFTR c.1521_1523del /');
  line0.setAttribute('dy', '0');
  const line1 = makeSvgNode('tspan', 'c.1624G>T P');
  line1.setAttribute('x', '100');
  line1.setAttribute('dy', '24');
  const line2 = makeSvgNode('tspan', '⧓\u00A0ATXN3 60/35');
  line2.setAttribute('x', '100');
  line2.setAttribute('dy', '24');
  const line3 = makeSvgNode('tspan', '⧓\u00A046,XX');
  line3.setAttribute('x', '100');
  line3.setAttribute('dy', '24');

  const svgText = {
    ownerDocument: fakeDoc,
    childNodes: [line0, line1, line2, line3]
  };

  italicizeGeneSpansOnSvgText(svgText, [
    { prefix: '⧓\u00A0', gene: 'CFTR' },
    null, // wrapped continuation line stays upright
    { prefix: '⧓\u00A0', gene: 'ATXN3' },
    null  // cytogenetics/ISCN stays upright
  ]);

  // Line 0: prefix text node + italic <tspan>CFTR</tspan> + upright suffix
  assert.equal(line0.childNodes.length, 3);
  assert.equal(line0.childNodes[0].nodeType, 3);
  assert.equal(line0.childNodes[0].textContent, '⧓\u00A0');
  assert.equal(line0.childNodes[1].tagName, 'tspan');
  assert.equal(line0.childNodes[1].getAttribute('font-style'), 'italic');
  assert.equal(line0.childNodes[1].textContent, 'CFTR');
  assert.equal(line0.childNodes[2].nodeType, 3);
  assert.equal(line0.childNodes[2].textContent, ' c.1521_1523del /');

  // Line 1 (continuation): untouched single text node
  assert.equal(line1.childNodes.length, 1);
  assert.equal(line1.childNodes[0].nodeType, 3);
  assert.equal(line1.textContent, 'c.1624G>T P');

  // Line 2 (STR): italic <tspan>ATXN3</tspan> + upright ' 60/35'
  assert.equal(line2.childNodes[1].getAttribute('font-style'), 'italic');
  assert.equal(line2.childNodes[1].textContent, 'ATXN3');
  assert.equal(line2.childNodes[2].textContent, ' 60/35');

  // Line 3 (ISCN): untouched single text node
  assert.equal(line3.childNodes.length, 1);
  assert.equal(line3.childNodes[0].nodeType, 3);
  assert.equal(line3.textContent, '⧓\u00A046,XX');

  // Verify SVGtoPDF maps nested <tspan font-style="italic"> to Helvetica-Oblique while suffix uses regular Helvetica
  const { default: PDFDocument } = await import('pdfkit');
  const { default: SVGtoPDF } = await import('../public/vendor/pdfkit/svg-to-pdfkit.js');
  const doc = new PDFDocument({ compress: false, size: 'A4' });
  const chunks = [];
  doc.on('data', (c) => chunks.push(c));
  const done = new Promise((resolve) => doc.on('end', resolve));
  SVGtoPDF(
    doc,
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 100" width="300" height="100">' +
      '<text x="150" y="50" text-anchor="middle" font-family="Arial" font-size="20">' +
      '<tspan dy="0"><tspan font-style="italic">CFTR</tspan> F508del / G542X P</tspan>' +
      '</text></svg>',
    0,
    0,
    { width: 300, height: 100 }
  );
  doc.end();
  await done;
  const pdfRaw = Buffer.concat(chunks).toString('latin1');
  assert.match(pdfRaw, /\/BaseFont \/Helvetica-Oblique/, 'PDF embeds Helvetica-Oblique for italicized gene symbol');
  assert.match(pdfRaw, /\/BaseFont \/Helvetica\b/, 'PDF embeds regular Helvetica for variant notation');

  const css = fs.readFileSync(new URL('../src/style/editor.css', import.meta.url), 'utf8');
  assert.match(css, /\.gene-legend-box\s+\.disorder-name\s*\{\s*font-style:\s*italic;/, 'on-screen GeneLegend CSS italicizes gene symbol');
});

test('GeneLegend marks legend box as genes and SVG/PDF legend export italicizes only gene symbols', async () => {
  const { default: GeneLegend } = await import('../src/script/view/geneLegend.js');
  const { default: PedigreeExport } = await import('../src/script/model/export.js');

  domById.clear();
  new FakeElement('div', { id: 'work-area' });
  globalThis.editor = {
    getWorkspace: () => ({ getWorkArea: () => $('work-area') }),
    getView: () => ({ getNode: () => null })
  };

  const geneLegend = new GeneLegend();
  const disorderLegend = new DisorderLegend();
  assert.ok(geneLegend._legendBox.className.split(/\s+/).includes('gene-legend-box'));
  assert.equal(geneLegend._legendBox.readAttribute('data-legend-kind'), 'genes');
  assert.ok(!disorderLegend._legendBox.className.split(/\s+/).includes('gene-legend-box'));
  assert.equal(disorderLegend._legendBox.readAttribute('data-legend-kind'), undefined);

  // Build minimal DOM container matching legend-container structure for _readLegend()
  const makeLegendDiv = (heading, isGenes, items) => ({
    tagName: 'DIV',
    style: { display: '' },
    classList: { contains: (cls) => isGenes && cls === 'gene-legend-box' },
    getAttribute: (k) => (k === 'data-legend-kind' && isGenes ? 'genes' : null),
    getElementsByTagName: (tag) => {
      if (tag === 'H2') return [{ textContent: heading }];
      if (tag === 'li') {
        return items.map((it) => ({
          style: { display: '' },
          getElementsByClassName: (cls) => {
            if (cls === 'disorder-color') return [{ style: { backgroundColor: it.colour } }];
            if (cls === 'disorder-name') return [{ textContent: it.name }];
            if (cls === 'disorder-cases') return [{ textContent: it.cases }];
            return [];
          }
        }));
      }
      return [];
    }
  });

  const prevGetById = globalThis.document.getElementById;
  const prevCreateEl = globalThis.document.createElement;
  const prevDOMParser = globalThis.DOMParser;
  const prevXMLSerializer = globalThis.XMLSerializer;

  try {
    globalThis.document.getElementById = (id) => (id === 'legend-container' ? {
      childNodes: [
        makeLegendDiv('Disorders', false, [{ colour: '#E11D48', name: 'Cystic fibrosis', cases: '1 case' }]),
        makeLegendDiv('Genes', true, [{ colour: '#2563EB', name: 'CFTR', cases: '2 cases' }])
      ]
    } : null);

    const parsedLegend = PedigreeExport._readLegend();
    assert.equal(parsedLegend.length, 2);
    assert.equal(parsedLegend[0].heading, 'Disorders');
    assert.equal(parsedLegend[0].italic, false);
    assert.equal(parsedLegend[1].heading, 'Genes');
    assert.equal(parsedLegend[1].italic, true);

    // Stub minimal canvas + SVG DOM for _addSvgLegend
    globalThis.document.createElement = (tag) => {
      if (tag === 'canvas') {
        return {
          getContext: () => ({
            font: '',
            measureText: (txt) => ({ width: String(txt).length * 10 })
          })
        };
      }
      return new FakeElement(tag);
    };

    function makeMiniXmlEl(tag) {
      return {
        tagName: tag,
        attrs: {},
        children: [],
        setAttribute(k, v) { this.attrs[k] = String(v); },
        getAttribute(k) { return this.attrs[k] || ''; },
        getElementsByTagName() { return []; },
        appendChild(c) { this.children.push(c); return c; },
        set textContent(v) { this.children = [{ text: String(v) }]; }
      };
    }
    function serializeMini(node) {
      if (node.text !== undefined) return node.text;
      const attrs = Object.entries(node.attrs).map(([k, v]) => `${k}="${v}"`).join(' ');
      const open = attrs ? `<${node.tagName} ${attrs}>` : `<${node.tagName}>`;
      return `${open}${node.children.map(serializeMini).join('')}</${node.tagName}>`;
    }

    globalThis.DOMParser = class {
      parseFromString() {
        const svgRoot = makeMiniXmlEl('svg');
        svgRoot.setAttribute('viewBox', '0 0 400 300');
        svgRoot.setAttribute('width', '400');
        svgRoot.setAttribute('height', '300');
        return {
          documentElement: svgRoot,
          getElementsByTagName: () => [],
          createElementNS: (_ns, tag) => makeMiniXmlEl(tag),
          createTextNode: (txt) => ({ text: String(txt) })
        };
      }
    };
    globalThis.XMLSerializer = class {
      serializeToString(dom) { return serializeMini(dom.documentElement); }
    };

    const outSvg = PedigreeExport._addSvgLegend('<svg viewBox="0 0 400 300" width="400" height="300"></svg>', parsedLegend, 'TopRight', false);
    assert.match(outSvg, /<tspan font-style="italic">CFTR<\/tspan> \(2 cases\)/, 'SVG legend italicizes gene symbol and keeps case count upright');
    assert.match(outSvg, />Cystic fibrosis \(1 case\)<\/text>/, 'SVG legend keeps disorder name upright');
  } finally {
    globalThis.document.getElementById = prevGetById;
    globalThis.document.createElement = prevCreateEl;
    globalThis.DOMParser = prevDOMParser;
    globalThis.XMLSerializer = prevXMLSerializer;
  }
});

test('partitionDisordersByCancer separates cancer conditions from non-cancer disorders and LabelOptionsSelector toggles them independently', async t => {
  const { isCancer, partitionDisordersByCancer } = await import('../src/script/model/clinicalData.ts');

  assert.equal(isCancer('Breast cancer'), true);
  assert.equal(isCancer('Câncer de ovário'), true);
  assert.equal(isCancer('Linfoma de Hodgkin'), true);
  assert.equal(isCancer('Leucemia mieloide aguda'), true);
  assert.equal(isCancer('Feocromocitoma'), true);
  assert.equal(isCancer('DCIS'), true);
  assert.equal(isCancer('Fabry disease'), false);
  assert.equal(isCancer('Hypertension'), false);

  const grouped = partitionDisordersByCancer([
    { id: '1', name: 'Fabry disease' },
    { id: '2', name: 'Breast cancer' },
    { id: '3', name: 'Hypertension' },
    { id: '4', name: 'Câncer de ovário' }
  ]);
  assert.deepEqual(grouped.disorders.map((d) => d.name), ['Fabry disease', 'Hypertension']);
  assert.deepEqual(grouped.cancers.map((d) => d.name), ['Breast cancer', 'Câncer de ovário']);

  // Independent persistence + legacy migration in LabelOptionsSelector
  localStorage.clear();
  localStorage.setItem('openpedigree_label_options_v2', JSON.stringify({ disordersLabelMode: 'cancers_only' }));
  globalThis.editor = {
    getDisorderLegend: () => ({ setDisplayMode() {}, setEnabled() {}, setGroupCancers() {} }),
    getGeneLegend: () => ({ setEnabled() {} }),
    getView: () => ({ updateAllNodeColors() {}, updateAllLabels() {} })
  };

  const selector = new LabelOptionsSelector();
  assert.equal(PedigreeEditorParameters.attributes.showDisordersInLabel, true, 'legacy disordersLabelMode migrates to showDisordersInLabel');
  assert.equal(PedigreeEditorParameters.attributes.disorderChartMode, 'all');

  // Switch Chart Diagnoses to Cancers only while toggling Diagnoses under person off
  selector.saveSettings({ disorderChartMode: 'cancers_only', showDisorders: false });
  assert.equal(PedigreeEditorParameters.attributes.disorderChartMode, 'cancers_only');
  assert.equal(PedigreeEditorParameters.attributes.showDisordersInLabel, false);

  const reloaded = new LabelOptionsSelector();
  assert.ok(reloaded);
  assert.equal(PedigreeEditorParameters.attributes.disorderChartMode, 'cancers_only');
  assert.equal(PedigreeEditorParameters.attributes.showDisordersInLabel, false);
  t.mock.method(document.documentElement, 'getAttribute', () => 'pt-BR');
  assert.equal(ui('condition.cancers'), 'Cânceres');
  assert.equal(ui('labels.cancersOnly'), 'Apenas cânceres');
  assert.equal(ui('labels.allDiagnoses'), 'Todos os diagnósticos');
  assert.equal(ui('labels.hide'), 'Ocultar');
});

test('DisorderLegend groups cancer conditions into a separate Cancers legend section when enabled', t => {
  domById.clear();
  localStorage.clear();
  PedigreeEditorParameters.attributes.disorderChartMode = 'all';
  PedigreeEditorParameters.attributes.colorByDisorder = true;
  PedigreeEditorParameters.attributes.groupCancersInLegend = false;
  new FakeElement('div', { id: 'work-area' });

  const graph = {
    isValidID: () => true,
    isPerson: () => true,
    isVirtualParent: () => false,
    isVirtualDummyChild: () => false,
    isPlaceholder: () => false,
    isHiddenBranch: () => false
  };

  let legend;
  let labelUpdates = 0;
  globalThis.editor = {
    getWorkspace: () => ({ getWorkArea: () => $('work-area') }),
    getGraph: () => graph,
    getView: () => ({ getNode: () => null, updateAllNodeColors() {}, updateAllLabels() { labelUpdates++; } }),
    getDisorderLegend: () => legend,
    getGeneLegend: () => ({ setEnabled() {} })
  };

  legend = new DisorderLegend();
  legend.addCase('glaucoma', 'glaucoma', 1);
  legend.addCase('glaucoma', 'glaucoma', 2);
  legend.addCase('type_2_diabetes_mellitus', 'type 2 diabetes mellitus', 3);
  legend.addCase('breast_cancer', 'breast cancer', 4);
  legend.addCase('head_and_neck_cancer', 'head and neck cancer', 5);
  legend.addCase('melanoma', 'melanoma', 6);

  // Off by default: all 5 conditions live under Disorders; Cancers box is hidden
  assert.equal(legend._list.childElements().length, 5);
  assert.equal(legend._cancerList.childElements().length, 0);
  assert.equal(legend._legendBox.visible(), true);
  assert.equal(legend._cancerLegendBox.visible(), false);

  // Cancers only mode hides Disorders box and shows only Cancers box even when groupCancersInLegend is false
  const selector = new LabelOptionsSelector();
  selector.saveSettings({ disorderChartMode: 'cancers_only', groupCancersInLegend: false });
  assert.equal(legend._legendBox.visible(), false);
  assert.equal(legend._cancerLegendBox.visible(), true);
  assert.deepEqual(legend._cancerList.childElements().map((el) => el.id).sort(), ['disorder-breast_cancer', 'disorder-head_and_neck_cancer', 'disorder-melanoma']);
  assert.equal(legend.isDisorderVisible('glaucoma'), false);
  assert.equal(legend.isDisorderVisible('breast_cancer'), true);
  assert.equal(labelUpdates, 0);

  // Enable grouping under All diagnoses via LabelOptionsSelector (only legend changes -> no full updateAllLabels redraw)
  selector.saveSettings({ disorderChartMode: 'all', groupCancersInLegend: true });
  assert.equal(labelUpdates, 0, 'toggling legend grouping alone does not trigger updateAllLabels');

  assert.deepEqual(legend._list.childElements().map((el) => el.id).sort(), ['disorder-glaucoma', 'disorder-type_2_diabetes_mellitus']);
  assert.deepEqual(legend._cancerList.childElements().map((el) => el.id).sort(), ['disorder-breast_cancer', 'disorder-head_and_neck_cancer', 'disorder-melanoma']);
  assert.equal(legend._legendBox.visible(), true);
  assert.equal(legend._cancerLegendBox.visible(), true);

  // Hide ('none') hides both boxes
  legend.setDisplayMode('none');
  assert.equal(legend._legendBox.visible(), false);
  assert.equal(legend._cancerLegendBox.visible(), false);
  legend.setDisplayMode('all');
  assert.equal(legend._legendBox.visible(), true);
  assert.equal(legend._cancerLegendBox.visible(), true);

  // Removing all non-cancer disorders hides Disorders box while keeping Cancers box visible
  legend.removeCase('glaucoma', 1);
  legend.removeCase('glaucoma', 2);
  legend.removeCase('type_2_diabetes_mellitus', 3);
  assert.equal(legend._legendBox.visible(), false);
  assert.equal(legend._cancerLegendBox.visible(), true);

  // Turning grouping back off merges cancer items back into Disorders
  selector.saveSettings({ disorderChartMode: 'all', groupCancersInLegend: false });
  assert.equal(legend._list.childElements().length, 3);
  assert.equal(legend._cancerList.childElements().length, 0);
  assert.equal(legend._legendBox.visible(), true);
  assert.equal(legend._cancerLegendBox.visible(), false);
  t.mock.method(document.documentElement, 'getAttribute', () => 'pt-BR');
  assert.equal(ui('labels.groupCancersLegend'), 'Agrupar cânceres na legenda');
});




test('cascade rings show the selected relatives’ list percentages, including both AR columns', async () => {
  const { default: Dialog } = await import('../src/script/view/cascadeTestingDialog.js');
  const paper = createMockPaper();
  const overlay = new PedigreeOverlay();
  const graph = {
    getMaxNodeId: () => 4,
    getParentRelationship: id => id === 2 ? 5 : null,
    isHiddenBranch: id => id === 4
  };
  globalThis.editor = {
    getOverlay: () => overlay,
    getGraph: () => graph,
    getPaper: () => paper,
    getNode: id => ({getX: () => id * 200, getY: () => 200, getHistoryUnknown: () => false})
  };
  overlay.setInbreedingVisible(false);
  const dialog = new Dialog();
  dialog._indexId = 0;
  dialog._mode = 'XLD';
  dialog._rows = [
    {id: 1, selected: true, degree: 1, chance: .35},
    {id: 2, selected: true, degree: 1, chance: .05},
    {id: 3, selected: false, degree: 1, chance: .9},
    {id: 4, selected: true, degree: 2, chance: .1}
  ];
  const visible = type => paper.elements.filter(el => !el.removed && el.type === type &&
    el.node.getAttribute('data-opx-overlay') === 'cascade');
  const labels = () => visible('text').map(el => el.attrs.text);
  dialog.highlight();
  assert.equal(visible('circle').length, 3);
  assert.deepEqual(labels(), ['35%', '5%']);
  assert.ok(visible('text').every(el => el.node.style.pointerEvents === 'none'));
  overlay.remapCascadeIds(id => Number(id) === 1 ? null : Number(id) === 2 ? 1 : Number(id));
  overlay.redraw();
  assert.deepEqual(labels(), ['5%']);
  assert.equal(visible('text')[0].attrs.x, 200);

  dialog._mode = 'AR';
  dialog._indexGenotype = 'biallelic';
  dialog._rows = [{id: 1, selected: true, degree: 1, chance: .75, carrierChance: .5, affectedChance: .25}];
  dialog.highlight();
  assert.deepEqual(labels(), ['50% / 25%']);
  assert.equal(overlay._cascade.chanceKey, 'Carrier / Affected');
  overlay.clearCascadeHighlight();
  assert.deepEqual(labels(), []);
});
