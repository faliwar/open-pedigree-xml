import OntologyLookup from 'pedigree/ontologyLookup';

// Keep MONDO as the primary graph key when both codes were supplied. OPX
// already uses bare six-digit OMIM identifiers for OMIM-only diagnoses.
export function mondoId(value) {
  const id = OntologyLookup.toOboID(value);
  return /^MONDO:\d{7}$/.test(id) ? id : null;
}

export function hpoId(value) {
  const id = OntologyLookup.toOboID(value);
  return /^HP:\d{7}$/.test(id) ? id : null;
}

export function omimId(value) {
  const match = /^(?:OMIM[:_\s]+)?(\d{6})$/i.exec(String(value || '').trim());
  return match ? match[1] : null;
}

export function xmlConditionKey(condition) {
  // Progeny owns "code". It may be an internal catalogue number.
  return mondoId(condition.getAttribute('opx_mondo')) || omimId(condition.getAttribute('opx_omim')) ||
    condition.getAttribute('title') || condition.getAttribute('code');
}
