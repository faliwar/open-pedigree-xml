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
  hasAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attributes, name);
  }
  querySelectorAll(selector) {
    const sel = selector.trim();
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
            if (tag === '*' || ch.tagName === tag) next.push(ch);
          }
        }
        current = next;
      }
      return current;
    }
    const out = [];
    const walk = (n) => {
      for (const ch of n.children) {
        if (ch.tagName === sel) out.push(ch);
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
const { normalizeDetails } = await import('../src/script/model/clinicalData.js');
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
