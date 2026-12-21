import BaseGraph from 'pedigree/model/baseGraph';
import RelationshipTracker from 'pedigree/model/relationshipTracker';
import DefaultFhirTerminologyHelper from 'pedigree/DefaultFhirTerminologyHelper';
import Disorder from 'pedigree/disorder';
import HPOTerm from 'pedigree/hpoTerm';
import { hpoId } from 'pedigree/model/conditionIds';

/**
 * Generates an RFC 4122 v4 UUID suitable for HL7 FHIR R4 logical Resource.id ([A-Za-z0-9\-\.]{1,64}).
 * @returns {String}
 */
function uuidv4() {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    return ([1e7] + -1e3 + -4e3 + -8e3 + -1e11).replace(/[018]/g, function (c) {
      return (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16);
    });
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
    var r = Math.random() * 16 | 0;
    var v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

function generateResourceId() {
  return uuidv4();
}

function toUrnUuid(id) {
  var str = String(id || '');
  if (str.startsWith('urn:uuid:')) return str;
  return 'urn:uuid:' + str;
}

function getTerminologyHelper() {
  if (typeof editor !== 'undefined' && editor && typeof editor.getFhirTerminologyHelper === 'function') {
    var helper = editor.getFhirTerminologyHelper();
    if (helper) return helper;
  }
  if (!GA4GHFHIRConverter._defaultTerminologyHelper) {
    GA4GHFHIRConverter._defaultTerminologyHelper = new DefaultFhirTerminologyHelper();
  }
  return GA4GHFHIRConverter._defaultTerminologyHelper;
}

function registerLookupKeys(map, resource, fullUrl, value) {
  if (fullUrl) {
    map[fullUrl] = value;
  }
  if (resource && resource.id) {
    var rawId = String(resource.id);
    var bareId = rawId.startsWith('urn:uuid:') ? rawId.substring(9) : (rawId.startsWith('#') ? rawId.substring(1) : rawId);
    map[rawId] = value;
    map[bareId] = value;
    map['#' + bareId] = value;
    map['urn:uuid:' + bareId] = value;
    if (resource.resourceType) {
      map[resource.resourceType + '/' + bareId] = value;
    }
  }
}

function resolveLookup(map, reference) {
  if (!reference) return undefined;
  if (map.hasOwnProperty(reference)) return map[reference];
  var refStr = String(reference);
  var slashIdx = refStr.lastIndexOf('/');
  if (slashIdx !== -1 && slashIdx < refStr.length - 1) {
    var tail = refStr.substring(slashIdx + 1);
    if (map.hasOwnProperty(tail)) return map[tail];
    if ( resourceTypeMatch(refStr, map, tail) ) return map[resourceTypeMatch(refStr, map, tail)];
  }
  return undefined;
}

function resourceTypeMatch(refStr, map, tail) {
  var parts = refStr.split('/');
  if (parts.length >= 2) {
    var typed = parts[parts.length - 2] + '/' + tail;
    if (map.hasOwnProperty(typed)) return typed;
  }
  return null;
}

var GA4GHFHIRConverter = function () {
};

GA4GHFHIRConverter.prototype = {};

// OPX draws siblings with no recorded parents under one hidden parent. Rebuild that
// structure only for explicit full-sibling/twin groups, never from a shared surname,
// a generic sibling code (KIN:007), or a half-sibling relationship (KIN:012).
function restoreParentlessSibships(nodes, ids, graph, tracker) {
  const seen = new Set();
  for (const node of nodes) {
    if (!node.siblings || seen.has(node)) continue;
    const group = new Set([node]);
    // Set iteration also visits newly discovered siblings (including chains of links).
    for (const member of group) {
      seen.add(member);
      for (const sibling of member.siblings) group.add(sibling);
    }
    const children = Array.from(group, member => ids[member.nodeId]);
    // Explicit parentage takes precedence. Never give a child two parent relationships.
    if (children.some(id => graph.getProducingRelationship(id) != null)) continue;

    const parent = graph._addVertex(null, BaseGraph.TYPE.PERSON,
      { gender: 'U', comments: '', isVirtualParent: true }, graph.defaultPersonNodeWidth);
    const hub = tracker.createOrGetSingleParentChildhub(parent);
    for (const child of children) graph.addEdge(hub, child, tracker.defaultEdgeWeight);
  }
}

/* ===============================================================================================
 *
 * Creates and returns a BaseGraph from a text string in the "FHIR JSON" format.
 *
 * Supports both a FHIR R4 Document/Collection Bundle whose first Composition follows the
 * GA4GH Pedigree IG and a standalone Composition with contained resources.
 * ===============================================================================================
 */

GA4GHFHIRConverter.initFromFHIR = function (inputText) {
  let inputResource = null;
  try {
    inputResource = JSON.parse(inputText);
  } catch (err) {
    throw 'Unable to import pedigree: input is not a valid JSON string '
    + err;
  }
  if (!inputResource || typeof inputResource !== 'object') {
    throw 'Unable to import pedigree: input is not expected JSON format';
  }

  let compositionResource = undefined;
  let resourceEntries = undefined; // [{ fullUrl, resource }]

  let isPedigreeComposition = function (res) {
    if (!res || res.resourceType !== 'Composition') return false;
    if (res.meta && Array.isArray(res.meta.profile) &&
      res.meta.profile.some(function (p) { return String(p).indexOf('ga4gh/pedigree-fhir-ig') !== -1; })) {
      return true;
    }
    if (res.type && Array.isArray(res.type.coding) &&
      res.type.coding.some(function (c) { return c && c.code === '422432008'; })) {
      return true;
    }
    if (Array.isArray(res.section) && res.section.some(function (s) {
      return s && s.code && Array.isArray(s.code.coding) && s.code.coding.some(function (c) {
        return c && String(c.system || '').indexOf('ga4gh/pedigree-fhir-ig') !== -1;
      });
    })) {
      return true;
    }
    return false;
  };

  if (isPedigreeComposition(inputResource)) {
    compositionResource = inputResource;
    resourceEntries = (inputResource.contained || []).map(function (r) { return { fullUrl: null, resource: r }; });
  } else if (inputResource.resourceType === 'Bundle' && Array.isArray(inputResource.entry) && inputResource.entry.length > 0) {
    let compEntry = inputResource.entry.find(function (e) { return e && isPedigreeComposition(e.resource); });
    if (compEntry) {
      compositionResource = compEntry.resource;
      resourceEntries = inputResource.entry
        .filter(function (e) { return e && e.resource; })
        .map(function (e) { return { fullUrl: e.fullUrl || null, resource: e.resource }; });
      if (Array.isArray(compositionResource.contained)) {
        compositionResource.contained.forEach(function (r) {
          if (r) resourceEntries.push({ fullUrl: null, resource: r });
        });
      }
    }
  }

  if (!compositionResource || !resourceEntries) {
    throw 'Unable to import pedigree: input is not expected JSON format';
  }

  let twinTracker = { 'nextTwinGroupId': 1, 'lookup': {}, 'groupIdLookup': {} };
  let containedResourcesLookup = {};
  let patientEntries = [];
  let familyHistoryResources = [];
  let conditionResources = [];
  let observationResources = [];

  for (let i = 0; i < resourceEntries.length; i++) {
    let entry = resourceEntries[i];
    let res = entry && entry.resource;
    if (res && (res.hasOwnProperty('id') || entry.fullUrl)) {
      registerLookupKeys(containedResourcesLookup, res, entry.fullUrl, res);
      if (res.resourceType === 'Patient') {
        patientEntries.push(entry);
      } else if (res.resourceType === 'FamilyMemberHistory') {
        familyHistoryResources.push(res);
      } else if (res.resourceType === 'Condition') {
        conditionResources.push(res);
      } else if (res.resourceType === 'Observation') {
        observationResources.push(res);
      }
    }
  }

  let newG = new BaseGraph();

  let nodeData = [];
  let nodeDataLookup = {};
  for (const patEntry of patientEntries) {
    const patientResource = patEntry.resource;
    const node = this.extractDataFromPatient(patientResource, containedResourcesLookup, twinTracker);
    node.nodeId = nodeData.length;
    if (!node.properties.id) {
      node.properties.id = patEntry.fullUrl || ('patient_' + node.nodeId);
    }
    nodeData.push(node);
    registerLookupKeys(nodeDataLookup, patientResource, patEntry.fullUrl, node);
  }

  // Identify proband and consultand(s) from Composition sections (falling back to Composition.subject)
  let probandNode = null;
  let consultandNodes = new Set();
  if (Array.isArray(compositionResource.section)) {
    for (const sec of compositionResource.section) {
      if (!sec || !Array.isArray(sec.entry)) continue;
      let secCode = (sec.code && Array.isArray(sec.code.coding) && sec.code.coding[0]) ? sec.code.coding[0].code : '';
      if (secCode === 'proband') {
        for (const ent of sec.entry) {
          let target = ent && resolveLookup(nodeDataLookup, ent.reference);
          if (target) { probandNode = target; break; }
        }
      } else if (secCode === 'consultand') {
        for (const ent of sec.entry) {
          let target = ent && resolveLookup(nodeDataLookup, ent.reference);
          if (target) consultandNodes.add(target);
        }
      }
    }
  }
  if (!probandNode && compositionResource.subject && compositionResource.subject.reference) {
    probandNode = resolveLookup(nodeDataLookup, compositionResource.subject.reference) || null;
  }
  for (const cNode of consultandNodes) {
    cNode.properties.consultand = true;
  }

  let artTracker = { nextKey: 1, keyByNodeId: {}, links: [] };

  for (const fmhResource of familyHistoryResources) {
    this.extractDataFromFMH(fmhResource, nodeDataLookup, containedResourcesLookup, twinTracker, artTracker);
  }

  for (const conditionResource of conditionResources) {
    this.extractDataFromCondition(conditionResource, nodeDataLookup, containedResourcesLookup, twinTracker);
  }

  for (const observationResource of observationResources) {
    this.extractDataFromObservation(observationResource, nodeDataLookup, containedResourcesLookup, twinTracker);
  }

  // Order vertices so that the proband receives vertex ID 0 (OPX's default proband slot)
  let orderedNodes = nodeData.slice();
  if (probandNode) {
    let pIdx = orderedNodes.indexOf(probandNode);
    if (pIdx > 0) {
      orderedNodes.splice(pIdx, 1);
      orderedNodes.unshift(probandNode);
    }
    probandNode.properties.probandFlag = true;
  }

  let nodeIdToPedigreeId = {};

  // first pass: add all vertices and assign vertex IDs
  for (const nextPerson of orderedNodes) {
    if (nextPerson.nodeId in twinTracker.lookup) {
      nextPerson.properties.twinGroup = twinTracker.lookup[nextPerson.nodeId];
    } else {
      delete nextPerson.properties.zygosityUnknown;
    }

    let cleanProps = Object.assign({}, nextPerson.properties);
    // Keep externalID (from Patient.identifier), remove internal FHIR logical id
    delete cleanProps.id;

    let pedigreeID = newG._addVertex(null, BaseGraph.TYPE.PERSON, cleanProps,
      newG.defaultPersonNodeWidth);
    nodeIdToPedigreeId[nextPerson.nodeId] = pedigreeID;
  }

  let defaultEdgeWeight = 1;
  let relationshipTracker = new RelationshipTracker(newG, defaultEdgeWeight);

  // second pass (once all vertex IDs are known): process parents/children & add edges
  for (let i = 0; i < nodeData.length; i++) {
    let nextPerson = nodeData[i];
    let personID = nodeIdToPedigreeId[nextPerson.nodeId];

    let parentNodeIds = [];
    if (nextPerson.hasOwnProperty('mother') && nextPerson.mother != null) {
      parentNodeIds.push(nextPerson.mother);
    }
    if (nextPerson.hasOwnProperty('father') && nextPerson.father != null && parentNodeIds.indexOf(nextPerson.father) === -1) {
      parentNodeIds.push(nextPerson.father);
    }
    if (Array.isArray(nextPerson.extraParents)) {
      for (const ep of nextPerson.extraParents) {
        if (ep != null && parentNodeIds.indexOf(ep) === -1 && parentNodeIds.length < 2) {
          parentNodeIds.push(ep);
        }
      }
    }

    if (parentNodeIds.length === 0) {
      continue;
    }

    let parentPedigreeIds = parentNodeIds.map(function (nid) { return nodeIdToPedigreeId[nid]; });
    if (parentPedigreeIds.indexOf(personID) !== -1) {
      throw 'Unable to import pedigree: a person is declared to be his or hew own parent';
    }

    let chhubID;
    if (parentPedigreeIds.length === 1) {
      chhubID = relationshipTracker.createOrGetSingleParentChildhub(parentPedigreeIds[0]);
    } else {
      chhubID = relationshipTracker.createOrGetChildhub(parentPedigreeIds[0], parentPedigreeIds[1]);
    }

    newG.addEdge(chhubID, personID, defaultEdgeWeight);
  }

  restoreParentlessSibships(nodeData, nodeIdToPedigreeId, newG, relationshipTracker);

  // third pass: ensure all partner relationships exist (including childless couples) and apply consanguinity / broken flags
  for (const nextPerson of nodeData) {
    if (!nextPerson.partners) continue;
    let nextPersonId = nodeIdToPedigreeId[nextPerson.nodeId];
    for (let i = 0; i < nextPerson.partners.length; i++) {
      const partnerNodeIdx = nextPerson.partners[i];
      if (partnerNodeIdx < nextPerson.nodeId) {
        continue; // already processed from the other side
      }
      const partnerId = nodeIdToPedigreeId[partnerNodeIdx];
      if (partnerId === undefined || partnerId === nextPersonId) continue;

      let relNode = newG.getRelationshipNode(nextPersonId, partnerId);
      if (relNode == null) {
        // Childless couple: create relationship + childhub + virtual dummy placeholder child
        let chhubId = relationshipTracker.createOrGetChildhub(nextPersonId, partnerId);
        let dummyChildId = newG._addVertex(null, BaseGraph.TYPE.PERSON, {
          'gender': 'U',
          'comments': '',
          'isVirtualDummyChild': true,
          'isPlaceholder': true
        }, newG.defaultPersonNodeWidth);
        newG.addEdge(chhubId, dummyChildId, defaultEdgeWeight);
        relNode = newG.getRelationshipNode(nextPersonId, partnerId);
      }

      const partnerType = nextPerson.partnerType[i];
      if (relNode != null && partnerType) {
        let relProperties = newG.properties[relNode];
        if (partnerType.consangr) {
          if (relProperties['consangr'] !== 'Y') {
            relProperties['consangr'] = 'Y';
            let nextGreatGrandParents = newG.getParentGenerations(nextPersonId, 3);
            let partnerGreatGrandParents = newG.getParentGenerations(partnerId, 3);
            for (let elem of nextGreatGrandParents) {
              if (partnerGreatGrandParents.has(elem)) {
                relProperties['consangr'] = 'A';
                break;
              }
            }
          }
        }
        if (partnerType.broken) {
          relProperties['broken'] = true;
        }
      }
    }
  }

  // fourth pass: attach hidden artLink alignment edges for gamete donors / surrogates so OPX places them beside the rearing parent
  let linkedArtNodes = new Set();
  for (const link of artTracker.links) {
    let childNode = nodeData[link.childNodeId];
    let donorPedId = nodeIdToPedigreeId[link.artNodeId];
    if (!childNode || donorPedId === undefined || linkedArtNodes.has(donorPedId)) continue;
    let anchorNodeIdx = (childNode.mother != null) ? childNode.mother : (childNode.father != null ? childNode.father : (childNode.extraParents && childNode.extraParents[0]));
    if (anchorNodeIdx != null && anchorNodeIdx !== link.artNodeId) {
      let anchorPedId = nodeIdToPedigreeId[anchorNodeIdx];
      if (anchorPedId !== undefined && newG.getRelationshipNode(donorPedId, anchorPedId) == null) {
        let chhubId = relationshipTracker.createOrGetChildhub(donorPedId, anchorPedId);
        let dummyChildId = newG._addVertex(null, BaseGraph.TYPE.PERSON, {
          'gender': 'U',
          'comments': '',
          'isVirtualDummyChild': true,
          'isPlaceholder': true
        }, newG.defaultPersonNodeWidth);
        newG.addEdge(chhubId, dummyChildId, defaultEdgeWeight);
        let artRelNode = newG.getRelationshipNode(donorPedId, anchorPedId);
        if (artRelNode != null) {
          newG.properties[artRelNode]['artLink'] = true;
        }
        linkedArtNodes.add(donorPedId);
      }
    }
  }

  try {
    newG.validate();
  } catch (err) {
    if (String(err).startsWith('Assertion failed: disconnected component')) {
      throw 'The FHIR pedigree contains a disconnected component. Check the family links or export the original pedigree again with the updated OPX.';
    }
    throw err;
  }
  return newG;
};

GA4GHFHIRConverter.extractDataFromFMH = function (familyHistoryResource,
  nodeDataLookup, containedResourcesLookup, twinTracker, artTracker) {

  if (!familyHistoryResource || !familyHistoryResource.patient) return;
  let firstFamilyMember = familyHistoryResource.patient.reference;
  let secondFamilyMember = undefined;
  let rel = undefined;

  if (Array.isArray(familyHistoryResource.extension)) {
    for (const ext of familyHistoryResource.extension) {
      if (ext && ext.url === 'http://hl7.org/fhir/StructureDefinition/familymemberhistory-patient-record' && ext.valueReference) {
        secondFamilyMember = ext.valueReference.reference;
        break;
      }
    }
  }
  if (!firstFamilyMember || !secondFamilyMember) {
    return;
  }
  if (familyHistoryResource.relationship && Array.isArray(familyHistoryResource.relationship.coding)) {
    for (const coding of familyHistoryResource.relationship.coding) {
      if (coding && coding.system === 'http://purl.org/ga4gh/kin.fhir') {
        rel = coding.code;
        break;
      }
    }
  }
  if (!rel) {
    return;
  }

  let firstNodeData = resolveLookup(nodeDataLookup, firstFamilyMember);
  let secondNodeData = resolveLookup(nodeDataLookup, secondFamilyMember);
  if (!firstNodeData || !secondNodeData) {
    return;
  }

  const isTwin = rel === 'KIN:009' || rel === 'KIN:010' || rel === 'KIN:011';
  if (rel === 'KIN:008' || isTwin) {
    if (firstNodeData === secondNodeData) return;
    firstNodeData.siblings = firstNodeData.siblings || new Set();
    secondNodeData.siblings = secondNodeData.siblings || new Set();
    firstNodeData.siblings.add(secondNodeData);
    secondNodeData.siblings.add(firstNodeData);
    if (!isTwin) return;
  }

  if (rel === 'KIN:027') {
    // Biological mother
    if ('mother' in firstNodeData && firstNodeData.mother !== secondNodeData.nodeId) {
      if (!('father' in firstNodeData)) {
        firstNodeData.father = firstNodeData.mother;
      } else {
        firstNodeData.extraParents = firstNodeData.extraParents || [];
        firstNodeData.extraParents.push(firstNodeData.mother);
      }
    }
    firstNodeData.mother = secondNodeData.nodeId;
  } else if (rel === 'KIN:028') {
    // Biological father
    if ('father' in firstNodeData && firstNodeData.father !== secondNodeData.nodeId) {
      if (!('mother' in firstNodeData)) {
        firstNodeData.mother = firstNodeData.father;
      } else {
        firstNodeData.extraParents = firstNodeData.extraParents || [];
        firstNodeData.extraParents.push(firstNodeData.father);
      }
    }
    firstNodeData.father = secondNodeData.nodeId;
  } else if (rel === 'KIN:003' || rel === 'KIN:020' || rel === 'KIN:021' || rel === 'KIN:022' || rel === 'KIN:023') {
    // Biological parent (unknown sex), parent figure, foster, adoptive, or step-parent
    if (rel === 'KIN:022') {
      firstNodeData.properties.isAdopted = true;
    }
    let secondGender = secondNodeData.properties ? secondNodeData.properties.gender : 'U';
    if (secondGender === 'M' && !('father' in firstNodeData)) {
      firstNodeData.father = secondNodeData.nodeId;
    } else if (secondGender === 'F' && !('mother' in firstNodeData)) {
      firstNodeData.mother = secondNodeData.nodeId;
    } else if (!('father' in firstNodeData)) {
      firstNodeData.father = secondNodeData.nodeId;
    } else if (!('mother' in firstNodeData)) {
      firstNodeData.mother = secondNodeData.nodeId;
    } else {
      firstNodeData.extraParents = firstNodeData.extraParents || [];
      firstNodeData.extraParents.push(secondNodeData.nodeId);
    }
  } else if (rel === 'KIN:004' || rel === 'KIN:038' || rel === 'KIN:005' || rel === 'KIN:006' || rel === 'KIN:029') {
    // Sperm donor, ovum donor, gestational carrier (surrogate), surrogate ovum donor, mitochondrial donor
    secondNodeData.properties.artRole = (rel === 'KIN:005') ? 'surrogate' : 'donor';
    if (artTracker) {
      let key = artTracker.keyByNodeId[secondNodeData.nodeId];
      if (!key) {
        key = artTracker.nextKey++;
        artTracker.keyByNodeId[secondNodeData.nodeId] = key;
        secondNodeData.properties.artKey = key;
      }
      if (!Array.isArray(firstNodeData.properties.artLinks)) {
        firstNodeData.properties.artLinks = [];
      }
      if (firstNodeData.properties.artLinks.indexOf(key) === -1) {
        firstNodeData.properties.artLinks.push(key);
      }
      artTracker.links.push({ childNodeId: firstNodeData.nodeId, artNodeId: secondNodeData.nodeId });
    }
  } else if (rel === 'KIN:026' || rel === 'KIN:030' || rel === 'KIN:048' || rel === 'KIN:049') {
    // Partner / consanguineous / broken
    let isConsang = (rel === 'KIN:030' || rel === 'KIN:049');
    let isBroken = (rel === 'KIN:048' || rel === 'KIN:049');
    if ('partners' in firstNodeData) {
      firstNodeData.partners.push(secondNodeData.nodeId);
      firstNodeData.partnerType.push({ consangr: isConsang, broken: isBroken });
    } else {
      firstNodeData.partners = [secondNodeData.nodeId];
      firstNodeData.partnerType = [{ consangr: isConsang, broken: isBroken }];
    }
    if ('partners' in secondNodeData) {
      secondNodeData.partners.push(firstNodeData.nodeId);
      secondNodeData.partnerType.push({ consangr: isConsang, broken: isBroken });
    } else {
      secondNodeData.partners = [firstNodeData.nodeId];
      secondNodeData.partnerType = [{ consangr: isConsang, broken: isBroken }];
    }
  } else if (isTwin) {
    // Twin (unknown zygosity), Monozygotic twin, or Polyzygotic twin
    let isMono = (rel === 'KIN:010');
    let isUnknownZyg = (rel === 'KIN:009');
    firstNodeData.properties.monozygotic = isMono;
    secondNodeData.properties.monozygotic = isMono;
    if (isUnknownZyg) {
      firstNodeData.properties.zygosityUnknown = true;
      secondNodeData.properties.zygosityUnknown = true;
    }
    let firstNodeTwinGroup = twinTracker.lookup[firstNodeData.nodeId];
    let secondNodeTwinGroup = twinTracker.lookup[secondNodeData.nodeId];

    if (!firstNodeTwinGroup && !secondNodeTwinGroup) {
      twinTracker.lookup[firstNodeData.nodeId] = twinTracker.nextTwinGroupId;
      twinTracker.lookup[secondNodeData.nodeId] = twinTracker.nextTwinGroupId;
      twinTracker.groupIdLookup[twinTracker.nextTwinGroupId] = [firstNodeData.nodeId, secondNodeData.nodeId];
      twinTracker.nextTwinGroupId = twinTracker.nextTwinGroupId + 1;
    } else if (!firstNodeTwinGroup) {
      twinTracker.lookup[firstNodeData.nodeId] = secondNodeTwinGroup;
      twinTracker.groupIdLookup[secondNodeTwinGroup].push(firstNodeData.nodeId);
    } else if (!secondNodeTwinGroup) {
      twinTracker.lookup[secondNodeData.nodeId] = firstNodeTwinGroup;
      twinTracker.groupIdLookup[firstNodeTwinGroup].push(secondNodeData.nodeId);
    } else if (firstNodeTwinGroup !== secondNodeTwinGroup) {
      for (const n of twinTracker.groupIdLookup[secondNodeTwinGroup]) {
        twinTracker.lookup[n] = firstNodeTwinGroup;
        twinTracker.groupIdLookup[firstNodeTwinGroup].push(n);
      }
      delete twinTracker.groupIdLookup[secondNodeTwinGroup];
    }
  }
};

GA4GHFHIRConverter.extractDataFromCondition = function (conditionResource, nodeDataLookup, containedResourcesLookup, twinTracker) {
  if (!conditionResource || !conditionResource.subject || !conditionResource.code) {
    return;
  }

  let nodeData = resolveLookup(nodeDataLookup, conditionResource.subject.reference);
  if (!nodeData) {
    return;
  }

  let fhirTerminologyHelper = getTerminologyHelper();
  const identifiers = fhirTerminologyHelper.getConditionIdentifiers &&
    fhirTerminologyHelper.getConditionIdentifiers(conditionResource.code);
  let conditionToAdd = identifiers ? identifiers.id :
    fhirTerminologyHelper.getDisorderFromCodeableConcept(conditionResource.code, false);

  if (conditionToAdd) {
    if ('disorders' in nodeData.properties) {
      if (nodeData.properties.disorders.indexOf(conditionToAdd) === -1) {
        nodeData.properties.disorders.push(conditionToAdd);
      }
    } else {
      nodeData.properties.disorders = [conditionToAdd];
    }

    // Restore optional onset age / condition note into disorderDetails
    let onsetVal = '';
    if (conditionResource.onsetAge && conditionResource.onsetAge.value !== undefined) {
      onsetVal = String(conditionResource.onsetAge.value);
    } else if (conditionResource.onsetString) {
      onsetVal = String(conditionResource.onsetString);
    }
    let noteVal = '';
    if (Array.isArray(conditionResource.note) && conditionResource.note.length > 0) {
      noteVal = conditionResource.note.map(function (n) { return n && n.text ? n.text : ''; }).filter(Boolean).join('\n');
    }
    const label = identifiers && identifiers.label !== conditionToAdd && identifiers.label;
    if (onsetVal || noteVal || label || (identifiers && identifiers.omim)) {
      let detailKey = Disorder.desanitizeID(conditionToAdd);
      nodeData.properties.disorderDetails = nodeData.properties.disorderDetails || {};
      let existing = nodeData.properties.disorderDetails[detailKey] || {};
      if (label) existing.ontologyLabel = label;
      if (identifiers && identifiers.omim) existing.omim = identifiers.omim;
      if (onsetVal && !existing.atdiag && !existing.onset) {
        existing.atdiag = onsetVal;
      }
      if (noteVal && !existing.note) {
        existing.note = noteVal;
      }
      nodeData.properties.disorderDetails[detailKey] = existing;
    }
  }
};

GA4GHFHIRConverter.extractDataFromObservation = function (observationResource, nodeDataLookup, containedResourcesLookup, twinTracker) {
  if (!observationResource || !observationResource.subject) {
    return;
  }

  let nodeData = resolveLookup(nodeDataLookup, observationResource.subject.reference);
  if (!nodeData) {
    return;
  }

  let fhirTerminologyHelper = getTerminologyHelper();
  let foundCode = false;

  // Check structured Observation.code first for unambiguous OPX / HL7 Genomics / LOINC observations
  if (observationResource.code && Array.isArray(observationResource.code.coding)) {
    for (const coding of observationResource.code.coding) {
      if (!coding) continue;
      // Structured genetic variant assessment (HL7 Genomics Reporting LOINC 69548-6)
      if (coding.system === 'http://loinc.org' && coding.code === '69548-6' && Array.isArray(observationResource.component)) {
        let test = { gene: '', testType: '', variant: '', protein: '', zygosity: '', classification: '' };
        for (const comp of observationResource.component) {
          let cCoding = comp && comp.code && Array.isArray(comp.code.coding) && comp.code.coding[0];
          let cCode = cCoding ? cCoding.code : '';
          let cText = (comp && comp.valueCodeableConcept && (comp.valueCodeableConcept.text || (comp.valueCodeableConcept.coding && comp.valueCodeableConcept.coding[0] && (comp.valueCodeableConcept.coding[0].code || comp.valueCodeableConcept.coding[0].display)))) || comp.valueString || '';
          if (cCode === '48018-6') test.gene = cText;
          else if (cCode === '51958-7' && cCoding.system === 'http://loinc.org' && cText) test.transcript = cText;
          else if (cCode === '48004-6') test.variant = cText;
          else if (cCode === '48005-3') test.protein = cText;
          else if (cCode === '53034-5') test.zygosity = cText;
          else if (cCode === '53037-8') test.classification = cText;
          else if (cCode === 'test-type') test.testType = cText;
          else if (cCode === 'test-lab') test.lab = cText;
          else if (cCode === 'test-date') test.date = cText;
        }
        const method = observationResource.method;
        if (method) {
          const methodCoding = Array.isArray(method.coding) && method.coding.find((c) => c && (c.display || c.code));
          const methodText = method.text || (methodCoding && (methodCoding.display || methodCoding.code));
          if (methodText) test.method = methodText;
        }
        if (Array.isArray(observationResource.note) && observationResource.note.length > 0) {
          test.comment = observationResource.note.map(function (n) { return n && n.text ? n.text : ''; }).filter(Boolean).join('\n');
        }
        if (test.gene || test.variant) {
          nodeData.properties.geneticTests = nodeData.properties.geneticTests || [];
          nodeData.properties.geneticTests.push(test);
          foundCode = true;
          break;
        }
      }
      // Sex assigned at birth (LOINC 76689-9)
      if (coding.system === 'http://loinc.org' && coding.code === '76689-9' && observationResource.valueCodeableConcept) {
        let vCodings = observationResource.valueCodeableConcept.coding || [];
        let vText = (observationResource.valueCodeableConcept.text || '').toUpperCase();
        for (const vc of vCodings) {
          if (vc && (vc.code === 'LA2-8' || vc.code === 'M' || vc.code === 'male')) { nodeData.properties.sexAtBirth = 'AMAB'; foundCode = true; }
          else if (vc && (vc.code === 'LA3-6' || vc.code === 'F' || vc.code === 'female')) { nodeData.properties.sexAtBirth = 'AFAB'; foundCode = true; }
          else if (vc && (vc.code === 'LA46-8' || vc.code === 'UNK' || vc.code === 'unknown')) { nodeData.properties.sexAtBirth = 'UAAB'; foundCode = true; }
        }
        if (!foundCode && (vText === 'AMAB' || vText === 'AFAB' || vText === 'UAAB')) {
          nodeData.properties.sexAtBirth = vText;
          foundCode = true;
        }
        if (foundCode) break;
      }
      // Race or ethnicity / Ancestry (LOINC 46463-6)
      if (coding.system === 'http://loinc.org' && coding.code === '46463-6' && observationResource.valueString) {
        let parts = observationResource.valueString.split(';').map(function (s) { return s.trim(); }).filter(Boolean);
        if (parts.length > 0) {
          nodeData.properties.ethnicities = parts;
          foundCode = true;
          break;
        }
      }
      // Grouped person count (PersonGroup: 'n' -> 1, or 2..9)
      if (coding.system === 'http://purl.org/ga4gh/pedigree-fhir-ig/CodeSystem/ObservationType' && coding.code === 'group-size' && typeof observationResource.valueInteger === 'number') {
        nodeData.properties.numPersons = observationResource.valueInteger;
        foundCode = true;
        break;
      }
      // Family history unknown (SNOMED 407559004)
      if (coding.system === 'http://snomed.info/sct' && coding.code === '407559004' && observationResource.valueBoolean) {
        nodeData.properties.historyUnknown = true;
        foundCode = true;
        break;
      }
    }
  }

  if (!foundCode && observationResource.valueCodeableConcept) {
    let vCodings = Array.isArray(observationResource.valueCodeableConcept.coding)
      ? observationResource.valueCodeableConcept.coding
      : [];
    for (const coding of vCodings) {
      if (!coding) continue;
      if (coding.system === 'http://snomed.info/sct' && coding.code === '87955000') {
        nodeData.properties['carrierStatus'] = 'carrier';
        foundCode = true;
        break;
      } else if (coding.system === 'http://snomed.info/sct' && coding.code === '24800002') {
        nodeData.properties['carrierStatus'] = 'presymptomatic';
        foundCode = true;
        break;
      }
    }
    // Check if Observation.code explicitly marks this as a gene (LOINC 48018-6) vs phenotype (LOINC 81259-4)
    let obsLoinc = (observationResource.code && Array.isArray(observationResource.code.coding) && observationResource.code.coding[0])
      ? observationResource.code.coding[0].code
      : '';
    if (!foundCode && obsLoinc === '48018-6') {
      let gene = fhirTerminologyHelper.getGeneFromCodeableConcept(observationResource.valueCodeableConcept, false);
      if (gene) {
        foundCode = true;
        nodeData.properties.candidateGenes = nodeData.properties.candidateGenes || [];
        nodeData.properties.candidateGenes.push(gene);
      }
    }
    if (!foundCode) {
      let phenotype = fhirTerminologyHelper.getPhenotypeFromCodeableConcept(observationResource.valueCodeableConcept, obsLoinc !== '81259-4');
      if (phenotype) {
        foundCode = true;
        let isNeg = Array.isArray(observationResource.interpretation) && observationResource.interpretation.some(function (interp) {
          return Array.isArray(interp.coding) && interp.coding.some(function (c) {
            return c && (c.code === 'NEG' || c.code === 'IND-NEG');
          });
        });
        let targetProp = isNeg ? 'hpoAbsent' : 'hpoTerms';
        if (targetProp in nodeData.properties) {
          nodeData.properties[targetProp].push(phenotype);
        } else {
          nodeData.properties[targetProp] = [phenotype];
        }
      }
    }
    if (!foundCode) {
      let gene = fhirTerminologyHelper.getGeneFromCodeableConcept(observationResource.valueCodeableConcept, true);
      if (gene) {
        foundCode = true;
        if ('candidateGenes' in nodeData.properties) {
          nodeData.properties.candidateGenes.push(gene);
        } else {
          nodeData.properties.candidateGenes = [gene];
        }
      }
    }
  }

  if (!foundCode && observationResource.code && Array.isArray(observationResource.code.coding)) {
    for (const coding of observationResource.code.coding) {
      if (!coding) continue;
      if (coding.system === 'http://snomed.info/sct' && coding.code === '8619003') {
        nodeData.properties['childlessStatus'] = 'infertile';
        foundCode = true;
        break;
      }
      if (coding.system === 'http://snomed.info/sct' && coding.code === '224118004'
        && observationResource.valueInteger === 0) {
        nodeData.properties['childlessStatus'] = 'childless';
        foundCode = true;
        break;
      }
      if (coding.system === 'http://loinc.org' && coding.code === '48767-8'
        && observationResource.valueString) {
        nodeData.properties['comments'] = observationResource.valueString;
        foundCode = true;
        break;
      }
      if (coding.system === 'http://snomed.info/sct' && coding.code === '441879005') {
        nodeData.properties['lostContact'] = true;
        foundCode = true;
        break;
      }
      if (coding.system === 'http://loinc.org' && coding.code === '96172-2') {
        if (observationResource.valueString) {
          nodeData.properties['evaluated'] = observationResource.valueString;
          foundCode = true;
          break;
        } else if (observationResource.valueBoolean) {
          nodeData.properties['evaluated'] = true;
          foundCode = true;
          break;
        }
      }
    }
  }

  if (!foundCode && observationResource.valueString) {
    const absentPhenotypePrefix = 'absent phenotype: ';
    const phenotypePrefix = 'phenotype: ';
    const genePrefix = 'gene: ';
    if (observationResource.valueString.startsWith(absentPhenotypePrefix)) {
      foundCode = true;
      let val = observationResource.valueString.substring(absentPhenotypePrefix.length);
      nodeData.properties.hpoAbsent = nodeData.properties.hpoAbsent || [];
      nodeData.properties.hpoAbsent.push(val);
    } else if (observationResource.valueString.startsWith(phenotypePrefix)) {
      foundCode = true;
      let val = observationResource.valueString.substring(phenotypePrefix.length);
      nodeData.properties.hpoTerms = nodeData.properties.hpoTerms || [];
      nodeData.properties.hpoTerms.push(val);
    } else if (observationResource.valueString.startsWith(genePrefix)) {
      foundCode = true;
      let val = observationResource.valueString.substring(genePrefix.length);
      nodeData.properties.candidateGenes = nodeData.properties.candidateGenes || [];
      nodeData.properties.candidateGenes.push(val);
    } else if (observationResource.id) {
      if (observationResource.id.includes('_clinical_')) {
        foundCode = true;
        nodeData.properties.hpoTerms = nodeData.properties.hpoTerms || [];
        nodeData.properties.hpoTerms.push(observationResource.valueString);
      } else if (observationResource.id.includes('_gene_')) {
        foundCode = true;
        nodeData.properties.candidateGenes = nodeData.properties.candidateGenes || [];
        nodeData.properties.candidateGenes.push(observationResource.valueString);
      }
    }
  }
};



GA4GHFHIRConverter.extractDataFromPatient = function (patientResource,
  containedResourcesLookup, twinTracker) {
  let properties = {};
  let result = {
    'properties': properties
  };

  properties.id = patientResource.id;
  if (Array.isArray(patientResource.identifier)) {
    for (const ident of patientResource.identifier) {
      if (ident && ident.value) {
        properties.externalID = String(ident.value);
        break;
      }
    }
  }
  properties.gender = 'U';
  if (patientResource.gender === 'male') {
    properties.gender = 'M';
  } else if (patientResource.gender === 'female') {
    properties.gender = 'F';
  }

  const dateTimeSplitter = /([0-9]([0-9]([0-9][1-9]|[1-9]0)|[1-9]00)|[1-9]000)(-(0[1-9]|1[0-2])(-(0[1-9]|[1-2][0-9]|3[0-1])(T([01][0-9]|2[0-3]):[0-5][0-9]:([0-5][0-9]|60)(\.[0-9]+)?(Z|(\+|-)((0[0-9]|1[0-3]):[0-5][0-9]|14:00)))?)?)?/;
  const nameUseOrder = ['anonymous', 'temp', 'expired_nickname', 'expired_', 'expired_usual', 'expired_official', 'maiden', 'old', 'nickname', '', 'usual', 'official'];
  let maxFNameUse = -2;
  let maxLNameUse = -2;
  let maxTextUse = -2;
  let nameText = '';
  if (patientResource.name) {
    for (const humanName of patientResource.name) {
      let use = humanName.use ? humanName.use : '';
      if (humanName.period && humanName.period.end) {
        const now = Date.now();
        const endDt = Date.parse(humanName.period.end);
        if (endDt < now) {
          use = 'expired_' + use;
        }
      }
      const nameUse = nameUseOrder.indexOf(use);
      if (humanName.family) {
        if (nameUse > maxLNameUse) {
          properties.lName = humanName.family;
          maxLNameUse = nameUse;
        }
      }
      if (Array.isArray(humanName.given) && humanName.given.length > 0) {
        if (nameUse > maxFNameUse) {
          properties.fName = humanName.given.join(' ');
          maxFNameUse = nameUse;
        }
      }
      if (humanName.text) {
        if (nameUse > maxTextUse) {
          nameText = humanName.text;
          maxTextUse = nameUse;
        }
      }
    }
    if ((maxFNameUse === -2 || maxLNameUse === -2) && maxTextUse > -2) {
      // we are missing part of the name, see if we can get it form the text
      // everything but the last word is the first name
      // a trailing '(name)' will be taken as last name at birth
      let nameSplitter = /^(.*?)( ([^ (]*)) ?(\(([^)]*)\))?$/;
      let nameSplit = nameSplitter.exec(nameText);
      if (nameSplit == null) {
        if (maxLNameUse === -2 && maxFNameUse === -2) {
          properties.fName = nameText;
        }
      } else {
        if (maxFNameUse === -2) {
          properties.fName = nameSplit[1];
        }
        if (maxLNameUse === -2) {
          properties.lName = nameSplit[3];
        }
      }
    }
    if (properties.fName || properties.lName) {
      properties.name = [properties.fName, properties.lName].filter(Boolean).join(' ').trim();
    }
  }

  let dateSplitter = /([0-9]([0-9]([0-9][1-9]|[1-9]0)|[1-9]00)|[1-9]000)(-(0[1-9]|1[0-2]|[1-9])(-(0[1-9]|[1-2][0-9]|3[0-1]|[1-9]))?)?/;
  if (patientResource.birthDate) {
    let bornDateSplit = dateSplitter.exec(patientResource.birthDate);
    if (bornDateSplit != null) {
      let year = bornDateSplit[1];
      let month = (bornDateSplit[5]) ? String(bornDateSplit[5]).padStart(2, '0') : '01';
      let day = (bornDateSplit[7]) ? String(bornDateSplit[7]).padStart(2, '0') : '01';
      properties.dob = month + '/' + day + '/' + year;
    }
  }

  if (patientResource.deceasedDateTime) {
    let deceasedDateSplit = dateTimeSplitter.exec(patientResource.deceasedDateTime) || dateSplitter.exec(patientResource.deceasedDateTime);
    if (deceasedDateSplit != null) {
      let year = deceasedDateSplit[1];
      let month = (deceasedDateSplit[5]) ? String(deceasedDateSplit[5]).padStart(2, '0') : '01';
      let day = (deceasedDateSplit[7]) ? String(deceasedDateSplit[7]).padStart(2, '0') : '01';
      properties.dod = month + '/' + day + '/' + year;
      properties.lifeStatus = 'deceased';
    }
  }
  if (patientResource.deceasedBoolean) {
    properties.lifeStatus = 'deceased';
  }

  let checkUnbornExtension = true;
  if (patientResource.deceasedString) {
    let deceasedSplitter = /(stillborn|miscarriage|aborted|unborn)( ([1-9][0-9]?) weeks)?/;
    let deceasedSplit = deceasedSplitter.exec(patientResource.deceasedString);
    if (deceasedSplit == null) {
      properties.lifeStatus = 'deceased';
    } else {
      checkUnbornExtension = false;
      properties.lifeStatus = deceasedSplit[1];
      if (deceasedSplit[3]) {
        properties.gestationAge = deceasedSplit[3];
      }
    }
  }

  if (checkUnbornExtension && Array.isArray(patientResource.extension)) {
    for (const ext of patientResource.extension) {
      if (ext && ext.url === 'http://purl.org/ga4gh/pedigree-fhir-ig/StructureDefinition/patient-unborn') {
        if (ext.valueBoolean) {
          properties.lifeStatus = 'unborn';
        }
        break;
      }
    }
  }

  return result;
};

// ===============================================================================================
/* ===============================================================================================
 *
 * Creates and returns a FHIR R4 Document Bundle (GA4GH Pedigree IG) representing the graph.
 *
 * ===============================================================================================
 */

function isRealExportPerson(GG, id) {
  if (!GG || typeof GG.isPerson !== 'function' || !GG.isPerson(id)) return false;
  var props = GG.properties && GG.properties[id];
  if (!props) return false;
  if (props.isVirtualParent || props.isVirtualDummyChild || props.isPlaceholder) return false;
  return true;
}

function getBiologicalSex(GG, id) {
  var props = (GG && GG.properties && GG.properties[id]) || {};
  if (props.sexAtBirth === 'AMAB') return 'M';
  if (props.sexAtBirth === 'AFAB') return 'F';
  if (props.sexAtBirth === 'UAAB') return 'U';
  return props.gender || (GG.getGender ? GG.getGender(id) : 'U') || 'U';
}

function formatFhirDateTime(dateObj) {
  var pad2 = function (n) { return String(Math.floor(Math.abs(n))).padStart(2, '0'); };
  var date = dateObj.getFullYear() + '-' + pad2(dateObj.getMonth() + 1) + '-' + pad2(dateObj.getDate());
  var time = pad2(dateObj.getHours()) + ':' + pad2(dateObj.getMinutes()) + ':' + pad2(dateObj.getSeconds());
  var tzOffsetMin = -dateObj.getTimezoneOffset(); // positive east of UTC, negative west of UTC (e.g. -180 -> -03:00)
  var tzSign = tzOffsetMin >= 0 ? '+' : '-';
  var absMin = Math.abs(tzOffsetMin);
  var tz = tzSign + pad2(Math.floor(absMin / 60)) + ':' + pad2(absMin % 60);
  return date + 'T' + time + tz;
}

function formatFhirDate(raw) {
  if (!raw) return null;
  var str = String(raw).trim();
  // MM/DD/YYYY (OPX internal date format)
  var mdy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(str);
  if (mdy) {
    var m = parseInt(mdy[1], 10);
    var d = parseInt(mdy[2], 10);
    var y = parseInt(mdy[3], 10);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 1) {
      return String(y).padStart(4, '0') + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
    }
  }
  // ISO YYYY-MM-DD, YYYY-MM, or YYYY
  var iso = /^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?/.exec(str);
  if (iso) {
    var iy = iso[1];
    if (!iso[2]) return iy;
    var im = parseInt(iso[2], 10);
    if (im < 1 || im > 12) return null;
    if (!iso[3]) return iy + '-' + String(im).padStart(2, '0');
    var iday = parseInt(iso[3], 10);
    if (iday < 1 || iday > 31) return null;
    return iy + '-' + String(im).padStart(2, '0') + '-' + String(iday).padStart(2, '0');
  }
  var parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    return parsed.getFullYear() + '-' + String(parsed.getMonth() + 1).padStart(2, '0') + '-' + String(parsed.getDate()).padStart(2, '0');
  }
  return null;
}

