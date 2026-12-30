import { hpoId } from 'pedigree/model/conditionIds';
import type { HpoId } from 'pedigree/model/types';

interface OlsDocument {
  obo_id?: unknown;
  short_form?: unknown;
  label?: unknown;
}

type FetchHpoJSON = (url: string) => Promise<{ response?: { docs?: OlsDocument[] } } | null | undefined>;

export async function fetchHpoSuggestions(query: string, fetchJSON: FetchHpoJSON) {
  const payload = await fetchJSON('https://www.ebi.ac.uk/ols4/api/search?ontology=hp&local=true&type=class' +
    '&rows=8&fieldList=obo_id,short_form,label&q=' + encodeURIComponent(query));
  const docs = payload?.response?.docs;
  const results: { id: HpoId; value: string; info: string }[] = [];
  if (!Array.isArray(docs)) return results;

  for (const doc of docs) {
    // Imported classes such as MPATH:90 can have ontology_prefix=HP in OLS.
    const raw = doc?.obo_id || doc?.short_form;
    const id = typeof raw === 'string' && /^HP[:_]\d{7}$/.test(raw) && hpoId(raw);
    if (!id || typeof doc.label !== 'string' || !doc.label.trim()) continue;
    results.push({ id, value: doc.label.trim(), info: 'HP' });
  }
  return results;
}

export function localHpoSuggestionId(key: string): string | null {
  // Keep local free text, but don't suggest foreign codes saved by older versions.
  return hpoId(key) || (/^[A-Z][A-Z0-9]*(?:_C_|:|_)\d+$/.test(key) ? null : key);
}
