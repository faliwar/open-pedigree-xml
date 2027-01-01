import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.Class = {
  create(first, second) {
    const parent = second ? first : null;
    const methods = second || first || {};
    const fn = function () {
      if (this.initialize) {
        this.initialize.apply(this, arguments);
      }
    };
    fn.prototype = parent ? Object.assign(Object.create(parent.prototype), methods) : Object.assign({}, methods);
    fn.prototype.constructor = fn;
    return fn;
  }
};

function unescapeXml(s) {
  return String(s ?? '')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

// Lightweight recursive XML parser supporting :scope > a > b selectors for InvitaeConverter in Node
class MiniXmlNode {
  constructor(tagName, attrs = {}) {
    this.tagName = tagName;
    this.attributes = attrs;
    this.children = [];
    this._text = '';
  }
  get textContent() {
    return this._text + this.children.map((c) => c.textContent).join('');
  }
  getAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attributes, name) ? this.attributes[name] : null;
  }
  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }
  appendChild(node) {
    this.children.push(node);
    return node;
  }
  createElement(tagName) {
    return new MiniXmlNode(tagName);
  }
  hasAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attributes, name);
  }
  querySelectorAll(selector) {
    const sel = selector.trim();
    if (sel.includes(',')) {
      return [...new Set(sel.split(',').flatMap((part) => this.querySelectorAll(part)))];
    }
    const matches = (node, part) => {
      const [, tag, key, value] = /^(\*|[\w:-]+)(?:\[([\w:-]+)="([^"]*)"\])?$/.exec(part) || [];
      return (tag === '*' || node.tagName === tag) && (!key || node.getAttribute(key) === value);
    };
    if (sel.startsWith(':scope')) {
      const chain = sel
        .replace(/^:scope\s*>\s*/, '')
        .split(/\s*>\s*/)
        .map((s) => s.trim())
        .filter(Boolean);
      let current = [this];
      for (const tag of chain) {
        const next = [];
        for (const node of current) {
          for (const ch of node.children) {
            if (matches(ch, tag)) next.push(ch);
          }
        }
        current = next;
      }
      return current;
    }
    const out = [];
    const walk = (n) => {
      for (const ch of n.children) {
        if (matches(ch, sel)) out.push(ch);
        walk(ch);
      }
    };
    walk(this);
    return out;
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
}

function parseMiniXml(xmlText) {
  const root = new MiniXmlNode('#document');
  const stack = [root];
  const tokenRe = /<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<\/([A-Za-z0-9_:-]+)\s*>|<([A-Za-z0-9_:-]+)([^>]*?)(\/?)>|([^<]+)/g;
  let m;
  while ((m = tokenRe.exec(xmlText)) !== null) {
    if (m[1]) {
      if (stack.length > 1) stack.pop();
    } else if (m[2]) {
      const tag = m[2];
      const attrStr = m[3] || '';
      const selfClose = !!m[4];
      const attrs = {};
      const attrRe = /([A-Za-z0-9_:-]+)\s*=\s*"([^"]*)"/g;
      let am;
      while ((am = attrRe.exec(attrStr)) !== null) {
        attrs[am[1]] = unescapeXml(am[2]);
      }
      const node = new MiniXmlNode(tag, attrs);
      stack[stack.length - 1].children.push(node);
      if (!selfClose) stack.push(node);
    } else if (m[5]) {
      const txt = unescapeXml(m[5]);
      if (txt.trim()) stack[stack.length - 1]._text += txt;
    }
  }
  root.documentElement = root.children[0] || null;
  return root;
}

globalThis.DOMParser = class {
  parseFromString(xmlText) {
    return parseMiniXml(xmlText);
  }
};

globalThis.XMLSerializer = class {
  serializeToString(node) {
    return `<${node.tagName}/>`;
  }
};

if (typeof globalThis.document === 'undefined') {
  globalThis.document = {
    observe() {},
    fire() {}
  };
}

const { default: PedigreeImport } = await import('../src/script/model/import.js');
const { default: PositionedGraph } = await import('../src/script/model/positionedGraph.js');
const { default: DynamicPositionedGraph } = await import('../src/script/model/dynamicGraph.js');
const { default: InvitaeConverter } = await import('../src/script/InvitaeConverter.js');