function encodeBase64Utf8(str) {
  if (typeof Buffer !== 'undefined' && typeof Buffer.from === 'function') {
    return Buffer.from(String(str), 'utf8').toString('base64');
  }
  if (typeof TextEncoder !== 'undefined' && typeof btoa === 'function') {
    var bytes = new TextEncoder().encode(String(str));
    var bin = '';
    for (var i = 0; i < bytes.length; i++) {
      bin += String.fromCharCode(bytes[i]);
    }
    return btoa(bin);
  }
  return btoa(unescape(encodeURIComponent(String(str))));
}

GA4GHFHIRConverter.exportAsFHIR = function (pedigree, privacySetting, knownFhirPatienReference, pedigreeImage) {
  privacySetting = privacySetting || 'all';
  let dateTime = formatFhirDateTime(new Date());

  let pedigreeIndividuals = {}; // vertex index -> Patient resource
  let pedigreeRelationship = []; // FamilyMemberHistory resources
  let conditions = {}; // ref -> Condition[]
  let observations = {}; // ref -> Observation[]
  let nodeIndexToRef = {}; // vertex index -> reference string
  let containedResources = [];

  let maxVertexId = pedigree.GG.getMaxRealVertexId();

  // Build map of ART donor/surrogate keys -> real vertex IDs
  let artNodeByKey = {};
  for (let v = 0; v <= maxVertexId; v++) {
    if (!isRealExportPerson(pedigree.GG, v)) continue;
    let p = pedigree.GG.properties[v];
    if (p && p.artRole && p.artKey !== undefined && p.artKey !== null) {
      artNodeByKey[p.artKey] = v;
    }
  }

  // Locate proband: explicit probandFlag / isProband first, else vertex 0 if real, else first real person
  let probandIndex = -1;
  let firstRealIndex = -1;
  let consultandIndices = [];
  for (let i = 0; i <= maxVertexId; i++) {
    if (!isRealExportPerson(pedigree.GG, i)) continue;
    if (firstRealIndex === -1) firstRealIndex = i;
    let p = pedigree.GG.properties[i];
    if (p && (p.probandFlag === true || p.isProband === true) && probandIndex === -1) {
      probandIndex = i;
    }
    if (p && p.consultand === true) {
      consultandIndices.push(i);
    }
  }
  if (probandIndex === -1) {
    probandIndex = isRealExportPerson(pedigree.GG, 0) ? 0 : firstRealIndex;
  }

  let probandRef = null;
  if (probandIndex >= 0) {
    probandRef = this.processTreeNode(probandIndex, pedigree, privacySetting, knownFhirPatienReference, pedigreeIndividuals,
      pedigreeRelationship, conditions, observations, nodeIndexToRef, artNodeByKey);
  }

  // Process all remaining real person vertices (starting at 0 so vertex 0 is never skipped when proband != 0)
  for (let i = 0; i <= maxVertexId; i++) {
    if (!isRealExportPerson(pedigree.GG, i)) {
      continue;
    }
    this.processTreeNode(i, pedigree, privacySetting, knownFhirPatienReference, pedigreeIndividuals,
      pedigreeRelationship, conditions, observations, nodeIndexToRef, artNodeByKey);
  }

  // Virtual parents have no Patient resource. Connect one representative per
  // twin group and each other sibling with a linear number of full-sibling links.
  // Do this after building Patient references so traversal order is irrelevant.
  const graph = pedigree.GG;
  for (let rel = 0; rel <= maxVertexId; rel++) {
    if (!graph.isRelationship(rel)) continue;
    const parents = graph.getParents(rel);
    if (parents.length !== 1 || !graph.properties[parents[0]].isVirtualParent) continue;
    const twinGroups = new Set();
    let firstRef = null;
    for (const child of graph.getOutEdges(graph.getRelationshipChildhub(rel))) {
      if (!nodeIndexToRef[child] || graph.isAdopted(child)) continue;
      const twinGroup = graph.getTwinGroupId(child);
      if (twinGroup != null) {
        if (twinGroups.has(twinGroup)) continue;
        twinGroups.add(twinGroup);
      }
      if (firstRef === null) firstRef = nodeIndexToRef[child];
      else pedigreeRelationship.push(this.buildPedigreeRelation(firstRef, nodeIndexToRef[child], 'FULLSIB'));
    }
  }

  let probandReference = probandRef ? {
    'type': 'Patient',
    'reference': this.patRefAsRef(probandRef)
  } : undefined;

  let probandSection = {
    'title': 'Proband',
    'code': {
      'coding': [
        {
          'system': 'http://purl.org/ga4gh/pedigree-fhir-ig/CodeSystem/SectionType',
          'code': 'proband'
        }
      ]
    },
    'entry': probandReference ? [probandReference] : []
  };

  let consultandSection = null;
  if (consultandIndices.length > 0) {
    let consultandEntries = consultandIndices
      .filter(function (ci) { return !!nodeIndexToRef[ci]; })
      .map(function (ci) {
        return {
          'type': 'Patient',
          'reference': GA4GHFHIRConverter.patRefAsRef(nodeIndexToRef[ci])
        };
      });
    if (consultandEntries.length > 0) {
      consultandSection = {
        'title': 'Consultand',
        'code': {
          'coding': [
            {
              'system': 'http://purl.org/ga4gh/pedigree-fhir-ig/CodeSystem/SectionType',
              'code': 'consultand'
            }
          ]
        },
        'entry': consultandEntries
      };
    }
  }

  let reasonSection = {
    'title': 'Reason',
    'code': {
      'coding': [
        {
          'system': 'http://purl.org/ga4gh/pedigree-fhir-ig/CodeSystem/SectionType',
          'code': 'reason'
        }
      ]
    },
    'entry': []
  };
  if (probandRef && conditions[probandRef]) {
    for (let probandCond of conditions[probandRef]) {
      reasonSection.entry.push({
        'type': 'Condition',
        'reference': this.getReference(probandCond.id)
      });
    }
  }

  let individualsSection = {
    'title': 'Individuals',
    'code': {
      'coding': [
        {
          'system': 'http://purl.org/ga4gh/pedigree-fhir-ig/CodeSystem/SectionType',
          'code': 'individuals'
        }
      ]
    },
    'entry': []
  };

  let author = {
    'resourceType': 'Organization',
    'id': generateResourceId(),
    'name': 'Open Pedigree X'
  };

  let authorRef = {
    'type': 'Organization',
    'reference': this.getReference(author.id)
  };
  containedResources.push(author);

  for (let pi in pedigreeIndividuals) {
    if (!pedigreeIndividuals.hasOwnProperty(pi)) continue;
    containedResources.push(pedigreeIndividuals[pi]);
    individualsSection.entry.push({
      'type': 'Patient',
      'reference': this.patRefAsRef(nodeIndexToRef[pi])
    });
  }

  let relationshipSection = {
    'title': 'Relationships',
    'code': {
      'coding': [
        {
          'system': 'http://purl.org/ga4gh/pedigree-fhir-ig/CodeSystem/SectionType',
          'code': 'relationships'
        }
      ]
    },
    'entry': []
  };
  for (let pr of pedigreeRelationship) {
    containedResources.push(pr);
    relationshipSection.entry.push({
      'type': 'FamilyMemberHistory',
      'reference': this.getReference(pr.id)
    });
  }

  let otherSection = {
    'title': 'Other',
    'code': {
      'coding': [
        {
          'system': 'http://purl.org/ga4gh/pedigree-fhir-ig/CodeSystem/SectionType',
          'code': 'other'
        }
      ]
    },
    'entry': []
  };

  for (let key in conditions) {
    if (!conditions.hasOwnProperty(key)) continue;
    for (let con of conditions[key]) {
      containedResources.push(con);
      otherSection.entry.push({
        'type': 'Condition',
        'reference': this.getReference(con.id)
      });
    }
  }
  for (let key in observations) {
    if (!observations.hasOwnProperty(key)) continue;
    for (let ob of observations[key]) {
      containedResources.push(ob);
      otherSection.entry.push({
        'type': 'Observation',
        'reference': this.getReference(ob.id)
      });
    }
  }

  let sections = [probandSection];
  if (consultandSection) {
    sections.push(consultandSection);
  }
  sections.push(reasonSection, individualsSection, relationshipSection, otherSection);

  let composition = {
    'resourceType': 'Composition',
    'id': generateResourceId(),
    'meta': {
      'profile': [
        'http://purl.org/ga4gh/pedigree-fhir-ig/StructureDefinition/Pedigree'
      ]
    },
    'status': 'final',
    'type': {
      'coding': [
        {
          'system': 'http://snomed.info/sct',
          'code': '422432008'
        }
      ]
    },
    'date': dateTime,
    'author': [authorRef],
    'title': 'Pedigree',
    'section': sections
  };
  if (probandReference) {
    composition.subject = probandReference;
  }

  if (pedigreeImage) {
    let pedigreeImageDocumentReference = {
      'id': generateResourceId(),
      'resourceType': 'DocumentReference',
      'status': 'current',
      'docStatus': 'preliminary',
      'description': 'Pedigree Diagram of Family in SVG format',
      'content': [{
        'attachment': {
          'contentType': 'image/svg+xml',
          'data': encodeBase64Utf8(pedigreeImage)
        }
      }]
    };
    if (probandReference) {
      pedigreeImageDocumentReference.subject = probandReference;
    }
    composition.section.push({
      'title': 'Pedigree Diagram',
      'code': {
        'coding': [
          {
            'system': 'http://purl.org/ga4gh/pedigree-fhir-ig/CodeSystem/SectionType',
            'code': 'pedigreeImage'
          }
        ]
      },
      'entry': [{
        'type': 'DocumentReference',
        'reference': this.getReference(pedigreeImageDocumentReference.id)
      }]
    });
    containedResources.push(pedigreeImageDocumentReference);
  }

  let resourceFullUrl = function (resource) {
    // Preserve external Patient/<id> or http(s):// references if supplied via knownFhirPatientReference
    if (resource.resourceType === 'Patient') {
      for (let k in nodeIndexToRef) {
        if (nodeIndexToRef.hasOwnProperty(k) && pedigreeIndividuals[k] === resource) {
          let r = String(nodeIndexToRef[k]);
          if (r.startsWith('http://') || r.startsWith('https://') || r.startsWith('urn:uuid:')) {
            return r;
          }
        }
      }
    }
    return toUrnUuid(resource.id);
  };

  let bundleEntries = containedResources.map(function (resource) {
    return { 'fullUrl': resourceFullUrl(resource), 'resource': resource };
  });
  let bundleLinks = bundleEntries.map(function (entry) {
    return { 'relation': 'item', 'url': entry.fullUrl };
  });

  let bundle = {
    'resourceType': 'Bundle',
    'id': generateResourceId(),
    'identifier': {
      'system': 'http://purl.org/ga4gh/pedigree-fhir-ig',
      'value': toUrnUuid(generateResourceId())
    },
    'type': 'document',
    'timestamp': dateTime,
    'entry': [{ 'link': bundleLinks, 'fullUrl': toUrnUuid(composition.id), 'resource': composition }, ...bundleEntries]
  };

  return JSON.stringify(bundle, null, 2);
};


