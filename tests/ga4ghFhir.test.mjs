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

const { default: BaseGraph } = await import('../src/script/model/baseGraph.js');
const { default: RelationshipTracker } = await import('../src/script/model/relationshipTracker.js');
const { default: DefaultFhirTerminologyHelper } = await import('../src/script/DefaultFhirTerminologyHelper.js');
const { default: GA4GHFHIRConverter } = await import('../src/script/GA4GHFHIRConverter.js');
const { default: OntologyLookup } = await import('../src/script/ontologyLookup.js');

const FHIR_ID_RE = /^[A-Za-z0-9\-.]{1,64}$/;
const FHIR_DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/;

test('GA4GH export succeeds with disorders (regression for disorderLegend.getTerm crash) and produces valid HL7 FHIR R4 Document Bundle', () => {
  OntologyLookup._cache['MONDO:0008608'] = { label: 'Gaucher disease' };
  OntologyLookup._cache['HP:0001250'] = { label: 'Seizure' };

  // Simulate realistic browser editor environment where DisorderLegend has getDisorder() (NOT getTerm())
  const terminologyHelper = new DefaultFhirTerminologyHelper();
  globalThis.editor = {
    getFhirTerminologyHelper: () => terminologyHelper,
    getDisorderLegend: () => ({
      getDisorder: (id) => ({
        getName: () => (id === '230800' ? 'Gaucher disease type I' : String(id).replace(/__/g, ' '))
      })
    }),
    getHPOLegend: () => ({
      getTerm: (id) => ({
        getName: () => (id === 'HP:0001250' || id === 'HP_C_0001250' ? 'Seizure' : String(id).replace(/__/g, ' '))
      })
    })
  };

  const G = new BaseGraph();
  const tracker = new RelationshipTracker(G, 1);

  // Node 0: female proband with free-text accented diagnosis, MONDO, OMIM, Orphanet, HPO present & absent, and structured geneticTests
  const proband = G._addVertex(0, BaseGraph.TYPE.PERSON, {
    gender: 'F',
    fName: 'Maria',
    lName: 'Silva',
    externalID: 'PT-001',
    dob: '05/14/1988',
    disorders: ['Doença__de__Gaucher', 'MONDO:0008608', '230800', 'ORPHA:355'],
    disorderDetails: {
      'Doença de Gaucher': { atdiag: '32', note: 'Confirmada por ensaio enzimático' }
    },
    hpoTerms: ['HP:0001250', 'Esplenomegalia__moderada'],
    hpoAbsent: ['HP:0001263'],
    geneticTests: [{
      gene: 'GBA1',
      testType: 'targeted',
      variant: 'c.1226A>G',
      protein: 'p.Asn409Ser',
      zygosity: 'hom',
      classification: 'P',
      lab: 'LabGen',
      date: '2024-03-10',
      comment: 'Variante patogênica em homozigose'
    }],
    ethnicities: ['Ashkenazi Jewish', 'Brazilian'],
    evaluated: '+'
  }, G.defaultPersonNodeWidth);

  const partner = G._addVertex(null, BaseGraph.TYPE.PERSON, {
    gender: 'M',
    fName: 'João',
    lName: 'Silva',
    lifeStatus: 'deceased',
    dod: '11/02/2023',
    carrierStatus: 'carrier',
    comments: 'Portador heterozigoto'
  }, G.defaultPersonNodeWidth);

  // Virtual placeholder child on couple (must NOT be exported as a Patient)
  const chhub = tracker.createOrGetChildhub(proband, partner);
  const realChild = G._addVertex(null, BaseGraph.TYPE.PERSON, {
    gender: 'M',
    fName: 'Lucas',
    carrierStatus: 'presymptomatic'
  }, G.defaultPersonNodeWidth);
  const dummyChild = G._addVertex(null, BaseGraph.TYPE.PERSON, {
    gender: 'U',
    isVirtualDummyChild: true,
    isPlaceholder: true
  }, G.defaultPersonNodeWidth);
  G.addEdge(chhub, realChild, 1);
  G.addEdge(chhub, dummyChild, 1);

  const svgDiagram = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><text>Doença de Gaucher</text></svg>';
  const jsonText = GA4GHFHIRConverter.exportAsFHIR({ GG: G }, 'all', null, svgDiagram);
  const bundle = JSON.parse(jsonText);

  assert.equal(bundle.resourceType, 'Bundle');
  assert.equal(bundle.type, 'document');
  assert.match(bundle.id, FHIR_ID_RE);
  assert.match(bundle.timestamp, FHIR_DATETIME_RE, 'Bundle.timestamp uses valid ISO-8601 timezone offset');

  const fullUrls = new Set(bundle.entry.map((e) => e.fullUrl));
  for (const entry of bundle.entry) {
    assert.ok(entry.fullUrl.startsWith('urn:uuid:'), 'every Bundle entry has a urn:uuid fullUrl');
    assert.match(entry.resource.id, FHIR_ID_RE, `Resource.id (${entry.resource.id}) has no illegal colons`);
  }

  const composition = bundle.entry[0].resource;
  assert.equal(composition.resourceType, 'Composition');
  assert.match(composition.date, FHIR_DATETIME_RE);
  assert.ok(Array.isArray(composition.author), 'Composition.author must be an Array in FHIR R4');
  assert.equal(composition.author.length, 1);
  assert.ok(fullUrls.has(composition.author[0].reference));
  assert.ok(fullUrls.has(composition.subject.reference));

  // Verify virtual dummy child was excluded: only 3 real patients exported
  const patients = bundle.entry.filter((e) => e.resource.resourceType === 'Patient').map((e) => e.resource);
  assert.equal(patients.length, 3, 'virtual placeholder nodes are excluded from GA4GH export');

  // Verify node 0 mother link is KIN:027 (isBiologicalMother), not dropped due to falsy vertex 0
  const fmhs = bundle.entry.filter((e) => e.resource.resourceType === 'FamilyMemberHistory').map((e) => e.resource);
  const kinCodes = fmhs.map((f) => f.relationship.coding[0].code);
  assert.ok(kinCodes.includes('KIN:027'), 'node 0 mother exports as KIN:027 (isBiologicalMother)');
  assert.ok(kinCodes.includes('KIN:028'), 'father exports as KIN:028 (isBiologicalFather)');

  // Verify Condition encodings (free text desanitized, MONDO, OMIM, Orphanet, onsetAge, note)
  const conds = bundle.entry.filter((e) => e.resource.resourceType === 'Condition').map((e) => e.resource);
  assert.equal(conds.length, 4);
  const freeTextCond = conds.find((c) => c.code.text === 'Doença de Gaucher');
  assert.ok(freeTextCond, 'sanitized free-text disorder is desanitized cleanly');
  assert.equal(freeTextCond.onsetAge.value, 32);
  assert.equal(freeTextCond.note[0].text, 'Confirmada por ensaio enzimático');

  const mondoCond = conds.find((c) => c.code.coding && c.code.coding[0].code === 'MONDO:0008608');
  assert.ok(mondoCond);
  assert.equal(mondoCond.code.coding[0].system, 'http://purl.obolibrary.org/obo/mondo.owl');
  assert.equal(mondoCond.code.coding[0].display, 'Gaucher disease');

  const omimCond = conds.find((c) => c.code.coding && c.code.coding[0].code === '230800');
  assert.ok(omimCond);
  assert.equal(omimCond.code.coding[0].system, 'http://www.omim.org');

  const orphaCond = conds.find((c) => c.code.coding && c.code.coding[0].code === 'ORPHA:355');
  assert.ok(orphaCond);
  assert.equal(orphaCond.code.coding[0].system, 'http://www.orpha.net');

  // Every Observation has a required FHIR R4 code (1..1) and resolvable subject
  const obsList = bundle.entry.filter((e) => e.resource.resourceType === 'Observation').map((e) => e.resource);
  assert.ok(obsList.length >= 6);
  for (const obs of obsList) {
    assert.ok(obs.code && Array.isArray(obs.code.coding) && obs.code.coding.length > 0, 'Observation.code is present (FHIR R4 1..1)');
    assert.ok(fullUrls.has(obs.subject.reference), 'Observation.subject resolves inside Bundle');
  }

  // DocumentReference.content is an Array (FHIR R4 1..1..*), with valid UTF-8 SVG
  const docRefs = bundle.entry.filter((e) => e.resource.resourceType === 'DocumentReference').map((e) => e.resource);
  assert.equal(docRefs.length, 1);
  assert.ok(Array.isArray(docRefs[0].content), 'DocumentReference.content must be an Array in FHIR R4');
  const decodedSvg = Buffer.from(docRefs[0].content[0].attachment.data, 'base64').toString('utf8');
  assert.equal(decodedSvg, svgDiagram);
});

