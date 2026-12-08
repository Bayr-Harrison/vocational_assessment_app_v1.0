import type { FacetKey, OptionRow } from './filters'

// Fixed choices that never need a database query.
const range = (n: number) => Array.from({ length: n }, (_, i) => String(i + 1))

export const STATIC_FACETS: Partial<Record<FacetKey, { value: string; hint: string | null }[]>> = {
  result: [
    { value: 'FAIL', hint: null },
    { value: 'PASS', hint: null },
  ],
  type: [
    { value: 'REGULAR', hint: null },
    { value: 'REMEDIAL', hint: null },
  ],
  attempt_index: range(22).map((v) => ({ value: v, hint: v === '1' ? 'First attempt' : null })),
  score_index: range(22).map((v) => ({ value: v, hint: v === '1' ? 'Best score' : null })),
}

export function isStaticFacet(k: string): boolean {
  return k in STATIC_FACETS
}

/** Same shape as the database loader, but answers instantly from the fixed list. */
export async function staticLoader(
  facet: string,
  search: string,
  _context: object,
  values: string[] | null,
  limit: number
): Promise<OptionRow[]> {
  const all = STATIC_FACETS[facet as FacetKey] ?? []
  const q = search.trim().toLowerCase()
  let rows = all.filter((o) => (q ? o.value.toLowerCase().includes(q) || (o.hint ?? '').toLowerCase().includes(q) : true))
  if (values) rows = rows.filter((o) => values.includes(o.value))
  return rows.slice(0, limit).map((o) => ({ value: o.value, label: o.value, hint: o.hint, n: 0, total: rows.length }))
}
