import { mondoId } from 'pedigree/model/conditionIds';

var fold = function(value) { return String(value || '').trim().toLowerCase(); };

function queryUrl(query, exact) {
  return 'https://www.ebi.ac.uk/ols4/api/search?ontology=mondo&local=true&type=class' +
    '&rows=8&fieldList=obo_id,short_form,label,synonym' +
    (exact ? '&exact=true&queryFields=label,synonym' : '') +
    '&q=' + encodeURIComponent(query);
}

function parseResults(payload) {
  return (((payload || {}).response || {}).docs || []).map(function(doc) {
    // OLS can report an imported HP record with ontology_prefix=MONDO.
    var id = mondoId(doc.obo_id || doc.short_form);
    if (!id || typeof doc.label !== 'string' || !doc.label.trim()) return null;
    return { id: id, value: doc.label, info: id, synonyms: Array.isArray(doc.synonym) ? doc.synonym : [] };
  }).filter(Boolean);
}

export function fetchMondoSuggestions(query, fetchJSON) {
  var broad = fetchJSON(queryUrl(query, false));
  if (query.length < 4 || mondoId(query)) return broad.then(parseResults);
  // Preserve autocomplete, but also retrieve exact labels and synonyms that
  // may be ranked below more specific diagnoses in OLS's broad search.
  return Promise.allSettled([fetchJSON(queryUrl(query, true)), broad]).then(function(results) {
    if (results.every(function(r) { return r.status === 'rejected'; })) throw results[1].reason;
    return results.flatMap(function(r) { return r.status === 'fulfilled' ? parseResults(r.value) : []; });
  });
}

export function matchesMondoSuggestion(item, query, exact) {
  var needle = fold(query);
  var match = function(text) { return exact ? fold(text) === needle : fold(text).indexOf(needle) !== -1; };
  var id = mondoId(item.id);
  if (id && (id === mondoId(query) || match(id))) return true;
  return match(item.value) || (item.synonyms || []).some(match);
}

export function rankMondoSuggestions(local, remote, query, limit) {
  var exactCoded = function(item) { return !!mondoId(item.id) && matchesMondoSuggestion(item, query, true); };
  var ranked = remote.filter(exactCoded).concat(local.filter(exactCoded), local, remote);
  var seen = new Set();
  var result = [];
  ranked.forEach(function(item) {
    var id = mondoId(item.id) || item.id;
    if (!seen.has(id) && result.length < limit) {
      seen.add(id);
      result.push(item);
    }
  });
  return result;
}