test('GA4GH round-trip preserves single parents, reassigned proband, consultand, twins (MZ/DZ/unknown), ART donors/surrogates, childless couples, and clinical fields', () => {
  delete globalThis.editor; // also verifies headless operation without global editor

  const G = new BaseGraph();
  const tracker = new RelationshipTracker(G, 1);

  // Node 0: single mother (consultand)
  const mother = G._addVertex(0, BaseGraph.TYPE.PERSON, {
    gender: 'F',
    fName: 'Ana',
    consultand: true,
    sexAtBirth: 'AFAB'
  }, G.defaultPersonNodeWidth);

  // Node 1: sperm donor linked via artLink alignment edge
  const spermDonor = G._addVertex(null, BaseGraph.TYPE.PERSON, {
    gender: 'M',
    artRole: 'donor',
    artKey: 1
  }, G.defaultPersonNodeWidth);

  const artHub = tracker.createOrGetChildhub(mother, spermDonor);
  const artDummy = G._addVertex(null, BaseGraph.TYPE.PERSON, {
    gender: 'U',
    isVirtualDummyChild: true,
    isPlaceholder: true
  }, G.defaultPersonNodeWidth);
  G.addEdge(artHub, artDummy, 1);
  const artRel = G.getRelationshipNode(mother, spermDonor);
  G.properties[artRel].artLink = true;

  // Single-parent childhub on mother with two unknown-zygosity twins, one of whom (twinA) is the reassigned proband!
  const singleHub = tracker.createOrGetSingleParentChildhub(mother);
  const twinA = G._addVertex(null, BaseGraph.TYPE.PERSON, {
    gender: 'F',
    fName: 'Clara',
    probandFlag: true,
    twinGroup: 1,
    monozygotic: false,
    zygosityUnknown: true,
    artLinks: [1],
    disorders: ['Breast cancer'],
    disorderDetails: { 'Breast cancer': { atdiag: '29', note: 'TNBC' } },
    geneticTests: [{ gene: 'BRCA1', variant: 'c.68_69del', protein: 'p.Glu23ValfsTer17', zygosity: 'het', classification: 'P', comment: 'Germline' }],
    lostContact: true,
    historyUnknown: true
  }, G.defaultPersonNodeWidth);

  const twinB = G._addVertex(null, BaseGraph.TYPE.PERSON, {
    gender: 'M',
    fName: ' Pedro',
    twinGroup: 1,
    monozygotic: false,
    zygosityUnknown: true,
    artLinks: [1]
  }, G.defaultPersonNodeWidth);
  G.addEdge(singleHub, twinA, 1);
  G.addEdge(singleHub, twinB, 1);

  // Childless broken consanguineous couple on twinB + spouse
  const spouse = G._addVertex(null, BaseGraph.TYPE.PERSON, {
    gender: 'F',
    fName: 'Beatriz',
    numPersons: 1
  }, G.defaultPersonNodeWidth);
  const coupleHub = tracker.createOrGetChildhub(twinB, spouse);
  const coupleDummy = G._addVertex(null, BaseGraph.TYPE.PERSON, {
    gender: 'U',
    isVirtualDummyChild: true,
    isPlaceholder: true
  }, G.defaultPersonNodeWidth);
  G.addEdge(coupleHub, coupleDummy, 1);
  const coupleRel = G.getRelationshipNode(twinB, spouse);
  G.properties[coupleRel].consangr = 'Y';
  G.properties[coupleRel].broken = true;

  const exported = GA4GHFHIRConverter.exportAsFHIR({ GG: G }, 'all');
  const parsed = JSON.parse(exported);

  // Verify hidden artLink did NOT produce a fake KIN:026 partner relationship between mother and spermDonor
  const fmhs = parsed.entry.filter((e) => e.resource.resourceType === 'FamilyMemberHistory').map((e) => e.resource);
  const kinList = fmhs.map((f) => f.relationship.coding[0].code);
  assert.ok(kinList.includes('KIN:004'), 'sperm donor exported as KIN:004 (isSpermDonor)');
  assert.ok(kinList.includes('KIN:009'), 'unknown-zygosity twins exported as KIN:009 (isTwin)');
  assert.ok(!kinList.includes('KIN:011'), 'unknown-zygosity twins are not misclassified as dizygotic KIN:011');
  assert.ok(kinList.includes('KIN:049'), 'broken consanguineous childless couple exported as KIN:049');
  for (const fmh of fmhs) {
    assert.notEqual(
      fmh.patient.reference,
      fmh.extension[0].valueReference.reference,
      'no person has a self-referential twin or relative edge'
    );
  }

  // Verify Consultand section exists alongside Proband section
  const comp = parsed.entry[0].resource;
  const consultandSec = comp.section.find((s) => s.code.coding[0].code === 'consultand');
  assert.ok(consultandSec && consultandSec.entry.length === 1, 'Consultand section exported');

  // Round-trip back into BaseGraph
  const imported = GA4GHFHIRConverter.initFromFHIR(exported);

  // Proband ('Clara') must be placed at vertex 0
  assert.equal(imported.properties[0].fName, 'Clara');
  assert.equal(imported.properties[0].probandFlag, true);
  assert.equal(imported.properties[0].zygosityUnknown, true);
  assert.equal(imported.properties[0].monozygotic, false);
  assert.equal(imported.properties[0].lostContact, true);
  assert.equal(imported.properties[0].historyUnknown, true);
  assert.deepEqual(imported.properties[0].disorders, ['Breast cancer']);
  assert.equal(imported.properties[0].disorderDetails['Breast cancer'].atdiag, '29');
  assert.equal(imported.properties[0].geneticTests.length, 1);
  assert.equal(imported.properties[0].geneticTests[0].gene, 'BRCA1');
  assert.equal(imported.properties[0].geneticTests[0].variant, 'c.68_69del');
  assert.equal(imported.properties[0].geneticTests[0].classification, 'P');

  // Count real (non-placeholder) persons: Ana, donor, Clara, Pedro, Beatriz = 5 (no fake 'unknown' single-parent father created!)
  const realIds = [];
  for (let v = 0; v <= imported.getMaxRealVertexId(); v++) {
    if (imported.isPerson(v) && !imported.properties[v].isPlaceholder && !imported.properties[v].isVirtualDummyChild) {
      realIds.push(v);
    }
  }
  assert.equal(realIds.length, 5, 'single-parent import does not invent a fake unknown parent');

  const anaId = realIds.find((id) => imported.properties[id].fName === 'Ana');
  assert.ok(anaId !== undefined);
  assert.equal(imported.properties[anaId].consultand, true);
  assert.equal(imported.properties[anaId].sexAtBirth, 'AFAB');

  const donorId = realIds.find((id) => imported.properties[id].artRole === 'donor');
  assert.ok(donorId !== undefined, 'sperm donor artRole restored');
  assert.deepEqual(imported.properties[0].artLinks, [imported.properties[donorId].artKey]);

  const pedroId = realIds.find((id) => (imported.properties[id].fName || '').trim() === 'Pedro');
  const beatrizId = realIds.find((id) => imported.properties[id].fName === 'Beatriz');
  assert.equal(imported.properties[beatrizId].numPersons, 1);
  const importedCoupleRel = imported.getRelationshipNode(pedroId, beatrizId);
  assert.ok(importedCoupleRel !== null, 'childless couple relationship line restored');
  assert.equal(imported.properties[importedCoupleRel].consangr, 'Y');
  assert.equal(imported.properties[importedCoupleRel].broken, true);
});