GA4GHFHIRConverter.familyHistoryLookup = {
  'notFound': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:001', 'display': 'isRelative' },
  'KIN:001': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:001', 'display': 'isRelative' },
  'KIN:002': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:002', 'display': 'isBiologicalRelative' },
  'KIN:003': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:003', 'display': 'isBiologicalParent' },
  'KIN:004': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:004', 'display': 'isSpermDonor' },
  'KIN:005': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:005', 'display': 'isGestationalCarrier' },
  'KIN:006': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:006', 'display': 'isSurrogateOvumDonor' },
  'KIN:007': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:007', 'display': 'isBiologicalSibling' },
  'KIN:008': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:008', 'display': 'isFullsibling' },
  'KIN:009': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:009', 'display': 'isTwin' },
  'KIN:010': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:010', 'display': 'isMonozygoticTwin' },
  'KIN:011': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:011', 'display': 'isPolyzygoticTwin' },
  'KIN:012': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:012', 'display': 'isHalfSibling' },
  'KIN:013': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:013', 'display': 'isParentalSibling' },
  'KIN:014': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:014', 'display': 'isCousin' },
  'KIN:015': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:015', 'display': 'isMaternalCousin' },
  'KIN:016': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:016', 'display': 'isPaternalCousin' },
  'KIN:017': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:017', 'display': 'isGrandparent' },
  'KIN:018': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:018', 'display': 'isGreatGrandparent' },
  'KIN:019': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:019', 'display': 'isSocialLegalRelative' },
  'KIN:020': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:020', 'display': 'isParentFigure' },
  'KIN:021': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:021', 'display': 'isFosterParent' },
  'KIN:022': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:022', 'display': 'isAdoptiveParent' },
  'KIN:023': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:023', 'display': 'isStepParent' },
  'KIN:024': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:024', 'display': 'isSiblingFigure' },
  'KIN:025': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:025', 'display': 'isStepSibling' },
  'KIN:026': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:026', 'display': 'isPartner' },
  'KIN:027': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:027', 'display': 'isBiologicalMother' },
  'KIN:028': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:028', 'display': 'isBiologicalFather' },
  'KIN:029': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:029', 'display': 'isMitochondrialDonor' },
  'KIN:030': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:030', 'display': 'isConsanguineousPartner' },
  'KIN:031': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:031', 'display': 'hasSex' },
  'KIN:032': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:032', 'display': 'isBiologicalChild' },
  'KIN:033': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:033', 'display': 'hasBiologicalChild' },
  'KIN:034': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:034', 'display': 'hasBiologicalParent' },
  'KIN:035': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:035', 'display': 'hasGrandparent' },
  'KIN:036': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:036', 'display': 'isGrandchild' },
  'KIN:037': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:037', 'display': 'hasGrandchild' },
  'KIN:038': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:038', 'display': 'isOvumDonor' },
  'KIN:039': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:039', 'display': 'hasGestationalCarrier' },
  'KIN:040': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:040', 'display': 'hasBiologicalFather' },
  'KIN:041': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:041', 'display': 'hasBiologicalMother' },
  'KIN:042': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:042', 'display': 'hasOvumDonor' },
  'KIN:043': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:043', 'display': 'hasSurrogateOvumDonor' },
  'KIN:044': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:044', 'display': 'hasSpermDonor' },
  'KIN:045': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:045', 'display': 'hasGreatGrandParent' },
  'KIN:046': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:046', 'display': 'hasParentalSibling' },
  'KIN:047': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:047', 'display': 'isGreatGrandchild' },
  'KIN:048': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:048', 'display': 'isBrokenPartner' },
  'KIN:049': { 'system': 'http://purl.org/ga4gh/kin.fhir', 'code': 'KIN:049', 'display': 'isBrokenConsanguineousPartner' }
};


