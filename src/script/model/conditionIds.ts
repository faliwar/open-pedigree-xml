import OntologyLookup from 'pedigree/ontologyLookup';
import type { HpoId, MondoId, DiagnosisKey } from './types';

// Keep MONDO as the primary graph key when both codes were supplied. OPX
// already uses bare six-digit OMIM identifiers for OMIM-only diagnoses.
export function mondoId(value: unknown): MondoId | null {
  const id = OntologyLookup.toOboID(value);
  return typeof id === 'string' && /^MONDO:\d{7}$/.test(id) ? id as MondoId : null;
}

export function hpoId(value: unknown): HpoId | null {
  const id = OntologyLookup.toOboID(value);
  return typeof id === 'string' && /^HP:\d{7}$/.test(id) ? id as HpoId : null;
}

export function omimId(value: unknown): string | null {
  const match = /^(?:OMIM[:_\s]+)?(\d{6})$/i.exec(String(value || '').trim());
  return match ? match[1] : null;
}

export function xmlConditionKey(condition: Pick<Element, 'getAttribute'>): DiagnosisKey | null {
  // Progeny owns "code". It may be an internal catalogue number.
  return mondoId(condition.getAttribute('opx_mondo')) || omimId(condition.getAttribute('opx_omim')) ||
    condition.getAttribute('title') || condition.getAttribute('code');
}