test('GA4GH privacy modes strip personal fields and deceased individuals are never marked unborn', () => {
  const G = new BaseGraph();
  G._addVertex(0, BaseGraph.TYPE.PERSON, {
    gender: 'M',
    fName: 'Carlos',
    lName: 'Mendes',
    externalID: 'SECRET-99',
    dob: '01/09/1970',
    dod: '04/20/2025',
    lifeStatus: 'deceased',
    comments: 'Nota confidencial',
    disorders: ['Melanoma'],
    disorderDetails: { Melanoma: { atdiag: '52', note: 'Detalhe privado' } },
    geneticTests: [{ gene: 'CDKN2A', variant: 'c.301G>T', classification: 'P', lab: 'PrivateLab', date: '2024-01-01', comment: 'Comentário privado' }]
  }, G.defaultPersonNodeWidth);

  const G2 = new BaseGraph();
  G2._addVertex(0, BaseGraph.TYPE.PERSON, {
    gender: 'U',
    lifeStatus: 'miscarriage',
    gestationAge: '14'
  }, G2.defaultPersonNodeWidth);

  const minimalBundle = JSON.parse(GA4GHFHIRConverter.exportAsFHIR({ GG: G }, 'minimal'));
  const pat = minimalBundle.entry.find((e) => e.resource.resourceType === 'Patient').resource;
  assert.equal(pat.name, undefined, 'name omitted in minimal privacy');
  assert.equal(pat.birthDate, undefined, 'birthDate omitted in minimal privacy');
  assert.equal(pat.identifier, undefined, 'external identifier omitted in minimal privacy');
  assert.equal(pat.deceasedBoolean, true);
  const unbornExt = pat.extension.find((x) => x.url.endsWith('patient-unborn'));
  assert.equal(unbornExt.valueBoolean, false, 'deceased adult is NOT marked patient-unborn in minimal/nopersonal privacy');

  const cond = minimalBundle.entry.find((e) => e.resource.resourceType === 'Condition').resource;
  assert.equal(cond.note, undefined, 'condition note omitted in minimal privacy');

  const obs = minimalBundle.entry.filter((e) => e.resource.resourceType === 'Observation').map((e) => e.resource);
  assert.equal(obs.some((o) => o.code.coding[0].code === '48767-8'), false, 'free-text comments omitted in minimal privacy');
  const varObs = obs.find((o) => o.code.coding[0].code === '69548-6');
  assert.equal(varObs.note, undefined, 'genetic test comment omitted in minimal privacy');

  const miscarriageBundle = JSON.parse(GA4GHFHIRConverter.exportAsFHIR({ GG: G2 }, 'nopersonal'));
  const miscarriagePat = miscarriageBundle.entry.find((e) => e.resource.resourceType === 'Patient').resource;
  assert.equal(miscarriagePat.extension.find((x) => x.url.endsWith('patient-unborn')).valueBoolean, true);
  assert.equal(miscarriagePat.deceasedString, 'miscarriage 14 weeks');
});

