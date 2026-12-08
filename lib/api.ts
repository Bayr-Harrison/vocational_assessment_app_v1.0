import { createClient } from '@supabase/supabase-js'
import type { FacetKey, OptionRow, Payload, ResultRow, SearchResponse, Sort } from './filters'
import type { CpPayload, CpResponse, CpRow, CpSort } from './capstone'
import type {
  PrCounts,
  PrLogResponse,
  PrLogRow,
  PrLogSortKey,
  PrPayload,
  PrResultRow,
  PrResultSortKey,
  PrResultsResponse,
  PrSort,
} from './practical'

// The app talks to the database only through functions (never the tables):
// theory page   : er_facet_options, er_count, er_search, er_export
// practical page: pr_facet_options, pr_count, pr_results_search, pr_log_search,
//                 pr_results_export, pr_log_export
// See the SQL files in supabase/.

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

/** How many results match (all of them, not just the ones shown). */
export async function fetchCount(filters: Payload): Promise<number> {
  const { data, error } = await db().rpc('er_count', { p_filters: filters })
  if (error) throw new Error(error.message)
  return Number(data ?? 0)
}

/** The results themselves: never more than 500 rows, sorted across ALL matches.
 *  With no sort chosen, newest first. */
export async function fetchResults(filters: Payload, sort: Sort | null = null): Promise<SearchResponse> {
  const { data, error } = await db().rpc('er_search', {
    p_filters: filters,
    p_limit: 500,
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

// ---- Practical results page ------------------------------------------------
// pr_facet_options, pr_count, pr_results_search, pr_log_search,
// pr_results_export, pr_log_export. See supabase/practical_explorer.sql.

export async function fetchPrOptions(
  facet: string,
  search: string,
  filters: PrPayload,
  values: string[] | null = null,
  limit = 50
): Promise<OptionRow[]> {
  const { data, error } = await db().rpc('pr_facet_options', {
    p_facet: facet,
    p_search: search,
    p_filters: filters,
    p_values: values,
    p_limit: limit,
  })
  if (error) throw new Error(error.message)
  return (data ?? []) as OptionRow[]
}

export async function fetchPrCount(filters: PrPayload): Promise<PrCounts> {
  const { data, error } = await db().rpc('pr_count', { p_filters: filters })
  if (error) throw new Error(error.message)
  const d = (data ?? {}) as Partial<PrCounts>
  return { results: Number(d.results ?? 0), batches: Number(d.batches ?? 0) }
}

export async function fetchPrResults(
  filters: PrPayload,
  sort: PrSort<PrResultSortKey> | null = null
): Promise<PrResultsResponse> {
  const { data, error } = await db().rpc('pr_results_search', {
    p_filters: filters,
    p_limit: 500,
    p_sort: sort?.key ?? null,
    p_dir: sort?.dir ?? null,
  })
  if (error) throw new Error(error.message)
  return data as PrResultsResponse
}

export async function fetchPrLog(
  filters: PrPayload,
  sort: PrSort<PrLogSortKey> | null = null
): Promise<PrLogResponse> {
  const { data, error } = await db().rpc('pr_log_search', {
    p_filters: filters,
    p_sort: sort?.key ?? null,
    p_dir: sort?.dir ?? null,
  })
  if (error) throw new Error(error.message)
  return data as PrLogResponse
}

export async function fetchPrResultsExport(
  filters: PrPayload,
  sort: PrSort<PrResultSortKey> | null,
  offset: number,
  limit: number
): Promise<PrResultRow[]> {
  const { data, error } = await db().rpc('pr_results_export', {
    p_filters: filters,
    p_sort: sort?.key ?? null,
    p_dir: sort?.dir ?? null,
    p_offset: offset,
    p_limit: limit,
  })
  if (error) throw new Error(error.message)
  return (data ?? []) as PrResultRow[]
}

export async function fetchPrLogExport(
  filters: PrPayload,
  sort: PrSort<PrLogSortKey> | null,
  offset: number,
  limit: number
): Promise<PrLogRow[]> {
  const { data, error } = await db().rpc('pr_log_export', {
    p_filters: filters,
    p_sort: sort?.key ?? null,
    p_dir: sort?.dir ?? null,
    p_offset: offset,
    p_limit: limit,
  })
  if (error) throw new Error(error.message)
  return (data ?? []) as PrLogRow[]
}

// ---- Capstone page ------------------------------------------------------------
// cp_facet_options, cp_count, cp_search, cp_export. See supabase/capstone_explorer.sql.

export async function fetchCpOptions(
  facet: string,
  search: string,
  filters: CpPayload,
  values: string[] | null = null,
  limit = 50
): Promise<OptionRow[]> {
  const { data, error } = await db().rpc('cp_facet_options', {
    p_facet: facet,
    p_search: search,
    p_filters: filters,
    p_values: values,
    p_limit: limit,
  })
  if (error) throw new Error(error.message)
  return (data ?? []) as OptionRow[]
}

export async function fetchCpCount(filters: CpPayload): Promise<number> {
  const { data, error } = await db().rpc('cp_count', { p_filters: filters })
  if (error) throw new Error(error.message)
  return Number(data ?? 0)
}

export async function fetchCpResults(filters: CpPayload, sort: CpSort | null = null): Promise<CpResponse> {
  const { data, error } = await db().rpc('cp_search', {
    p_filters: filters,
    p_limit: 500,
    p_sort: sort?.key ?? null,
    p_dir: sort?.dir ?? null,
  })
  if (error) throw new Error(error.message)
  return data as CpResponse
}

export async function fetchCpExport(
  filters: CpPayload,
  sort: CpSort | null,
  offset: number,
  limit: number
): Promise<CpRow[]> {
  const { data, error } = await db().rpc('cp_export', {
    p_filters: filters,
    p_sort: sort?.key ?? null,
    p_dir: sort?.dir ?? null,
    p_offset: offset,
    p_limit: limit,
  })
  if (error) throw new Error(error.message)
  return (data ?? []) as CpRow[]
}
