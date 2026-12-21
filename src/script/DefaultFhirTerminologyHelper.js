import { isInt } from 'pedigree/model/helpers';
import { mondoId, omimId } from 'pedigree/model/conditionIds';
import OntologyLookup from 'pedigree/ontologyLookup';
import Disorder from 'pedigree/disorder';
import HPOTerm from 'pedigree/hpoTerm';
import FhirTerminologyHelper from 'pedigree/FhirTerminologyHelper';

/**
 * Default implementation of FhirTerminologyHelper. Supports OMIM, MONDO, Orphanet,
 * HPO, HGNC, and free-text clinical terms.
 *
 * @type {klass}
 */
var DefaultFhirTerminologyHelper = Class.create( FhirTerminologyHelper, {
  initialize: function(disorderCS='http://www.omim.org',
    phenotypeCS='http://purl.obolibrary.org/obo/hp.fhir',
    geneCS=null) {
    this._disorderCS = disorderCS;
    this._mondoCS = 'http://purl.obolibrary.org/obo/mondo.owl';
    this._orphaCS = 'http://www.orpha.net';
    this._phenotypeCS = phenotypeCS;
    this._geneCS = geneCS;
  },

  _lookupCachedDisorderName: function(disorder) {
    var oboID = OntologyLookup.toOboID(disorder);
    if (oboID && OntologyLookup._cache && OntologyLookup._cache[oboID] && OntologyLookup._cache[oboID].label) {
      return OntologyLookup._cache[oboID].label;
    }
    try {
      if (typeof editor !== 'undefined' && editor && editor.getDisorderLegend) {
        var legend = editor.getDisorderLegend();
        if (legend && legend.getDisorder) {
          var cached = legend.getDisorder(disorder);
          var name = cached && cached.getName ? cached.getName() : null;
          if (name && name !== 'loading...') {
            return name;
          }
        }
      }
    } catch (e) {}
    return null;
  },

  _lookupCachedPhenotypeName: function(phenotype) {
    var oboID = OntologyLookup.toOboID(phenotype);
    if (oboID && OntologyLookup._cache && OntologyLookup._cache[oboID] && OntologyLookup._cache[oboID].label) {
      return OntologyLookup._cache[oboID].label;
    }
    try {
      if (typeof editor !== 'undefined' && editor && editor.getHPOLegend) {
        var legend = editor.getHPOLegend();
        if (legend && legend.getTerm) {
          var cached = legend.getTerm(phenotype);
          var name = cached && cached.getName ? cached.getName() : null;
          if (name && name !== 'loading...') {
            return name;
          }
        }
      }
    } catch (e) {}
    return null;
  },

  getCodeableConceptFromDisorder: function(disorder, detail) {
    var raw = String(disorder == null ? '' : disorder);
    var desanitized = Disorder.desanitizeID(raw);
    var cachedName = (detail && detail.ontologyLabel) || this._lookupCachedDisorderName(raw);
    var oboID = OntologyLookup.toOboID(raw);

    if (oboID) {
      var system = /^HP:/i.test(oboID) ? this._phenotypeCS : this._mondoCS;
      var codingEntry = {
        'system': system,
        'code': oboID
      };
      if (cachedName && cachedName !== oboID) {
        codingEntry['display'] = cachedName;
      }
      var coding = [codingEntry];
      var secondary = mondoId(oboID) && omimId(detail && detail.omim);
      if (secondary) coding.push({ system: this._disorderCS, code: secondary });
      return { coding: coding };
    }

    var orphaMatch = /^(?:ORPHA|ORPHANET)[:_\s]*(\d+)$/i.exec(desanitized.trim());
    if (orphaMatch) {
      var orphaCode = 'ORPHA:' + orphaMatch[1];
      var orphaCoding = {
        'system': this._orphaCS,
        'code': orphaCode
      };
      if (cachedName && cachedName !== desanitized && cachedName !== orphaCode) {
        orphaCoding['display'] = cachedName;
      }
      return { 'coding': [orphaCoding] };
    }

    var omimMatch = /^OMIM[:_\s]+(\d+)$/i.exec(desanitized.trim());
    if (isInt(desanitized) || omimMatch) {
      var omimCode = omimMatch ? omimMatch[1] : String(desanitized).trim();
      var omimCoding = {
        'system': this._disorderCS,
        'code': omimCode
      };
      if (cachedName && cachedName !== desanitized && cachedName !== omimCode) {
        omimCoding['display'] = cachedName;
      }
      return { 'coding': [omimCoding] };
    }

    // Free-text disorder (or unresolved code whose name matches its text)
    return { 'text': (cachedName && cachedName !== 'loading...') ? cachedName : desanitized };
  },

  getCodeableConceptFromPhenotype: function(phenotype, savedLabel) {
    var raw = String(phenotype == null ? '' : phenotype);
    var desanitized = HPOTerm.desanitizeID(raw);
    var cachedName = (typeof savedLabel === 'string' && savedLabel.trim()) || this._lookupCachedPhenotypeName(raw);
    var oboID = OntologyLookup.toOboID(raw) || (HPOTerm.isValidID(desanitized) ? desanitized.toUpperCase() : null);

    if (oboID && /^HP:/i.test(oboID)) {
      var hpoCoding = {
        'system': this._phenotypeCS,
        'code': oboID
      };
      if (cachedName && cachedName !== oboID && cachedName !== desanitized) {
        hpoCoding['display'] = cachedName;
      }
      return { 'coding': [hpoCoding] };
    }

    return { 'text': (cachedName && cachedName !== 'loading...') ? cachedName : desanitized };
  },

  getCodeableConceptFromGene: function(gene) {
    var cleanGene = String(gene == null ? '' : gene).trim();
    if (this._geneCS){
      return  {
        'coding': [
          {
            'system': this._geneCS,
            'code': cleanGene
          }
        ]
      };
    }
    return { 'text': cleanGene };
  },

  _getCodeFromCodeableConcept: function(codeSystems, codeableConcept, returnNullOnNoMatch, preferDisplaySystems) {
    if (!codeableConcept) {
      return returnNullOnNoMatch ? null : undefined;
    }
    var systems = Array.isArray(codeSystems) ? codeSystems.filter(Boolean) : (codeSystems ? [codeSystems] : []);
    var displayPreferred = Array.isArray(preferDisplaySystems) ? preferDisplaySystems : [];
    let foundCode = false;
    let code = undefined;

    if (Array.isArray(codeableConcept.coding)){
      for (const coding of codeableConcept.coding){
        if (!coding) continue;
        if (!code && coding.display){
          // use the first display found as a fall back.
          code = coding.display;
        }
        if (coding.system && systems.indexOf(coding.system) !== -1){
          if (displayPreferred.indexOf(coding.system) !== -1 && (coding.display || codeableConcept.text)) {
            code = coding.display || codeableConcept.text;
          } else {
            code = coding.code || coding.display;
          }
          foundCode = true;
          break;
        }
      }
    }
    if (!foundCode && codeableConcept.text){
      code = codeableConcept.text;
    }
    if (!foundCode && returnNullOnNoMatch){
      return null;
    }
    return code;
  },

  // Only combine identifiers explicitly supplied on this same condition.
  // Multiple different codes in one system do not establish a unique mapping.
  getConditionIdentifiers: function(concept) {
    var mondo = new Map();
    var omim = new Map();
    for (const entry of (Array.isArray(concept.coding) ? concept.coding : [])) {
      if (!entry) continue;
      if (entry.system === this._mondoCS || entry.system === 'http://purl.obolibrary.org/obo/mondo.fhir') {
        var m = mondoId(entry.code);
        if (m) mondo.set(m, entry.display);
      } else if (/^https?:\/\/(?:www\.omim\.org|purl\.bioontology\.org\/ontology\/OMIM)\/?$/.test(entry.system)) {
        var o = omimId(entry.code);
        if (o) omim.set(o, entry.display);
      }
    }
    if (mondo.size > 1 || (!mondo.size && omim.size !== 1)) return null;
    var primary = mondo.size ? mondo : omim;
    var id = primary.keys().next().value;
    return {
      id: id,
      label: primary.get(id) || concept.text || '',
      omim: mondo.size && omim.size === 1 ? omim.keys().next().value : null
    };
  },

  getDisorderFromCodeableConcept: function(codeableConcept, returnNullOnNoMatch ) {
    var externalClinicalSystems = [
      'http://snomed.info/sct',
      'http://hl7.org/fhir/sid/icd-10',
      'http://hl7.org/fhir/sid/icd-10-cm'
    ];
    var disorderSystems = [
      this._disorderCS,
      'http://www.omim.org',
      'https://www.omim.org',
      this._mondoCS,
      'http://purl.obolibrary.org/obo/mondo.fhir',
      this._orphaCS,
      'https://www.orpha.net'
    ].concat(externalClinicalSystems);
    return this._getCodeFromCodeableConcept(disorderSystems, codeableConcept, returnNullOnNoMatch, externalClinicalSystems);
  },

  getPhenotypeFromCodeableConcept: function(codeableConcept, returnNullOnNoMatch) {
    var phenotypeSystems = [
      this._phenotypeCS,
      'http://purl.obolibrary.org/obo/hp.fhir',
      'http://purl.obolibrary.org/obo/hp.owl',
      'http://human-phenotype-ontology.org',
      'https://hpo.jax.org'
    ];
    return this._getCodeFromCodeableConcept(phenotypeSystems, codeableConcept, returnNullOnNoMatch);
  },

  getGeneFromCodeableConcept: function(codeableConcept, returnNullOnNoMatch) {
    var geneSystems = [
      this._geneCS,
      'http://www.genenames.org',
      'http://www.genenames.org/geneId'
    ];
    return this._getCodeFromCodeableConcept(geneSystems, codeableConcept, returnNullOnNoMatch);
  }

});

export default DefaultFhirTerminologyHelper;