test('GA4GH import accepts external GA4GH Pedigree FHIR IG Bundles using HTTP fullUrls, Patient/<id> relative references, and SNOMED Condition codes', () => {
  const externalBundle = {
    resourceType: 'Bundle',
    type: 'document',
    entry: [
      {
        fullUrl: 'http://example.org/fhir/Composition/simpsons-pedigree',
        resource: {
          resourceType: 'Composition',
          id: 'simpsons-pedigree',
          meta: { profile: ['http://purl.org/ga4gh/pedigree-fhir-ig/StructureDefinition/Pedigree'] },
          status: 'final',
          type: { coding: [{ system: 'http://snomed.info/sct', code: '422432008' }] },
          subject: { reference: 'Patient/bart' },
          date: '2022-04-22',
          author: [{ reference: 'Organization/org1' }],
          title: 'Simpsons Pedigree',
          section: [
            { code: { coding: [{ system: 'http://purl.org/ga4gh/pedigree-fhir-ig/CodeSystem/SectionType', code: 'proband' }] }, entry: [{ reference: 'Patient/bart' }] },
            { code: { coding: [{ system: 'http://purl.org/ga4gh/pedigree-fhir-ig/CodeSystem/SectionType', code: 'individuals' }] }, entry: [{ reference: 'Patient/homer' }, { reference: 'Patient/marge' }, { reference: 'Patient/bart' }] },
            { code: { coding: [{ system: 'http://purl.org/ga4gh/pedigree-fhir-ig/CodeSystem/SectionType', code: 'relationships' }] }, entry: [{ reference: 'FamilyMemberHistory/rel-bart-homer' }, { reference: 'FamilyMemberHistory/rel-bart-marge' }] },
            { code: { coding: [{ system: 'http://purl.org/ga4gh/pedigree-fhir-ig/CodeSystem/SectionType', code: 'other' }] }, entry: [{ reference: 'Condition/cond-bart' }] }
          ]
        }
      },
      { fullUrl: 'http://example.org/fhir/Patient/homer', resource: { resourceType: 'Patient', id: 'homer', gender: 'male', name: [{ given: ['Homer'], family: 'Simpson' }] } },
      { fullUrl: 'http://example.org/fhir/Patient/marge', resource: { resourceType: 'Patient', id: 'marge', gender: 'female', name: [{ given: ['Marge'], family: 'Simpson' }] } },
      { fullUrl: 'http://example.org/fhir/Patient/bart', resource: { resourceType: 'Patient', id: 'bart', gender: 'male', name: [{ given: ['Bart'], family: 'Simpson' }] } },
      {
        fullUrl: 'http://example.org/fhir/FamilyMemberHistory/rel-bart-homer',
        resource: {
          resourceType: 'FamilyMemberHistory',
          id: 'rel-bart-homer',
          status: 'completed',
          patient: { reference: 'Patient/bart' },
          extension: [{ url: 'http://hl7.org/fhir/StructureDefinition/familymemberhistory-patient-record', valueReference: { reference: 'Patient/homer' } }],
          relationship: { coding: [{ system: 'http://purl.org/ga4gh/kin.fhir', code: 'KIN:028' }] }
        }
      },
      {
        fullUrl: 'http://example.org/fhir/FamilyMemberHistory/rel-bart-marge',
        resource: {
          resourceType: 'FamilyMemberHistory',
          id: 'rel-bart-marge',
          status: 'completed',
          patient: { reference: 'Patient/bart' },
          extension: [{ url: 'http://hl7.org/fhir/StructureDefinition/familymemberhistory-patient-record', valueReference: { reference: 'Patient/marge' } }],
          relationship: { coding: [{ system: 'http://purl.org/ga4gh/kin.fhir', code: 'KIN:027' }] }
        }
      },
      {
        fullUrl: 'http://example.org/fhir/Condition/cond-bart',
        resource: {
          resourceType: 'Condition',
          id: 'cond-bart',
          subject: { reference: 'Patient/bart' },
          code: { coding: [{ system: 'http://snomed.info/sct', code: '190781009', display: 'Gaucher disease' }] }
        }
      }
    ]
  };

  const G = GA4GHFHIRConverter.initFromFHIR(JSON.stringify(externalBundle));
  assert.equal(G.properties[0].fName, 'Bart', 'proband from Composition section placed at vertex 0');
  assert.deepEqual(G.properties[0].disorders, ['Gaucher disease'], 'SNOMED Condition imports human-readable display label');
  const parents = G.getParents(0);
  assert.equal(parents.length, 2);
});