GA4GHFHIRConverter.relationshipMap = {
  'NMTH': 'KIN:027',
  'NFTH': 'KIN:028',
  'NPRN': 'KIN:003',
  'PARENTFIG': 'KIN:020',
  'ADOPTMTH': 'KIN:022',
  'ADOPTFTH': 'KIN:022',
  'ADOPTPRN': 'KIN:022',
  'SPERMDONOR': 'KIN:004',
  'OVUMDONOR': 'KIN:038',
  'SURROGATE': 'KIN:005',
  'SIGOTHR': 'KIN:026',
  'BROKEN_SIGOTHR': 'KIN:048',
  'CONSANG': 'KIN:030',
  'BROKEN_CONSANG': 'KIN:049',
  'FULLSIB': 'KIN:008',
  'TWIN': 'KIN:009',
  'MONOZYGOTIC_TWIN': 'KIN:010',
  'POLYZYGOTIC_TWIN': 'KIN:011',
  'TWINSIS': 'KIN:010',
  'TWINBRO': 'KIN:010',
  'FTWINSIS': 'KIN:011',
  'FTWINBRO': 'KIN:011'
};

GA4GHFHIRConverter.processTreeNode = function (index, pedigree, privacySetting, knownFhirPatienReference,
  pedigreeIndividuals, pedigreeRelationship, conditions, observations, nodeIndexToRef, artNodeByKey) {

  index = Number(index);
  if (!isFinite(index) || !isRealExportPerson(pedigree.GG, index)) {
    return null;
  }

  if (pedigreeIndividuals[index]) {
    return nodeIndexToRef[index];
  }

  const nodeProperties = pedigree.GG.properties[index];
  if (!nodeProperties) {
    return null;
  }
  const externalId = (privacySetting === 'all') ? nodeProperties['externalID'] : undefined;
  let ref = (knownFhirPatienReference && externalId && knownFhirPatienReference[externalId])
    ? knownFhirPatienReference[externalId]
    : generateResourceId();
  nodeIndexToRef[index] = ref;
  pedigreeIndividuals[index] = this.buildPedigreeIndividual(ref, nodeProperties, privacySetting);

  this.addConditions(nodeProperties, ref, conditions, privacySetting);
  this.addObservations(nodeProperties, ref, observations, privacySetting);

  let relationshipsToBuild = {};

  // Assisted reproduction links (gamete donors & gestational surrogates linked to this child)
  let donorMaleSlotFilled = false;
  let donorFemaleSlotFilled = false;
  if (artNodeByKey && Array.isArray(nodeProperties.artLinks)) {
    for (let k = 0; k < nodeProperties.artLinks.length; k++) {
      let artKey = nodeProperties.artLinks[k];
      if (!artNodeByKey.hasOwnProperty(artKey)) continue;
      let artId = artNodeByKey[artKey];
      if (artId === index || !isRealExportPerson(pedigree.GG, artId)) continue;
      let artProps = pedigree.GG.properties[artId] || {};
      if (artProps.artRole === 'surrogate') {
        relationshipsToBuild[artId] = 'SURROGATE';
      } else if (artProps.artRole === 'donor') {
        let dSex = getBiologicalSex(pedigree.GG, artId);
        if (dSex === 'M') {
          relationshipsToBuild[artId] = 'SPERMDONOR';
          donorMaleSlotFilled = true;
        } else if (dSex === 'F') {
          relationshipsToBuild[artId] = 'OVUMDONOR';
          donorFemaleSlotFilled = true;
        } else {
          relationshipsToBuild[artId] = 'NPRN';
        }
      }
    }
  }

  let isAdopted = pedigree.GG.isAdopted(index);
  let rawParents = pedigree.GG.getParents(index) || [];
  let parents = rawParents.filter(function (p) { return isRealExportPerson(pedigree.GG, p); });

  let usedBioMother = donorFemaleSlotFilled;
  let usedBioFather = donorMaleSlotFilled;

  for (let i = 0; i < parents.length; i++) {
    let pId = parents[i];
    if (relationshipsToBuild.hasOwnProperty(pId)) continue;
    if (isAdopted) {
      relationshipsToBuild[pId] = 'ADOPTPRN';
      continue;
    }
    let pSex = getBiologicalSex(pedigree.GG, pId);
    if (pSex === 'F') {
      if (!usedBioMother) {
        usedBioMother = true;
        relationshipsToBuild[pId] = 'NMTH';
      } else {
        relationshipsToBuild[pId] = 'PARENTFIG';
      }
    } else if (pSex === 'M') {
      if (!usedBioFather) {
        usedBioFather = true;
        relationshipsToBuild[pId] = 'NFTH';
      } else {
        relationshipsToBuild[pId] = 'PARENTFIG';
      }
    } else {
      relationshipsToBuild[pId] = 'NPRN';
    }
  }

  // Partners (skip virtual parents and hidden artLink alignment edges)
  let partners = (pedigree.GG.getAllPartners(index) || []).filter(function (p) {
    return isRealExportPerson(pedigree.GG, p);
  });
  for (let i = 0; i < partners.length; i++) {
    let partnerId = partners[i];
    if (!pedigreeIndividuals[partnerId] && !relationshipsToBuild.hasOwnProperty(partnerId)) {
      let relNode = pedigree.GG.getRelationshipNode(index, partnerId);
      let relProperties = (relNode != null && pedigree.GG.properties[relNode]) ? pedigree.GG.properties[relNode] : null;
      if (relProperties && relProperties.artLink) {
        continue;
      }

      let relType = 'SIGOTHR';
      if (relProperties) {
        let consangr = relProperties['consangr'] ? relProperties['consangr'] : 'A';
        if (consangr === 'Y') {
          relType = 'CONSANG';
        } else if (consangr === 'A') {
          if (pedigree.consangr && pedigree.consangr.hasOwnProperty(relNode)) {
            relType = 'CONSANG';
          } else {
            let myGreatGrandParents = pedigree.GG.getParentGenerations(index, 3);
            let partnerGreatGrandParents = pedigree.GG.getParentGenerations(partnerId, 3);
            for (let elem of myGreatGrandParents) {
              if (isRealExportPerson(pedigree.GG, elem) && partnerGreatGrandParents.has(elem)) {
                relType = 'CONSANG';
                break;
              }
            }
          }
        }
        if (relProperties['broken']) {
          relType = 'BROKEN_' + relType;
        }
      }
      relationshipsToBuild[partnerId] = relType;
    }
  }

  // Twins
  let twinGroupId = pedigree.GG.getTwinGroupId(index);
  if (twinGroupId != null) {
    let siblingsToAdd = pedigree.GG.getAllTwinsOf(index) || [];
    for (let i = 0; i < siblingsToAdd.length; i++) {
      let siblingId = Number(siblingsToAdd[i]);
      if (siblingId !== index && isRealExportPerson(pedigree.GG, siblingId)) {
        if (!pedigreeIndividuals[siblingId]) {
          let sibProps = pedigree.GG.properties[siblingId] || {};
          let zygUnknown = !!(nodeProperties.zygosityUnknown || sibProps.zygosityUnknown);
          let monozygotic = !zygUnknown && (sibProps.monozygotic === true || nodeProperties.monozygotic === true);
          let rel;
          if (zygUnknown) {
            rel = 'TWIN';
          } else {
            let gender = pedigree.GG.getGender(siblingId);
            if (gender === 'F') {
              rel = monozygotic ? 'TWINSIS' : 'FTWINSIS';
            } else if (gender === 'M') {
              rel = monozygotic ? 'TWINBRO' : 'FTWINBRO';
            } else {
              rel = monozygotic ? 'MONOZYGOTIC_TWIN' : 'POLYZYGOTIC_TWIN';
            }
          }
          relationshipsToBuild[siblingId] = rel;
        }
      }
    }
  }

  for (let relIndex in relationshipsToBuild) {
    if (!relationshipsToBuild.hasOwnProperty(relIndex)) continue;
    let targetIdx = Number(relIndex);
    let relRef = this.processTreeNode(targetIdx, pedigree, privacySetting, knownFhirPatienReference, pedigreeIndividuals,
      pedigreeRelationship, conditions, observations, nodeIndexToRef, artNodeByKey);
    if (relRef) {
      pedigreeRelationship.push(this.buildPedigreeRelation(ref, relRef, relationshipsToBuild[relIndex]));
    }
  }
  return ref;
};