function exportDGToXML(dg) {
  const baseG = dg.DG.GG.makeGWithCollapsedMultiRankEdges();
  return InvitaeConverter.exportAsInvitaeXML({ GG: baseG }, 'all');
}

function importXMLToDG(xml) {
  const baseG = InvitaeConverter.initFromInvitaeXML(xml);
  return new DynamicPositionedGraph(new PositionedGraph(baseG));
}

test('pre-symptomatic status without disorders survives Invitae/Progeny XML round-trip', () => {
  const baseG = PedigreeImport.initFromPhenotipsInternal([
    { name: 'proband', properties: { fName: 'Ana', gender: 'F', carrierStatus: 'presymptomatic' } }
  ]);
  const dg = new DynamicPositionedGraph(new PositionedGraph(baseG));

  const xml = exportDGToXML(dg);
  assert.ok(
    xml.includes('string_title="Carrier status" string_value="Pre-symptomatic"'),
    'writes Carrier status Pre-symptomatic standard note to XML'
  );
  assert.ok(xml.includes('<carrier value="0"/>'), 'keeps <carrier value="0"/> for Progeny compatibility');

  const reloaded = importXMLToDG(xml);
  const props = reloaded.getProperties(0);
  assert.equal(props.carrierStatus, 'presymptomatic', 'restores carrierStatus="presymptomatic" on import');
  assert.equal(props.comments || '', '', 'does not leak Pre-symptomatic note into comments');
});

test('pre-symptomatic status with a disorder survives XML round-trip and overrides stale detail.status edits', () => {
  // 1) Export & re-import a pre-symptomatic person with Huntington disease
  const baseG = PedigreeImport.initFromPhenotipsInternal([
    {
      name: 'proband',
      properties: {
        fName: 'Carlos',
        gender: 'M',
        disorders: ['Huntington disease'],
        carrierStatus: 'presymptomatic'
      }
    }
  ]);
  const dg = new DynamicPositionedGraph(new PositionedGraph(baseG));

  const xml1 = exportDGToXML(dg);
  assert.ok(xml1.includes('status="presymptomatic"'), 'writes status="presymptomatic" on <condition>');

  const reloaded1 = importXMLToDG(xml1);
  const props1 = reloaded1.getProperties(0);
  assert.equal(props1.carrierStatus, 'presymptomatic', 'restores presymptomatic with disorder');
  assert.deepEqual(props1.disorders, ['Huntington disease']);
  assert.equal(props1.comments || '', '');

  // 2) Edit imported pre-symptomatic person to Affected -> stale detail.status must NOT keep presymptomatic
  reloaded1.setProperties(0, { ...props1, carrierStatus: 'affected' });
  const xml2 = exportDGToXML(reloaded1);
  assert.ok(xml2.includes('status="affected"'), 'updates <condition> status to affected');
  assert.ok(!xml2.includes('Pre-symptomatic'), 'removes Pre-symptomatic standard note when changed to affected');

  const reloaded2 = importXMLToDG(xml2);
  assert.equal(reloaded2.getProperties(0).carrierStatus, 'affected');

  // 3) Edit imported Affected person (whose detail.status === 'affected') to Pre-symptomatic -> must save presymptomatic
  reloaded2.setProperties(0, { ...reloaded2.getProperties(0), carrierStatus: 'presymptomatic' });
  const xml3 = exportDGToXML(reloaded2);
  assert.ok(xml3.includes('status="presymptomatic"'), 'updates <condition> status from affected to presymptomatic');

  const reloaded3 = importXMLToDG(xml3);
  assert.equal(reloaded3.getProperties(0).carrierStatus, 'presymptomatic');
});

test('external XML with status="presymptomatic" on <condition> (without notes) imports as presymptomatic', () => {
  const externalXml = `<tree>
    <indi id="1" pat="1">
      <first_name value="Beatriz"/>
      <gender value="0"/>
      <status value="0"/>
      <carrier value="0"/>
      <conditions>
        <condition code="BRCA1" title="Hereditary breast and ovarian cancer" color="0" visible="1" ontology="All" status="presymptomatic">
          <note value=""/>
        </condition>
      </conditions>
    </indi>
  </tree>`;
  const dg = importXMLToDG(externalXml);
  assert.equal(dg.getProperties(0).carrierStatus, 'presymptomatic');
});

