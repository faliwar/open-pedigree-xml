import { mondoId } from 'pedigree/model/conditionIds';

import type { MondoId } from 'pedigree/model/types';

export interface MondoSuggestion {
  id: string;
  value: string;
  info?: string;
  synonyms?: readonly unknown[];
}

export interface CodedMondoSuggestion extends MondoSuggestion {
  id: MondoId;
  info: MondoId;
  synonyms: readonly unknown[];
}

interface OlsDocument {
  obo_id?: unknown;
  short_form?: unknown;
  label?: unknown;
  synonym?: unknown;
}

interface OlsSearchResult {
  response?: { docs?: readonly OlsDocument[] };
}

type FetchMondoJSON = (url: string) => Promise<OlsSearchResult | null | undefined>;

var fold = function(value: unknown) { return String(value || '').trim().toLowerCase(); };

function queryUrl(query: string, exact: boolean): string {
  return 'https://www.ebi.ac.uk/ols4/api/search?ontology=mondo&local=true&type=class' +
    '&rows=8&fieldList=obo_id,short_form,label,synonym' +
    (exact ? '&exact=true&queryFields=label,synonym' : '') +
    '&q=' + encodeURIComponent(query);
}

function parseResults(payload: OlsSearchResult | null | undefined): CodedMondoSuggestion[] {
  return (((payload || {}).response || {}).docs || []).map(function(doc): CodedMondoSuggestion | null {
    // OLS can report an imported HP record with ontology_prefix=MONDO.
    var id = mondoId(doc.obo_id || doc.short_form);
    if (!id || typeof doc.label !== 'string' || !doc.label.trim()) return null;
    return { id: id, value: doc.label, info: id, synonyms: Array.isArray(doc.synonym) ? doc.synonym : [] };
  }).filter(function(item): item is CodedMondoSuggestion { return Boolean(item); });
}

export function fetchMondoSuggestions(query: string, fetchJSON: FetchMondoJSON): Promise<CodedMondoSuggestion[]> {
  var broad = fetchJSON(queryUrl(query, false));
  if (query.length < 4 || mondoId(query)) return broad.then(parseResults);
  // Preserve autocomplete, but also retrieve exact labels and synonyms that
  // may be ranked below more specific diagnoses in OLS's broad search.
  return Promise.allSettled([fetchJSON(queryUrl(query, true)), broad]).then(function(results) {
    if (results[0].status === 'rejected' && results[1].status === 'rejected') throw results[1].reason;
    return results.flatMap(function(r) { return r.status === 'fulfilled' ? parseResults(r.value) : []; });
  });
}

export function matchesMondoSuggestion(item: MondoSuggestion, query: string, exact?: boolean): boolean {
  var needle = fold(query);
  var match = function(text: unknown) { return exact ? fold(text) === needle : fold(text).indexOf(needle) !== -1; };
  var id = mondoId(item.id);
  if (id && (id === mondoId(query) || match(id))) return true;
  return match(item.value) || (item.synonyms || []).some(match);
}

export function rankMondoSuggestions<L extends MondoSuggestion, R extends MondoSuggestion>(
  local: readonly L[], remote: readonly R[], query: string, limit: number
): (L | R)[] {
  var exactCoded = function(item: MondoSuggestion) { return !!mondoId(item.id) && matchesMondoSuggestion(item, query, true); };
  var ranked: (L | R)[] = [...remote.filter(exactCoded), ...local.filter(exactCoded), ...local, ...remote];
  var seen = new Set<string>();
  var result: (L | R)[] = [];
  ranked.forEach(function(item) {
    var id = mondoId(item.id) || item.id;
    if (!seen.has(id) && result.length < limit) {
      seen.add(id);
      result.push(item);
    }
  });
  return result;
}
