import { hpoId, mondoId } from 'pedigree/model/conditionIds';
import type { HpoId } from 'pedigree/model/types';

export type PhenotypeStatus = 'unreviewed' | 'present' | 'absent' | 'conflict';
export interface ChecklistTerm { id: HpoId; label: string }
export interface ChecklistResult { terms: ChecklistTerm[]; truncated: boolean }

const PAGE_SIZE = 100;
const MAX_PAGES = 10;

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? value as Record<string, unknown> : null;
}

/** Direct MONDO annotations only: no inferred subtypes, negative associations, or clinical input. */
export async function fetchPhenotypeChecklist(
  disease: unknown, fetcher: typeof fetch = fetch, signal?: AbortSignal
): Promise<ChecklistResult> {
  const code = mondoId(disease);
  if (!code) throw new Error('Invalid MONDO identifier');
  const terms = new Map<HpoId, ChecklistTerm>();
  let offset = 0;
  let truncated = false;
  for (let page = 0; page < MAX_PAGES; page++) {
    const params = new URLSearchParams({
      subject: code,
      category: 'biolink:DiseaseToPhenotypicFeatureAssociation',
      predicate: 'biolink:has_phenotype',
      direct: 'true',
      compact: 'true',
      limit: String(PAGE_SIZE),
      offset: String(offset)
    });
    const response = await fetcher('https://api.monarchinitiative.org/v3/api/association?' + params, {
      credentials: 'omit', referrerPolicy: 'no-referrer', signal
    });
    if (!response.ok) throw new Error('Monarch request failed');
    const body = record(await response.json());
    if (!body || !Array.isArray(body.items) || typeof body.total !== 'number' ||
        !Number.isSafeInteger(body.total) || body.total < 0) throw new Error('Invalid Monarch response');
    for (const item of body.items as unknown[]) {
      const row = record(item);
      if (!row || row.subject !== code || row.predicate !== 'biolink:has_phenotype' || row.negated !== false) continue;
      const id = hpoId(row.object);
      if (!id || typeof row.object_label !== 'string' || !row.object_label.trim()) continue;
      if (!terms.has(id)) terms.set(id, { id, label: row.object_label.trim() });
    }
    offset += body.items.length;
    truncated = offset < body.total;
    if (!truncated || body.items.length === 0) break;
  }
  return { terms: [...terms.values()].sort((a, b) => a.label.localeCompare(b.label)), truncated };
}

export function phenotypeStatus(id: HpoId, present: readonly string[], absent: readonly string[]): PhenotypeStatus {
  const positive = present.some(term => hpoId(term) === id);
  const negative = absent.some(term => hpoId(term) === id);
  return positive ? (negative ? 'conflict' : 'present') : negative ? 'absent' : 'unreviewed';
}

/** Touch only explicitly edited rows; leave free text and unreviewed terms untouched. */
export function applyPhenotypeChecklist(
  present: readonly string[], absent: readonly string[],
  edits: ReadonlyMap<HpoId, Exclude<PhenotypeStatus, 'conflict'>>
): { present: string[]; absent: string[] } {
  const keep = (value: string) => {
    const id = hpoId(value);
    return !id || !edits.has(id);
  };
  const next = { present: present.filter(keep), absent: absent.filter(keep) };
  for (const [id, status] of edits) {
    if (status === 'present' || status === 'absent') next[status].push(id);
  }
  return next;
}