const { default: FHIR } = await import('../src/script/GA4GHFHIRConverter.js');
const { default: lookup } = await import('../src/script/ontologyLookup.js');
const { normalizeDetails } = await import('../src/script/model/clinicalData.ts');
const { infoFromInvitaeXML } = await import('../src/script/model/pedigreeInfo.js');

function conditionXML(attributes) {
  return '<tree><indi id="0" pat="1"><gender value="1"/><conditions><condition ' + attributes +
    ' status="affected" color_hex="#12ABEF" atdiag="5 yrs"><note value="Test"/></condition></conditions></indi></tree>';
}

function exportCondition(graph) {
  const bundle = JSON.parse(FHIR.exportAsFHIR(graph.DG, 'all'));
  return bundle.entry.find(e => e.resource.resourceType === 'Condition').resource;
}

test('resolved MONDO labels remain human-readable in XML and coded after an offline reload', () => {
  const id = 'MONDO:0009878';
  const title = 'pituitary hormone deficiency, combined, 2';
  const graph = PedigreeImport.initFromPhenotipsInternal([
    { name: 'proband', properties: { gender: 'F', disorders: [id] } }
  ]);
  lookup._cache[id] = { label: title };
  let xml;
  try {
    xml = InvitaeConverter.exportAsInvitaeXML({ GG: graph }, 'all');
  } finally {
    delete lookup._cache[id];
  }
  assert.ok(xml.includes('code="' + title + '" title="' + title + '" shortenTitle="' + title + '"'));
  assert.match(xml, /ontology="All" opx_mondo="MONDO:0009878"/);
  assert.doesNotMatch(xml, /opx_omim/);
  const restored = importXMLToDG(xml);
  assert.deepEqual(restored.getProperties(0).disorders, [id]);
  assert.ok(exportDGToXML(restored).includes('title="' + title + '"'));
  assert.deepEqual(exportCondition(restored).code.coding, [
    { system: 'http://purl.obolibrary.org/obo/mondo.owl', code: id, display: title }
  ]);
  const unresolved = InvitaeConverter.exportAsInvitaeXML({ GG: graph }, 'all');
  assert.match(unresolved, /opx_mondo="MONDO:0009878"/);
});

test('XML preserves both IDs alongside Progeny fields, colour and diagnosis details', () => {
  const xml = conditionXML('code="Invitae80" title="A &amp; B" shortenTitle="AB" opx_mondo="MONDO:0009878" opx_omim="262600"');
  const graph = importXMLToDG(xml);
  const props = graph.getProperties(0);
  props.disorderDetails = normalizeDetails(props.disorderDetails);
  const saved = exportDGToXML(graph);
  assert.match(saved, /code="Invitae80" title="A &amp; B" shortenTitle="AB"/);
  assert.match(saved, /opx_mondo="MONDO:0009878" opx_omim="262600"/);
  assert.equal(infoFromInvitaeXML(xml).conditionColors.MONDO__0009878, '#12ABEF');
  const condition = exportCondition(graph);
  assert.equal(condition.onsetAge.value, 5);
  assert.equal(condition.note[0].text, 'Test');
  assert.deepEqual(condition.code.coding.map(c => c.code), ['MONDO:0009878', '262600']);
});

test('legacy Progeny identifiers and invalid attributes do not become OMIM or MONDO codes', () => {
  for (const extra of ['', 'opx_mondo="HP:0001250" opx_omim="XYZ"']) {
    const graph = importXMLToDG(conditionXML('code="262600" title="Uncoded" ' + extra));
    assert.deepEqual(graph.getProperties(0).disorders, ['Uncoded']);
    assert.doesNotMatch(exportDGToXML(graph), /opx_mondo|opx_omim/);
    assert.deepEqual(exportCondition(graph).code, { text: 'Uncoded' });
  }
});

