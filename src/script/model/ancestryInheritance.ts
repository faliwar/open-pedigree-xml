/**
 * Suggests ancestry / ethnicity groups for an individual based on recorded ancestry
 * on their biological ancestors (parents, grandparents, great-grandparents, etc.).
 *
 * Uses `getBiologicalParents` from `kinship.js`, so:
 * - Adopted-in individuals do NOT receive biological ancestry suggestions from adoptive parents.
 * - Linked ART gamete donors ARE treated as biological parents (while gestational carriers are not).
 * - Groups already recorded on the individual are excluded from suggestions.
 */
import { getBiologicalParents, getGeneticSex, isRealPerson } from 'pedigree/model/kinship';
import { normalizeAncestry, hasAshkenaziAncestry } from 'pedigree/model/clinicalData';

import type { PersonId } from 'pedigree/model/types';

// The legacy graph stays in JavaScript. This is just the slice used for ancestry.
interface AncestryGraph {
  isPerson(id: PersonId): boolean;
  isPlaceholder(id: PersonId): boolean;
  isVirtualDummyChild(id: PersonId): boolean;
  isVirtualParent(id: PersonId): boolean;
  getGender?(id: PersonId): string;
  getProperties?(id: PersonId): AncestryProperties | undefined | null;
  getMaxNodeId?(): number;
  isAdopted?(id: PersonId): boolean;
  DG?: { GG: { getParents(id: PersonId): readonly PersonId[] | null } };
}

interface AncestryProperties {
  ethnicities?: unknown;
  ashkenazi?: unknown;
  sexAtBirth?: string;
  artLinks?: readonly (string | number)[];
  artRole?: string;
  artKey?: string | number | null;
}

type ParentSide = '' | 'paternal' | 'maternal';
type AncestryReader = (id: PersonId) => unknown;
type Translate = (text: string) => string;

export interface AncestrySuggestion {
  ancestry: string;
  minDistance: number;
  side: ParentSide | 'both';
  sources: PersonId[];
}

interface VisitedAncestor {
  id: PersonId;
  distance: number;
  side: ParentSide;
}

interface AncestryMatch {
  ancestry: string;
  minDistance: number;
  paternal: boolean;
  maternal: boolean;
  sources: PersonId[];
}

var MAX_ANCESTOR_DEPTH = 12;

function readAncestryOf(graph: AncestryGraph, id: PersonId, getAncestry?: AncestryReader): string[] {
  if (typeof getAncestry === 'function') {
    var live = getAncestry(id);
    if (live !== null && live !== undefined) {
      return normalizeAncestry(live);
    }
  }
  var props = (graph && graph.getProperties && graph.getProperties(id)) || {};
  var list: string[] = normalizeAncestry(props.ethnicities);
  if (props.ashkenazi && !hasAshkenaziAncestry(list)) {
    list.push('Ashkenazi Jewish');
  }
  return list;
}

/**
 * Returns missing ancestry groups found on biological ancestors of `personId`,
 * ordered by closest generation first (`minDistance` ascending).
 */
