import { createClient } from '@supabase/supabase-js'
import type { FacetKey, OptionRow, Payload, ResultRow, SearchResponse, Sort } from './filters'

// The app talks to the database only through four functions
// (er_facet_options, er_count, er_search, er_export).
// See supabase/results_explorer.sql and results_explorer_v2.sql.

type Db = ReturnType<typeof createClient>
let client: Db | null = null

function db(): Db {
  if (client) return client
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) {
    throw new Error(
      'The app is missing its Supabase settings (NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY).'
    )
  }
  client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  return client
}

function friendly(message: string): string {
  if (/statement timeout|canceling statement/i.test(message)) {
    return 'That search took too long. Try adding another filter to narrow it down.'
  }
  if (/Failed to fetch|NetworkError|Load failed/i.test(message)) {
    return 'Could not reach the database. Check your internet connection and try again.'
  }
  return message
}

export function messageOf(e: unknown): string {
  return friendly(e instanceof Error ? e.message : String(e))
}

/** Dropdown options. `values` restricts the answer to those values (used to re-check selections). */
export async function fetchOptions(
  facet: FacetKey,
  search: string,
  filters: Payload,
  values: string[] | null = null,
  limit = 50
): Promise<OptionRow[]> {
  const { data, error } = await db().rpc('er_facet_options', {
    p_facet: facet,
    p_search: search,
    p_filters: filters,
    p_values: values,
    p_limit: limit,
  })
  if (error) throw new Error(error.message)
  return (data ?? []) as OptionRow[]
}

/** How many results match (all of them, not just the first 200). */
export async function fetchCount(filters: Payload): Promise<number> {
  const { data, error } = await db().rpc('er_count', { p_filters: filters })
  if (error) throw new Error(error.message)
  return Number(data ?? 0)
}

/** The results themselves: never more than 200 rows, sorted across ALL matches.
 *  With no sort chosen, newest first. */
export async function fetchResults(filters: Payload, sort: Sort | null = null): Promise<SearchResponse> {
  const { data, error } = await db().rpc('er_search', {
    p_filters: filters,
    p_limit: 200,
    p_sort: sort?.key ?? null,
    p_dir: sort?.dir ?? null,
  })
  if (error) throw new Error(error.message)
  return data as SearchResponse
}

/** One page of rows for the CSV export. */
export async function fetchExportPage(
  filters: Payload,
  sort: Sort | null,
  offset: number,
  limit: number
): Promise<ResultRow[]> {
  const { data, error } = await db().rpc('er_export', {
    p_filters: filters,
    p_sort: sort?.key ?? null,
    p_dir: sort?.dir ?? null,
    p_offset: offset,
    p_limit: limit,
  })
  if (error) throw new Error(error.message)
  return (data ?? []) as ResultRow[]
}
