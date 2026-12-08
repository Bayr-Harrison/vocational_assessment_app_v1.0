import { downloadCsv } from './csv'
import type { CsvKit } from './csv'
import { EXPORT_MAX_ROWS, EXPORT_PAGE } from './filters'

export interface PagedExport<T> {
  /** Rows already on screen, used as the whole export when they are everything. */
  loaded: T[]
  /** True when `loaded` already holds every matching row. */
  complete: boolean
  fetchPage: (offset: number, limit: number) => Promise<T[]>
  csv: CsvKit<T>
  filename: string
  onProgress: (rowsSoFar: number) => void
  isCancelled: () => boolean
}

/** Downloads a CSV, fetching pages until everything (up to EXPORT_MAX_ROWS) is collected.
 *  Resolves to the number of rows exported, or null if cancelled. */
export async function exportPaged<T>(o: PagedExport<T>): Promise<number | null> {
  const parts: string[] = [o.csv.header()]
  let count = 0
  if (o.complete) {
    parts.push(o.csv.rows(o.loaded))
    count = o.loaded.length
  } else {
    for (let offset = 0; offset < EXPORT_MAX_ROWS; offset += EXPORT_PAGE) {
      const page = await o.fetchPage(offset, Math.min(EXPORT_PAGE, EXPORT_MAX_ROWS - offset))
      if (o.isCancelled()) return null
      parts.push(o.csv.rows(page))
      count += page.length
      o.onProgress(count)
      if (page.length < EXPORT_PAGE) break
    }
  }
  if (o.isCancelled()) return null
  downloadCsv(parts, o.filename)
  return count
}