GA4GHFHIRConverter.getReference = function (id) {
  let str = String(id || '');
  if (str.startsWith('urn:uuid:') || str.startsWith('#') || str.startsWith('http://') || str.startsWith('https://')) {
    return str;
  }
  return 'urn:uuid:' + str;
};

GA4GHFHIRConverter.patRefAsId = function (ref) {
  let str = String(ref || '');
  if (str.startsWith('Patient/')) {
    return str.substring(8);
  }
  if (str.startsWith('urn:uuid:')) {
    return str.substring(9);
  }
  if (str.startsWith('#')) {
    return str.substring(1);
  }
  return str;
};

GA4GHFHIRConverter.patRefAsRef = function (ref) {
  let str = String(ref || '');
  if (str.startsWith('Patient/') || str.startsWith('http://') || str.startsWith('https://') || str.startsWith('urn:uuid:') || str.startsWith('#')) {
    return str;
  }
  return this.getReference(str);
};


GA4GHFHIRConverter.buildPedigreeIndividual = function (containedId, nodeProperties, privacySetting) {
  let patientResource = {
    'id': this.patRefAsId(containedId),
    'resourceType': 'Patient',
    'meta': {
      'profile': [
        'http://purl.org/ga4gh/pedigree-fhir-ig/StructureDefinition/PedigreeIndividual'
      ]
    },
    'extension': []
  };

  if (privacySetting === 'all' && nodeProperties['externalID']) {
    patientResource.identifier = [{ 'value': String(nodeProperties['externalID']) }];
  }

  // Administrative gender / sex
  if (nodeProperties.gender) {
    if (nodeProperties.gender === 'M') {
      patientResource.gender = 'male';
    } else if (nodeProperties.gender === 'F') {
      patientResource.gender = 'female';
    } else {
      patientResource.gender = 'unknown';
    }
  }

  let unbornFlag = false;
  if (privacySetting === 'all') {
    if (nodeProperties['dob']) {
      let formattedDob = formatFhirDate(nodeProperties['dob']);
      if (formattedDob) {
        patientResource['birthDate'] = formattedDob;
      }
    }
    if (nodeProperties['dod']) {
      let formattedDod = formatFhirDate(nodeProperties['dod']);
      if (formattedDod) {
        patientResource['deceasedDateTime'] = formattedDod;
      } else {
        patientResource['deceasedBoolean'] = true;
      }
    } else if (nodeProperties['lifeStatus']) {
      let lifeStatus = nodeProperties['lifeStatus'];
      if (lifeStatus === 'stillborn' || lifeStatus === 'miscarriage' || lifeStatus === 'aborted' || lifeStatus === 'unborn') {
        unbornFlag = true;
        if (nodeProperties.hasOwnProperty('gestationAge') && nodeProperties['gestationAge'] !== '' && nodeProperties['gestationAge'] != null) {
          patientResource['deceasedString'] = lifeStatus + ' ' + nodeProperties['gestationAge'] + ' weeks';
        } else {
          patientResource['deceasedString'] = lifeStatus;
        }
      } else if (lifeStatus === 'deceased') {
        patientResource['deceasedBoolean'] = true;
      }
    }
  } else {
    if (nodeProperties['dod']) {
      patientResource['deceasedBoolean'] = true;
    } else if (nodeProperties['lifeStatus']) {
      let lifeStatus = nodeProperties['lifeStatus'];
      if (lifeStatus === 'stillborn' || lifeStatus === 'miscarriage' || lifeStatus === 'aborted' || lifeStatus === 'unborn') {
        unbornFlag = true;
        if (nodeProperties.hasOwnProperty('gestationAge') && nodeProperties['gestationAge'] !== '' && nodeProperties['gestationAge'] != null) {
          patientResource['deceasedString'] = lifeStatus + ' ' + nodeProperties['gestationAge'] + ' weeks';
        } else {
          patientResource['deceasedString'] = lifeStatus;
        }
      } else if (lifeStatus === 'deceased') {
        patientResource['deceasedBoolean'] = true;
      }
    }
  }

  patientResource.extension.push({
    'url': 'http://purl.org/ga4gh/pedigree-fhir-ig/StructureDefinition/patient-unborn',
    'valueBoolean': unbornFlag
  });

  if (nodeProperties.twinGroup != null) {
    patientResource.multipleBirthBoolean = true;
  }

  // Name
  if (privacySetting === 'all') {
    let givenName = nodeProperties.fName;
    let familyName = nodeProperties.lName;
    if (!givenName && !familyName && nodeProperties.name) {
      givenName = nodeProperties.name;
    }
    if (familyName || givenName || nodeProperties.lNameAtB) {
      patientResource.name = [];
      if (familyName || givenName) {
        let name = {};
        if (familyName) {
          name.family = familyName;
        }
        if (givenName) {
          name.given = [givenName];
        }
        patientResource.name.push(name);
      }
      if (nodeProperties.lNameAtB && nodeProperties.lNameAtB !== familyName) {
        patientResource.name.push({
          'use': 'old',
          'family': nodeProperties.lNameAtB
        });
      }
    }
  }
  return patientResource;
};