test('FHIR to XML retains an explicit OMIM code with or without a MONDO coding', () => {
  const omim = { system: 'http://purl.bioontology.org/ontology/OMIM', code: '262600', display: 'CPHD2' };
  const mondo = { system: 'http://purl.obolibrary.org/obo/mondo.owl', code: 'MONDO:0009878', display: 'CPHD2' };
  for (const coding of [[omim], [omim, mondo], [mondo, omim]]) {
    const json = JSON.stringify({
      resourceType: 'Composition', type: { coding: [{ code: '422432008' }] },
      subject: { reference: '#p' }, contained: [
        { resourceType: 'Patient', id: 'p', gender: 'female' },
        { resourceType: 'Condition', id: 'c', subject: { reference: '#p' }, code: { coding } }
      ]
    });
    const xml = InvitaeConverter.exportAsInvitaeXML({ GG: FHIR.initFromFHIR(json) }, 'all');
    assert.match(xml, /title="CPHD2"/);
    assert.match(xml, /opx_omim="262600"/);
    assert.equal(xml.includes('opx_mondo="MONDO:0009878"'), coding.length === 2);
    assert.deepEqual(exportCondition(importXMLToDG(xml)).code.coding.map(c => c.code).sort(), coding.map(c => c.code).sort());
  }
});

// A shared family exercises clinical data attachment through graph relabeling, not just the
// per-person attribute codec. MRNs are invented test keys, independent of graph/resource IDs.
const { default: BaseGraph } = await import('../src/script/model/baseGraph.js');
const { default: RelationshipTracker } = await import('../src/script/model/relationshipTracker.js');
const MONDO = 'MONDO:0009861';
const PRESENT_HPO = 'HP:0001250';
const ABSENT_HPO = 'HP:0001249';
const FIELDS = ['gene', 'variant', 'protein', 'zygosity', 'classification', 'testType', 'lab', 'date', 'comment'];
const probandTests = [
  { gene: 'PAH', transcript: 'NM_000277.3', method: 'Sanger', variant: 'c.1222C>T', protein: 'p.Arg408Trp',
    zygosity: 'het', classification: 'P', testType: 'targeted', lab: 'Lab A & B', date: '2024-03-02', comment: 'Confirmed & phased' },
  { gene: 'PAH', transcript: 'NM_000277.3', method: 'Sanger', variant: 'c.1066-11G>A',
    zygosity: 'het', classification: 'P', testType: 'targeted' }
];
const halfSiblingTests = [
  { gene: 'PAH', transcript: 'NM_000277.3', method: 'Sanger', variant: 'c.1222C>T', protein: 'p.Arg408Trp',
    zygosity: 'hom', classification: 'P', testType: 'targeted' }
];

function roundTripFamily() {
  const graph = new BaseGraph();
  const rels = new RelationshipTracker(graph, 1);
  const add = (externalID, gender, data = {}) => graph._addVertex(null, BaseGraph.TYPE.PERSON,
    { externalID, fName: externalID, gender, ...data }, graph.defaultPersonNodeWidth);
  const union = (parents, children, props = {}) => {
    const hub = parents.length === 1 ? rels.createOrGetSingleParentChildhub(parents[0])
      : rels.createOrGetChildhub(...parents);
    for (const child of children) graph.addEdge(hub, child, 1);
    Object.assign(graph.properties[graph.getInEdges(hub)[0]], props);
  };

  const grandparentA = add('G1', 'M');
  const grandparentB = add('G2', 'F');
  const mother = add('M', 'F', { consultand: true });
  const father = add('F', 'M');
  const formerPartner = add('E', 'F');
  const twin = add('T', 'F', { twinGroup: 3, monozygotic: true });
  const proband = add('P', 'F', {
    probandFlag: true, twinGroup: 3, monozygotic: true, carrierStatus: 'affected',
    disorders: [MONDO, 'Uncoded & clinical'],
    disorderDetails: {
      [MONDO]: { ontologyLabel: 'phenylketonuria', omim: '261600', atdiag: '5', note: 'Review & confirm' },
      'Uncoded & clinical': { atdiag: '12' }
    },
    hpoTerms: [PRESENT_HPO], hpoAbsent: [ABSENT_HPO],
    geneticTests: structuredClone(probandTests)
  });
  const halfSibling = add('H', 'M', {
    geneticTests: structuredClone(halfSiblingTests)
  });
  const child = add('C', 'M');
  union([grandparentA, grandparentB], [mother]);
  union([father, mother], [twin, proband]);
  union([father, formerPartner], [halfSibling], { broken: true });
  union([proband], [child]);
  return new DynamicPositionedGraph(new PositionedGraph(graph));
}