function suggestAncestryFromAncestors(
  graph: AncestryGraph | null | undefined,
  personId: PersonId | null | undefined,
  options?: { getAncestry?: AncestryReader }
): AncestrySuggestion[] {
  if (!graph || personId === undefined || personId === null || !isRealPerson(graph, personId)) {
    return [];
  }
  var getAncestry = options && options.getAncestry;
  var ownList = readAncestryOf(graph, personId, getAncestry);
  var ownSet: Partial<Record<string, true>> = {};
  ownList.forEach(function (a) {
    ownSet[a.toLowerCase()] = true;
  });

  var parents: PersonId[] = getBiologicalParents(graph, personId);
  var immediateParents = parents.filter(function (p) {
    return isRealPerson(graph, p);
  });
  if (!immediateParents.length) {
    return [];
  }

  var queue: VisitedAncestor[] = [];
  var visited: Partial<Record<string, true>> = {};
  immediateParents.forEach(function (pid) {
    var sex = getGeneticSex(graph, pid);
    var side: ParentSide = sex === 'M' ? 'paternal' : (sex === 'F' ? 'maternal' : '');
    var visitKey = pid + ':' + side;
    if (!visited[visitKey]) {
      visited[visitKey] = true;
      queue.push({ id: pid, distance: 1, side: side });
    }
  });

  var foundByKey: Partial<Record<string, AncestryMatch>> = {};
  var order: AncestryMatch[] = [];

  while (queue.length > 0) {
    var cur = queue.shift()!; // The loop only runs while the queue is non-empty.
    var ancList = readAncestryOf(graph, cur.id, getAncestry);
    ancList.forEach(function (group) {
      var key = group.toLowerCase();
      if (ownSet[key]) {
        return;
      }
      var entry = foundByKey[key];
      if (!entry) {
        entry = {
          ancestry: group,
          minDistance: cur.distance,
          paternal: false,
          maternal: false,
          sources: []
        };
        foundByKey[key] = entry;
        order.push(entry);
      } else if (cur.distance < entry.minDistance) {
        entry.minDistance = cur.distance;
      }
      if (cur.side === 'paternal') entry.paternal = true;
      if (cur.side === 'maternal') entry.maternal = true;
      if (entry.sources.indexOf(cur.id) === -1) {
        entry.sources.push(cur.id);
      }
    });

    if (cur.distance < MAX_ANCESTOR_DEPTH) {
      var nextParents: PersonId[] = getBiologicalParents(graph, cur.id);
      for (var i = 0; i < nextParents.length; i++) {
        var np = nextParents[i];
        if (!isRealPerson(graph, np)) continue;
        var nextKey = np + ':' + cur.side;
        if (!visited[nextKey]) {
          visited[nextKey] = true;
          queue.push({ id: np, distance: cur.distance + 1, side: cur.side });
        }
      }
    }
  }

  return order
    .map(function (entry, idx) {
      var side: AncestrySuggestion['side'] = (entry.paternal && entry.maternal)
        ? 'both'
        : (entry.paternal ? 'paternal' : (entry.maternal ? 'maternal' : ''));
      return {
        ancestry: entry.ancestry,
        minDistance: entry.minDistance,
        side: side,
        sources: entry.sources,
        _idx: idx
      };
    })
    .sort(function (a, b) {
      if (a.minDistance !== b.minDistance) return a.minDistance - b.minDistance;
      return a._idx - b._idx;
    })
    .map(function (item) {
      return {
        ancestry: item.ancestry,
        minDistance: item.minDistance,
        side: item.side,
        sources: item.sources
      };
    });
}

/**
 * Formats a short provenance tooltip for a suggested ancestry item.
 */
function formatAncestrySuggestionHint(
  suggestion?: Pick<AncestrySuggestion, 'minDistance' | 'side'> | null,
  tr?: Translate
): string {
  var t = typeof tr === 'function' ? tr : function (s: string) { return s; };
  if (!suggestion) return '';
  var d = suggestion.minDistance || 1;
  var side = suggestion.side || '';
  if (d === 1) {
    if (side === 'paternal') return t('From father');
    if (side === 'maternal') return t('From mother');
    if (side === 'both') return t('From both parents');
    return t('From parent');
  }
  if (d === 2) {
    if (side === 'paternal') return t('From paternal grandparent');
    if (side === 'maternal') return t('From maternal grandparent');
    if (side === 'both') return t('From paternal and maternal grandparents');
    return t('From grandparent');
  }
  if (side === 'paternal') return t('From paternal ancestor');
  if (side === 'maternal') return t('From maternal ancestor');
  if (side === 'both') return t('From paternal and maternal ancestors');
  return t('From ancestor');
}

export { suggestAncestryFromAncestors, formatAncestrySuggestionHint };
export default suggestAncestryFromAncestors;