GA4GHFHIRConverter.buildPedigreeRelation = function (ref, relRef, relationship) {
  let kinCode = GA4GHFHIRConverter.relationshipMap[relationship];
  let codingEntry = (kinCode && GA4GHFHIRConverter.familyHistoryLookup[kinCode])
    ? GA4GHFHIRConverter.familyHistoryLookup[kinCode]
    : GA4GHFHIRConverter.familyHistoryLookup['notFound'];
  return {
    'resourceType': 'FamilyMemberHistory',
    'id': generateResourceId(),
    'meta': {
      'profile': [
        'http://purl.org/ga4gh/pedigree-fhir-ig/StructureDefinition/PedigreeRelationship'
      ]
    },
    'extension': [
      {
        'url': 'http://hl7.org/fhir/StructureDefinition/familymemberhistory-patient-record',
        'valueReference': {
          'reference': this.patRefAsRef(relRef)
        }
      }
    ],
    'status': 'completed',
    'patient': {
      'reference': this.patRefAsRef(ref)
    },
    'relationship': {
      'coding': [codingEntry]
    }
  };
};

GA4GHFHIRConverter.addConditions = function (nodeProperties, ref, conditions, privacySetting) {
  let conditionsForRef = [];
  let fhirTerminologyHelper = getTerminologyHelper();
  if (Array.isArray(nodeProperties['disorders'])) {
    let disorders = nodeProperties['disorders'];
    let hasSpecificDisorder = disorders.some(function (d) { return d && d !== 'affected'; });
    let detailsMap = nodeProperties['disorderDetails'] || {};

    for (let i = 0; i < disorders.length; i++) {
      let disorderId = disorders[i];
      if (!disorderId) continue;
      if (disorderId === 'affected' && hasSpecificDisorder) continue;

      let desanitized = Disorder.desanitizeID(String(disorderId));
      let detail = detailsMap[desanitized] || detailsMap[disorderId] || null;
      let fhirCondition = {
        'resourceType': 'Condition',
        'id': generateResourceId(),
        'subject': {
          'reference': this.patRefAsRef(ref)
        },
        'code': fhirTerminologyHelper.getCodeableConceptFromDisorder(disorderId, detail)
      };

      if (detail) {
        let ageRaw = (detail.atdiag !== undefined && detail.atdiag !== '') ? detail.atdiag : detail.onset;
        if (ageRaw !== undefined && ageRaw !== null && String(ageRaw).trim() !== '') {
          let ageStr = String(ageRaw).trim();
          let numericAge = /^(\d+(?:\.\d+)?)\s*(?:y|yr|yrs|years?)?$/i.exec(ageStr);
          if (numericAge) {
            fhirCondition.onsetAge = {
              'value': Number(numericAge[1]),
              'unit': 'yr',
              'system': 'http://unitsofmeasure.org',
              'code': 'a'
            };
          } else {
            fhirCondition.onsetString = ageStr;
          }
        }
        if (detail.note && privacySetting !== 'minimal') {
          fhirCondition.note = [{ 'text': String(detail.note) }];
        }
      }

      conditionsForRef.push(fhirCondition);
    }
  }
  conditions[ref] = conditionsForRef;
};