function people(graph) {
  const byKey = new Map();
  for (let i = 0; i <= graph.getMaxRealVertexId(); i++) {
    if (!graph.isPerson(i)) continue;
    const p = graph.properties[i];
    if (p.isPlaceholder || p.isVirtualParent || p.isVirtualDummyChild) continue;
    assert.ok(p.externalID, 'no anonymous person was added');
    assert.equal(byKey.has(p.externalID), false, 'stable person key remains unique');
    byKey.set(p.externalID, i);
  }
  return byKey;
}

function assertRoundTripFamily(graph, fields = FIELDS) {
  const ids = people(graph);
  assert.deepEqual([...ids.keys()].sort(), ['C', 'E', 'F', 'G1', 'G2', 'H', 'M', 'P', 'T']);
  const relationships = [];
  for (let rel = 0; rel <= graph.getMaxRealVertexId(); rel++) {
    if (!graph.isRelationship(rel)) continue;
    const parents = graph.getParents(rel).map((id) => graph.properties[id].externalID).sort();
    const children = graph.getOutEdges(graph.getRelationshipChildhub(rel))
      .map((id) => graph.properties[id].externalID).sort();
    relationships.push([parents.join('+'), children.join('+'), !!graph.properties[rel].broken]);
  }
  assert.deepEqual(relationships.sort(), [['E+F', 'H', true], ['F+M', 'P+T', false], ['G1+G2', 'M', false], ['P', 'C', false]]);
  const person = (key) => graph.properties[ids.get(key)];
  assert.equal((graph.properties.find((p) => p?.probandFlag) || graph.properties[0]).externalID, 'P');
  assert.equal(person('M').consultand, true);
  assert.ok(person('P').twinGroup != null);
  assert.equal(person('P').twinGroup, person('T').twinGroup);
  assert.equal(person('P').monozygotic, true);
  assert.equal(person('T').monozygotic, true);
  assert.equal(person('H').twinGroup == null, true);
  assert.deepEqual([...ids.keys()].map((key) => [key, person(key).gender]).sort(),
    [['C', 'M'], ['E', 'F'], ['F', 'M'], ['G1', 'M'], ['G2', 'F'], ['H', 'M'], ['M', 'F'], ['P', 'F'], ['T', 'F']]);
  // FHIR represents an affected person through Condition resources. The OPX
  // person view defaults to affected when diagnoses exist and no override is set.
  const p = person('P');
  assert.equal(p.carrierStatus || (p.disorders?.length ? 'affected' : ''), 'affected');
  assert.deepEqual(person('P').disorders.slice().sort(), [MONDO, 'Uncoded & clinical']);
  const detail = person('P').disorderDetails[MONDO];
  assert.equal(detail.omim, '261600');
  // XML spells out years, whereas FHIR and native JSON use the bare number.
  const years = (v) => String(v).replace(/ yrs$/, '');
  assert.equal(years(detail.atdiag), '5');
  assert.equal(detail.note, 'Review & confirm');
  assert.equal(years(person('P').disorderDetails['Uncoded & clinical'].atdiag), '12');
  assert.deepEqual(person('P').hpoTerms, [PRESENT_HPO]);
  assert.deepEqual(person('P').hpoAbsent, [ABSENT_HPO]);

  const pick = (t) => Object.fromEntries(fields.map((key) => [key, t[key] || '']));
  for (const key of ids.keys()) {
    const expected = key === 'P' ? probandTests : key === 'H' ? halfSiblingTests : [];
    assert.deepEqual((person(key).geneticTests || []).map(pick), expected.map(pick), 'genotypes for ' + key);
    if (key !== 'P') assert.deepEqual(person(key).disorders || [], [], 'diagnoses for ' + key);
  }
}

