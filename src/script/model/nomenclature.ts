import { romanize } from 'pedigree/model/helpers';

/**
 * Standard pedigree nomenclature: generations numbered with Roman numerals (I, II, III...)
 * from top to bottom, and individuals numbered 1, 2, 3... from left to right within each
 * generation, giving identifiers such as "II-3".
 *
 * Shared by the on-canvas overlay, the cascade testing list and the PDF export so that
 * every place shows the same identifier for the same person.
 */

import type { PersonId } from 'pedigree/model/types';

interface NumberingNode {
  getX(): number;
  getY(): number;
  isVirtual?(): boolean;
}

interface NumberingGraph {
  getMaxNodeId?(): number;
  isPerson(id: PersonId): boolean;
  isPlaceholder(id: PersonId): boolean;
  isVirtualDummyChild(id: PersonId): boolean;
  isVirtualParent(id: PersonId): boolean;
  isHiddenBranch?(id: PersonId): boolean;
  getGeneration?(id: PersonId): unknown;
}

interface NumberingEditor {
  getGraph(): NumberingGraph;
  getNode(id: PersonId): NumberingNode | undefined | null;
}

// Provided by the existing JavaScript editor. No runtime declaration is emitted.
declare const editor: NumberingEditor | null | undefined;

interface NumberablePerson {
  id: PersonId;
  x: number;
  y: number;
  generation: number | null;
}

interface PendingTier {
  y: number;
  sumY: number;
  generation: number | null;
  persons: NumberablePerson[];
}

interface NumberingTier extends PendingTier {
  roman: string | false;
  minX: number;
}

interface PersonNumber {
  generation: number;
  index: number;
  label: string;
}

export interface StandardNumbering {
  byId: Partial<Record<PersonId, PersonNumber>>;
  tiers: NumberingTier[];
}

// Generations come from the layout rank of each person in the graph, so they do not depend on
// where a node is drawn. When the rank is unavailable, persons whose Y differs by less than
// TIER_TOLERANCE are grouped instead.
var TIER_TOLERANCE = 50;

/**
 * Returns the real (non-placeholder, non-virtual) person nodes currently drawn.
 */
var getNumberablePersons = function(ed?: NumberingEditor | null): NumberablePerson[] {
  var result: NumberablePerson[] = [];
  if (!ed || !ed.getGraph || !ed.getNode) {
    return result;
  }
  var graph = ed.getGraph();
  var maxId = graph.getMaxNodeId ? graph.getMaxNodeId() : -1;
  for (var id = 0; id <= maxId; id++) {
    try {
      if (!graph.isPerson(id) || graph.isPlaceholder(id) || graph.isVirtualDummyChild(id) || graph.isVirtualParent(id)) {
        continue;
      }
      // people of hidden (collapsed) branches are not drawn, so they are not numbered
      if (graph.isHiddenBranch && graph.isHiddenBranch(id)) {
        continue;
      }
    } catch (e) {
      continue;
    }
    var node = ed.getNode(id);
    if (!node || (node.isVirtual && node.isVirtual())) {
      continue;
    }
    var generation: unknown = null;
    try {
      generation = graph.getGeneration ? graph.getGeneration(id) : null;
    } catch (e) {
      generation = null;
    }
    result.push({ id: id, x: node.getX(), y: node.getY(), generation: (typeof generation === 'number' && isFinite(generation)) ? generation : null });
  }
  return result;
};

/**
 * Computes the standard numbering for the current pedigree.
 *
 * @return {Object} {
 *   byId: { nodeId: { generation: 2, index: 3, label: 'II-3' } },
 *   tiers: [ { roman: 'I', y: 120, minX: -300, persons: [{id, x, y}, ...] }, ... ]
 * }
 */
var computeStandardNumbering = function(ed?: NumberingEditor | null): StandardNumbering {
  var persons = getNumberablePersons(ed || (typeof editor !== 'undefined' ? editor : null));
  var tiers: PendingTier[] = [];
  var byRank = persons.length > 0 && persons.every(function(p) { return p.generation !== null; });

  // byRank guarantees all generation values are present.
  persons.sort(function(a, b) { return byRank ? (a.generation! - b.generation!) || (a.y - b.y) : a.y - b.y; });
  persons.forEach(function(p) {
    var tier = null;
    for (var t = 0; t < tiers.length; t++) {
      if (byRank ? tiers[t].generation === p.generation : Math.abs(tiers[t].y - p.y) < TIER_TOLERANCE) {
        tier = tiers[t];
        break;
      }
    }
    if (!tier) {
      tier = { y: p.y, sumY: 0, generation: p.generation, persons: [] };
      tiers.push(tier);
    }
    tier.persons.push(p);
    // mean drawing height of the generation, used to place its label on the canvas
    tier.sumY += p.y;
    tier.y = tier.sumY / tier.persons.length;
  });

  tiers.sort(function(a, b) { return byRank ? a.generation! - b.generation! : a.y - b.y; });

  var byId: StandardNumbering['byId'] = {};
  var numberedTiers = tiers.map(function(pending, g): NumberingTier {
    var roman = romanize(g + 1);
    pending.persons.sort(function(a, b) { return a.x - b.x; });
    var tier = { ...pending, roman: roman, minX: pending.persons.length ? pending.persons[0].x : 0 };
    tier.persons.forEach(function(p, i) {
      byId[p.id] = { generation: g + 1, index: i + 1, label: tier.roman + '-' + (i + 1) };
    });
    return tier;
  });

  return { byId: byId, tiers: numberedTiers };
};

/**
 * Convenience: returns the "II-3" style identifier of a node, or '' when not numbered.
 */
var getStandardLabel = function(nodeId: PersonId, numbering?: StandardNumbering | null): string {
  numbering = numbering || computeStandardNumbering();
  return numbering.byId[nodeId]?.label || '';
};

export { computeStandardNumbering, getStandardLabel };