GA4GHFHIRConverter.addObservations = function (nodeProperties, ref, observations, privacySetting) {
  let observationsForRef = [];
  let fhirTerminologyHelper = getTerminologyHelper();
  const phenotypePrefix = 'phenotype: ';
  const absentPhenotypePrefix = 'absent phenotype: ';
  const genePrefix = 'gene: ';
  const phenotypeObsCode = {
    'coding': [{
      'system': 'http://loinc.org',
      'code': '81259-4',
      'display': 'Phenotype'
    }]
  };
  const geneObsCode = {
    'coding': [{
      'system': 'http://loinc.org',
      'code': '48018-6',
      'display': 'Gene studied [ID]'
    }]
  };

  if (Array.isArray(nodeProperties['hpoTerms'])) {
    let hpoTerms = nodeProperties['hpoTerms'];
    for (let j = 0; j < hpoTerms.length; j++) {
      let cleanTerm = HPOTerm.desanitizeID(String(hpoTerms[j]));
      let fhirObservation = {
        'resourceType': 'Observation',
        'id': generateResourceId(),
        'status': 'preliminary',
        'code': phenotypeObsCode,
        'subject': { 'reference': this.patRefAsRef(ref) }
      };
      let cc = fhirTerminologyHelper.getCodeableConceptFromPhenotype(hpoTerms[j], nodeProperties.hpoLabels?.[hpoId(hpoTerms[j])]);
      if (cc && cc.coding) {
        fhirObservation['valueCodeableConcept'] = cc;
      } else {
        fhirObservation['valueString'] = phenotypePrefix + ((cc && cc.text) || cleanTerm);
      }
      observationsForRef.push(fhirObservation);
    }
  }

  if (Array.isArray(nodeProperties['hpoAbsent'])) {
    let hpoAbsent = nodeProperties['hpoAbsent'];
    for (let j = 0; j < hpoAbsent.length; j++) {
      let cleanTerm = HPOTerm.desanitizeID(String(hpoAbsent[j]));
      let fhirObservation = {
        'resourceType': 'Observation',
        'id': generateResourceId(),
        'status': 'preliminary',
        'code': phenotypeObsCode,
        'subject': { 'reference': this.patRefAsRef(ref) },
        'interpretation': [{
          'coding': [{
            'system': 'http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation',
            'code': 'NEG',
            'display': 'Negative'
          }]
        }]
      };
      let cc = fhirTerminologyHelper.getCodeableConceptFromPhenotype(hpoAbsent[j], nodeProperties.hpoLabels?.[hpoId(hpoAbsent[j])]);
      if (cc && cc.coding) {
        fhirObservation['valueCodeableConcept'] = cc;
      } else {
        fhirObservation['valueString'] = absentPhenotypePrefix + ((cc && cc.text) || cleanTerm);
      }
      observationsForRef.push(fhirObservation);
    }
  }

  // Structured OPX geneticTests (HL7 Genomics Reporting LOINC 69548-6)
  if (Array.isArray(nodeProperties['geneticTests'])) {
    for (const test of nodeProperties['geneticTests']) {
      if (!test || (!test.gene && !test.variant)) continue;
      let components = [];
      if (test.gene) {
        components.push({
          'code': { 'coding': [{ 'system': 'http://loinc.org', 'code': '48018-6', 'display': 'Gene studied [ID]' }] },
          'valueCodeableConcept': fhirTerminologyHelper.getCodeableConceptFromGene(test.gene)
        });
      }
      if (test.transcript) {
        components.push({
          'code': { 'coding': [{ 'system': 'http://loinc.org', 'code': '51958-7', 'display': 'Transcript reference sequence [ID]' }] },
          'valueCodeableConcept': { 'text': String(test.transcript) }
        });
      }
      if (test.variant) {
        components.push({
          'code': { 'coding': [{ 'system': 'http://loinc.org', 'code': '48004-6', 'display': 'DNA change (c.HGVS)' }] },
          'valueCodeableConcept': { 'text': String(test.variant) }
        });
      }
      if (test.protein) {
        components.push({
          'code': { 'coding': [{ 'system': 'http://loinc.org', 'code': '48005-3', 'display': 'Amino acid change (p.HGVS)' }] },
          'valueCodeableConcept': { 'text': String(test.protein) }
        });
      }
      if (test.zygosity) {
        components.push({
          'code': { 'coding': [{ 'system': 'http://loinc.org', 'code': '53034-5', 'display': 'Allelic state' }] },
          'valueCodeableConcept': { 'text': String(test.zygosity) }
        });
      }
      if (test.classification) {
        components.push({
          'code': { 'coding': [{ 'system': 'http://loinc.org', 'code': '53037-8', 'display': 'Genetic disease sequence variation interpretation' }] },
          'valueCodeableConcept': { 'text': String(test.classification) }
        });
      }
      if (test.testType) {
        components.push({
          'code': { 'coding': [{ 'system': 'http://purl.org/ga4gh/pedigree-fhir-ig/CodeSystem/ObservationType', 'code': 'test-type' }] },
          'valueString': String(test.testType)
        });
      }
      if (test.lab && privacySetting === 'all') {
        components.push({
          'code': { 'coding': [{ 'system': 'http://purl.org/ga4gh/pedigree-fhir-ig/CodeSystem/ObservationType', 'code': 'test-lab' }] },
          'valueString': String(test.lab)
        });
      }
      if (test.date && privacySetting === 'all') {
        components.push({
          'code': { 'coding': [{ 'system': 'http://purl.org/ga4gh/pedigree-fhir-ig/CodeSystem/ObservationType', 'code': 'test-date' }] },
          'valueString': String(test.date)
        });
      }

      let isNegative = (test.classification === 'NEG' || test.classification === 'B' || test.classification === 'LB');
      let fhirObservation = {
        'resourceType': 'Observation',
        'id': generateResourceId(),
        'status': 'final',
        'code': {
          'coding': [{
            'system': 'http://loinc.org',
            'code': '69548-6',
            'display': 'Genetic variant assessment'
          }]
        },
        'subject': { 'reference': this.patRefAsRef(ref) },
        'valueCodeableConcept': {
          'coding': [{
            'system': 'http://loinc.org',
            'code': isNegative ? 'LA9634-2' : 'LA9633-4',
            'display': isNegative ? 'Absent' : 'Present'
          }]
        },
        'component': components
      };
      if (test.method) fhirObservation.method = { 'text': String(test.method) };
      if (test.comment && privacySetting !== 'minimal') {
        fhirObservation.note = [{ 'text': String(test.comment) }];
      }
      observationsForRef.push(fhirObservation);
    }
  }

  if (Array.isArray(nodeProperties['candidateGenes'])) {
    let candidateGenes = nodeProperties['candidateGenes'];
    for (let j = 0; j < candidateGenes.length; j++) {
      let fhirObservation = {
        'resourceType': 'Observation',
        'id': generateResourceId(),
        'status': 'preliminary',
        'code': geneObsCode,
        'subject': { 'reference': this.patRefAsRef(ref) }
      };
      let cc = fhirTerminologyHelper.getCodeableConceptFromGene(candidateGenes[j]);
      if (cc && cc.coding) {
        fhirObservation['valueCodeableConcept'] = cc;
      } else {
        fhirObservation['valueString'] = genePrefix + candidateGenes[j];
      }
      observationsForRef.push(fhirObservation);
    }
  }

  // Sex assigned at birth (AMAB / AFAB / UAAB -> LOINC 76689-9)
  if (nodeProperties['sexAtBirth']) {
    let sab = String(nodeProperties['sexAtBirth']).toUpperCase();
    let sabCoding = null;
    if (sab === 'AMAB') {
      sabCoding = { 'system': 'http://loinc.org', 'code': 'LA2-8', 'display': 'Male' };
    } else if (sab === 'AFAB') {
      sabCoding = { 'system': 'http://loinc.org', 'code': 'LA3-6', 'display': 'Female' };
    } else if (sab === 'UAAB') {
      sabCoding = { 'system': 'http://loinc.org', 'code': 'LA46-8', 'display': 'Unknown' };
    }
    if (sabCoding) {
      observationsForRef.push({
        'resourceType': 'Observation',
        'id': generateResourceId(),
        'status': 'final',
        'code': {
          'coding': [{
            'system': 'http://loinc.org',
            'code': '76689-9',
            'display': 'Sex assigned at birth'
          }]
        },
        'subject': { 'reference': this.patRefAsRef(ref) },
        'valueCodeableConcept': {
          'coding': [sabCoding],
          'text': sab
        }
      });
    }
  }

  // Ancestry / ethnicities (LOINC 46463-6)
  if (Array.isArray(nodeProperties['ethnicities']) && nodeProperties['ethnicities'].length > 0) {
    observationsForRef.push({
      'resourceType': 'Observation',
      'id': generateResourceId(),
      'status': 'final',
      'code': {
        'coding': [{
          'system': 'http://loinc.org',
          'code': '46463-6',
          'display': 'Race or ethnicity'
        }]
      },
      'subject': { 'reference': this.patRefAsRef(ref) },
      'valueString': nodeProperties['ethnicities'].join('; ')
    });
  }

  // Grouped symbol count (PersonGroup: numPersons)
  if (nodeProperties.hasOwnProperty('numPersons') && typeof nodeProperties['numPersons'] === 'number') {
    observationsForRef.push({
      'resourceType': 'Observation',
      'id': generateResourceId(),
      'status': 'final',
      'code': {
        'coding': [{
          'system': 'http://purl.org/ga4gh/pedigree-fhir-ig/CodeSystem/ObservationType',
          'code': 'group-size',
          'display': 'Number of grouped individuals'
        }]
      },
      'subject': { 'reference': this.patRefAsRef(ref) },
      'valueInteger': nodeProperties['numPersons']
    });
  }

  // Carrier / Pre-symptomatic status
  if (nodeProperties['carrierStatus']) {
    let carrierCode = undefined;
    if (nodeProperties['carrierStatus'] === 'carrier') {
      carrierCode = {
        'coding': [{
          'system': 'http://snomed.info/sct',
          'code': '87955000',
          'display': 'Carrier state, disease expressed'
        }]
      };
    } else if (nodeProperties['carrierStatus'] === 'presymptomatic') {
      carrierCode = {
        'coding': [{
          'system': 'http://snomed.info/sct',
          'code': '24800002',
          'display': 'Carrier state, disease not expressed'
        }]
      };
    }
    if (carrierCode) {
      observationsForRef.push({
        'resourceType': 'Observation',
        'id': generateResourceId(),
        'status': 'preliminary',
        'code': {
          'coding': [{
            'system': 'http://loinc.org',
            'code': '53037-8',
            'display': 'Genetic disease sequence variation interpretation'
          }]
        },
        'valueCodeableConcept': carrierCode,
        'subject': { 'reference': this.patRefAsRef(ref) }
      });
    }
  }

  // Childless / Infertile status
  if (nodeProperties['childlessStatus']) {
    let childlessCode = undefined;
    let addZeroValue = false;
    if (nodeProperties['childlessStatus'] === 'childless') {
      childlessCode = {
        'coding': [{
          'system': 'http://snomed.info/sct',
          'code': '224118004',
          'display': 'Number of offspring'
        }]
      };
      addZeroValue = true;
    } else if (nodeProperties['childlessStatus'] === 'infertile') {
      childlessCode = {
        'coding': [{
          'system': 'http://snomed.info/sct',
          'code': '8619003',
          'display': 'Infertile'
        }]
      };
    }
    if (childlessCode) {
      let fhirObservation = {
        'resourceType': 'Observation',
        'id': generateResourceId(),
        'status': 'preliminary',
        'code': childlessCode,
        'subject': { 'reference': this.patRefAsRef(ref) }
      };
      if (addZeroValue) {
        fhirObservation.valueInteger = 0;
      }
      observationsForRef.push(fhirObservation);
    }
  }

  // Free-text comments (omitted in 'minimal' privacy mode)
  if (nodeProperties['comments'] && privacySetting !== 'minimal') {
    observationsForRef.push({
      'resourceType': 'Observation',
      'id': generateResourceId(),
      'status': 'preliminary',
      'code': {
        'coding': [{
          'system': 'http://loinc.org',
          'code': '48767-8',
          'display': 'Annotation comment [Interpretation] Narrative'
        }]
      },
      'subject': { 'reference': this.patRefAsRef(ref) },
      'valueString': nodeProperties['comments']
    });
  }

  // Lost contact
  if (nodeProperties['lostContact']) {
    observationsForRef.push({
      'resourceType': 'Observation',
      'id': generateResourceId(),
      'status': 'preliminary',
      'code': {
        'coding': [{
          'system': 'http://snomed.info/sct',
          'code': '441879005',
          'display': 'No contact with family'
        }]
      },
      'subject': { 'reference': this.patRefAsRef(ref) },
      'valueString': 'Lost contact with proband'
    });
  }

  // Unknown family history ('?')
  if (nodeProperties['historyUnknown']) {
    observationsForRef.push({
      'resourceType': 'Observation',
      'id': generateResourceId(),
      'status': 'final',
      'code': {
        'coding': [{
          'system': 'http://snomed.info/sct',
          'code': '407559004',
          'display': 'Family history unknown'
        }]
      },
      'subject': { 'reference': this.patRefAsRef(ref) },
      'valueBoolean': true
    });
  }

  // Clinical genetics evaluation status ('+', '-', '*', or boolean true)
  if (nodeProperties['evaluated']) {
    let evalObs = {
      'resourceType': 'Observation',
      'id': generateResourceId(),
      'status': 'preliminary',
      'code': {
        'coding': [{
          'system': 'http://loinc.org',
          'code': '96172-2',
          'display': 'Clinical genetics Evaluation note'
        }]
      },
      'subject': { 'reference': this.patRefAsRef(ref) }
    };
    if (typeof nodeProperties['evaluated'] === 'string') {
      evalObs.valueString = nodeProperties['evaluated'];
    } else {
      evalObs.valueBoolean = true;
    }
    observationsForRef.push(evalObs);
  }

  observations[ref] = observationsForRef;
};
//===============================================================================================

export default GA4GHFHIRConverter;