function withResolvedHpo(fn) {
  const original = new Map([PRESENT_HPO, ABSENT_HPO].map((id) => [id, lookup._cache[id]]));
  lookup._cache[PRESENT_HPO] = { label: 'Seizure' };
  lookup._cache[ABSENT_HPO] = { label: 'Intellectual disability' };
  try { return fn(); } finally {
    for (const [id, prev] of original) {
      if (prev === undefined) delete lookup._cache[id];
      else lookup._cache[id] = prev;
    }
  }
}

test('Invitae XML reload keeps a multigeneration family, clinical IDs and person-specific genotypes', () => {
  const graph = roundTripFamily();
  const reloaded = importXMLToDG(exportDGToXML(graph));
  assertRoundTripFamily(reloaded.DG.GG.makeGWithCollapsedMultiRankEdges(), [...FIELDS, 'transcript', 'method']);
});

test('GA4GH FHIR JSON reload keeps a multigeneration family, clinical IDs and person-specific genotypes', () => {
  const graph = roundTripFamily();
  const reloaded = withResolvedHpo(() => FHIR.initFromFHIR(FHIR.exportAsFHIR(graph.DG, 'all')));
  assertRoundTripFamily(reloaded, [...FIELDS, 'transcript', 'method']);
});

test('native OPX JSON snapshot reload keeps the same family, transcripts, methods and genotypes', () => {
  const snapshot = roundTripFamily().toJSON();
  const empty = PedigreeImport.initFromPhenotipsInternal([{ name: 'unrelated initial state' }]);
  const reloaded = new DynamicPositionedGraph(new PositionedGraph(empty));
  reloaded.fromJSON(snapshot);
  assertRoundTripFamily(reloaded.DG.GG.makeGWithCollapsedMultiRankEdges(), [...FIELDS, 'transcript', 'method']);
});

test('Invitae XML keeps readable phenotype labels and preserves resolved HPO codes', () => {
  const xml = withResolvedHpo(() => exportDGToXML(roundTripFamily()));
  const notes = parseMiniXml(xml).querySelectorAll('note');
  const present = notes.find((n) => n.getAttribute('string_title') === 'Phenotype');
  const absent = notes.find((n) => n.getAttribute('string_title') === 'Phenotype absent');
  assert.equal(present.getAttribute('string_value'), 'Seizure');
  assert.equal(present.getAttribute('opx_hpo'), PRESENT_HPO);
  assert.equal(absent.getAttribute('string_value'), 'Intellectual disability');
  assert.equal(absent.getAttribute('opx_hpo'), ABSENT_HPO);
  // Reopen with no ontology lookup: the code comes from the file, not label matching.
  const imported = importXMLToDG(xml).DG.GG;
  const p = imported.properties[people(imported).get('P')];
  assert.deepEqual([p.hpoTerms, p.hpoAbsent], [[PRESENT_HPO], [ABSENT_HPO]]);
});

test('offline XML re-export preserves both HPO labels and codes without consulting the legend', () => {
  const xml = '<tree><indi id="0" pat="1"><gender value="1"/><notes>' +
    '<note string_title="Phenotype" string_value="Seizure &amp; convulsions" opx_hpo="HP:0001250"/>' +
    '<note string_title="Phenotype absent" value="Intellectual disability" opx_hpo="HP:0001249"/>' +
    '</notes></indi></tree>';
  const graph = importXMLToDG(xml);
  const saved = exportDGToXML(graph);
  const notes = parseMiniXml(saved).querySelectorAll('note').filter(n => n.hasAttribute('opx_hpo'));
  assert.deepEqual(notes.map(n => ['string_title', 'opx_hpo', 'value', 'string_value'].map(k => n.getAttribute(k))), [
    ['Phenotype', 'HP:0001250', 'Seizure & convulsions', 'Seizure & convulsions'],
    ['Phenotype absent', 'HP:0001249', 'Intellectual disability', 'Intellectual disability']
  ]);
  const bundle = JSON.parse(FHIR.exportAsFHIR(graph.DG, 'all'));
  const labels = bundle.entry.flatMap(e => e.resource.valueCodeableConcept?.coding || [])
    .filter(c => c.code?.startsWith('HP:')).map(c => [c.code, c.display]);
  assert.deepEqual(labels, [['HP:0001250', 'Seizure & convulsions'], ['HP:0001249', 'Intellectual disability']]);
});

test('Invitae XML still imports uncoded phenotype notes and ignores invalid OPX HPO attributes', () => {
  const xml = '<tree><indi id="0" pat="1"><gender value="1"/><notes>' +
    '<note string_title="Phenotype" string_value="Legacy descriptive term"/>' +
    '<note string_title="Phenotype absent" value="Another legacy term" opx_hpo="MONDO:0009861"/>' +
    '</notes></indi></tree>';
  const p = importXMLToDG(xml).DG.GG.properties[0];
  assert.deepEqual(p.hpoTerms, ['Legacy descriptive term']);
  assert.deepEqual(p.hpoAbsent, ['Another legacy term']);
});

test('GA4GH FHIR JSON writes transcript as LOINC 51958-7 and method as Observation.method', () => {
  const bundle = JSON.parse(FHIR.exportAsFHIR(roundTripFamily().DG, 'all'));
  const pickComponent = (observation, code) => observation.component?.find(
    (component) => component.code.coding[0].system === 'http://loinc.org' && component.code.coding[0].code === code);
  const [observation] = bundle.entry.map((e) => e.resource)
    .filter((resource) => resource.resourceType === 'Observation' &&
      pickComponent(resource, '48004-6')?.valueCodeableConcept.text === 'c.1066-11G>A');
  assert.ok(observation);
  const transcript = pickComponent(observation, '51958-7');
  assert.deepEqual(transcript.valueCodeableConcept, { text: 'NM_000277.3' });
  assert.deepEqual(observation.method, { text: 'Sanger' });

  // External senders may use a coded CodeableConcept rather than the OPX text form.
  transcript.valueCodeableConcept = { coding: [{ code: 'NM_000277.3' }] };
  observation.method = { coding: [{ code: 'SANGER', display: 'Sanger' }] };
  const read = () => {
    const graph = FHIR.initFromFHIR(JSON.stringify(bundle));
    return graph.properties[people(graph).get('P')].geneticTests.find((t) => t.variant === 'c.1066-11G>A');
  };
  const coded = read();
  assert.equal(coded.transcript, 'NM_000277.3');
  assert.equal(coded.method, 'Sanger');
  // A previously exported FHIR document had neither element.
  observation.component.splice(observation.component.indexOf(transcript), 1);
  delete observation.method;
  const legacy = read();
  assert.equal(legacy.transcript, undefined);
  assert.equal(legacy.method, undefined);
  assert.equal(legacy.zygosity, 'het');
});

test('English and Portuguese preserve the same XML and JSON when clinical data match UI strings', t => {
  // Only the clock and the per-export GUID vary between saves of the same graph.
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 1, 1) });
  t.mock.method(InvitaeConverter, '_generateGUID', () => '00000000-0000-4000-8000-000000000001');
  const original = document.documentElement;
  t.after(() => { document.documentElement = original; });
  const graph = roundTripFamily();
  const base = graph.DG.GG;
  const proband = base.properties[people(base).get('P')];
  proband.fName = 'Consultand';
  proband.comments = 'Positive test';
  proband.disorderDetails[MONDO].note = 'Left';
  Object.assign(proband.geneticTests[0], {
    gene: 'GBA1', transcript: 'NM_000157.4', variant: 'c.[1448T>C;1483G>C;1497G>C]', protein: 'RecNciI', method: 'Gene panel'
  });
  const snapshot = lang => {
    document.documentElement = { getAttribute: () => lang };
    const xml = withResolvedHpo(() => exportDGToXML(graph));
    const loaded = importXMLToDG(xml).DG.GG;
    const person = loaded.properties[people(loaded).get('P')];
    assert.equal(person.fName, 'Consultand');
    assert.equal(person.disorderDetails[MONDO].note, 'Left');
    assert.equal(person.geneticTests[0].variant, proband.geneticTests[0].variant);
    assert.equal(person.geneticTests[0].protein, 'RecNciI');
    assert.equal(person.geneticTests[0].method, 'Gene panel');
    return { xml, json: graph.toJSON() };
  };
  assert.deepEqual(snapshot('en'), snapshot('pt-BR'));
});
