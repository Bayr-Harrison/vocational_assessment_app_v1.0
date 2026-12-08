'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import CapstoneTable from './CapstoneTable'
import { DateField, NumberField } from './Fields'
import MultiSelect from './MultiSelect'
import type { OptionLoader } from './MultiSelect'
import { ArrowIcon, DownloadIcon, SlidersIcon, SpinnerIcon, TableIcon } from './icons'
import { fetchCpCount, fetchCpExport, fetchCpOptions, fetchCpResults, messageOf } from '@/lib/api'
import { CP_FACETS, CP_FACET_KEYS, CP_MORE, CP_MORE_KEYS, CP_PRIMARY, emptyCpFilters, hasCpFilters, isCpActive, toCpPayload } from '@/lib/capstone'
import type { CpFacetKey, CpFilters, CpPayload, CpResponse, CpScalarKey, CpSort, CpSortKey } from '@/lib/capstone'
import { cpCsv } from '@/lib/csv'
import { exportPaged } from '@/lib/exportCsv'
import { EXPORT_MAX_ROWS, SCREEN_ROWS } from '@/lib/filters'
import { plural } from '@/lib/format'

const loadOptions: OptionLoader = (facet, search, context, values, limit) =>
  fetchCpOptions(facet, search, context as CpPayload, values, limit)

export default function CapstoneExplorer() {
  const [filters, setFilters] = useState<CpFilters>(emptyCpFilters)
  const [showMore, setShowMore] = useState(false)
  const [count, setCount] = useState<number | null>(null)
  const [counting, setCounting] = useState(true)
  const [results, setResults] = useState<CpResponse | null>(null)
  const [loadedKey, setLoadedKey] = useState('')
  const [loadedPayload, setLoadedPayload] = useState<CpPayload>({})
  const [sort, setSort] = useState<CpSort | null>(null)
  const [searching, setSearching] = useState(false)
  const [sorting, setSorting] = useState(false)
  const [exporting, setExporting] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const filtersRef = useRef<CpFilters>(filters)
  filtersRef.current = filters
  const pruneToken = useRef(0)
  const countToken = useRef(0)
  const searchToken = useRef(0)
  const sortToken = useRef(0)
  const exportToken = useRef(0)
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const moreId = useId()

  const payload = useMemo(() => toCpPayload(filters), [filters])
  const key = JSON.stringify(payload)
  const hasFilters = hasCpFilters(payload)
  const moreActive = CP_MORE_KEYS.filter((k) => isCpActive(filters, k)).length

  // ---- Live count ---------------------------------------------------------------
  useEffect(() => {
    const id = ++countToken.current
    setCounting(true)
    const timer = setTimeout(async () => {
      try {
        const c = await fetchCpCount(payload)
        if (id !== countToken.current) return
        setCount(c)
        setCounting(false)
        setError(null)
      } catch (e) {
        if (id !== countToken.current) return
        setCounting(false)
        setError(messageOf(e))
      }
    }, 350)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const flash = (text: string) => {
    setNotice(text)
    if (noticeTimer.current) clearTimeout(noticeTimer.current)
    noticeTimer.current = setTimeout(() => setNotice(null), 7000)
  }

  // ---- Keep selections consistent -------------------------------------------------
  const prune = async (changed: CpFacetKey) => {
    const token = ++pruneToken.current
    try {
      let work = { ...filtersRef.current }
      const dropped: Partial<Record<CpFacetKey, string[]>> = {}
      for (const f of CP_FACET_KEYS) {
        if (f === changed) continue
        const selected = work[f]
        if (selected.length === 0) continue
        const rows = await fetchCpOptions(f, '', toCpPayload(work), selected, 200)
        if (token !== pruneToken.current) return
        const valid = new Set(rows.map((r) => r.value))
        const kept = selected.filter((v) => valid.has(v))
        if (kept.length !== selected.length) {
          dropped[f] = selected.filter((v) => !valid.has(v))
          work = { ...work, [f]: kept }
        }
      }
      if (token !== pruneToken.current) return
      const keys = Object.keys(dropped) as CpFacetKey[]
      if (keys.length === 0) return
      const next: CpFilters = { ...filtersRef.current }
      let removed = 0
      for (const f of keys) {
        const drop = new Set(dropped[f])
        const before = next[f]
        next[f] = before.filter((v) => !drop.has(v))
        removed += before.length - next[f].length
      }
      if (removed > 0) {
        filtersRef.current = next
        setFilters(next)
        flash(`Removed ${plural(removed, 'selection')} that no longer matched your other filters.`)
      }
    } catch {
      // Not critical: the count reports any connection problem.
    }
  }

  const updateFacet = (facet: CpFacetKey, values: string[]) => {
    const before = filtersRef.current[facet]
    const next = { ...filtersRef.current, [facet]: values }
    filtersRef.current = next
    setFilters(next)
    if (CP_MORE.includes(facet)) setShowMore(true)
    const tightened = values.length > 0 && (before.length === 0 || before.some((v) => !values.includes(v)))
    if (tightened) void prune(facet)
  }

  const updateScalar = (field: CpScalarKey, value: string) => {
    const next = { ...filtersRef.current, [field]: value }
    filtersRef.current = next
    setFilters(next)
  }

  // ---- Buttons ---------------------------------------------------------------------
  const showResults = async () => {
    const id = ++searchToken.current
    ++sortToken.current
    const forKey = key
    const forPayload = payload
    setSearching(true)
    setError(null)
    try {
      const r = await fetchCpResults(forPayload, sort)
      if (id !== searchToken.current) return
      setResults(r)
      setLoadedKey(forKey)
      setLoadedPayload(forPayload)
    } catch (e) {
      if (id === searchToken.current) setError(messageOf(e))
    } finally {
      if (id === searchToken.current) setSearching(false)
    }
  }

  // First click ascending, next click descending; sorted in the database across ALL matches.
  const sortBy = async (k: CpSortKey) => {
    const cur: CpSort = sort ?? { key: 'date', dir: 'desc' }
    const next: CpSort = { key: k, dir: cur.key === k ? (cur.dir === 'asc' ? 'desc' : 'asc') : 'asc' }
    const id = ++sortToken.current
    setSort(next)
    setSorting(true)
    setError(null)
    try {
      const r = await fetchCpResults(loadedPayload, next)
      if (id === sortToken.current) setResults(r)
    } catch (e) {
      if (id === sortToken.current) setError(messageOf(e))
    } finally {
      if (id === sortToken.current) setSorting(false)
    }
  }

  const runExport = async () => {
    if (exporting || !results) return
    const id = ++exportToken.current
    const cancelled = () => id !== exportToken.current
    setError(null)
    setExporting('Preparing…')
    try {
      const n = await exportPaged({
        loaded: results.rows,
        complete: results.rows.length >= results.total,
        fetchPage: (o, l) => fetchCpExport(loadedPayload, sort, o, l),
        csv: cpCsv,
        filename: `capstone-results-${new Date().toISOString().slice(0, 10)}.csv`,
        onProgress: (c) => setExporting(`Exporting ${c.toLocaleString('en-US')} rows…`),
        isCancelled: cancelled,
      })
      if (n !== null && n >= EXPORT_MAX_ROWS) {
        flash(`The export stopped at the ${EXPORT_MAX_ROWS.toLocaleString('en-US')}-row limit. Add filters to export the rest.`)
      }
    } catch (e) {
      if (!cancelled()) setError(messageOf(e))
    } finally {
      if (!cancelled()) setExporting(null)
    }
  }

  const clearAll = () => {
    const fresh = emptyCpFilters()
    filtersRef.current = fresh
    pruneToken.current++
    searchToken.current++
    sortToken.current++
    exportToken.current++
    setExporting(null)
    setSort(null)
    setFilters(fresh)
    setResults(null)
    setLoadedKey('')
    setLoadedPayload({})
    setSearching(false)
    setSorting(false)
    setError(null)
    setNotice(null)
  }

  // ---- Pieces ----------------------------------------------------------------------
  const dropdown = (k: CpFacetKey) => (
    <MultiSelect
      key={k}
      config={CP_FACETS[k]}
      selected={filters[k]}
      context={toCpPayload(filters, k)}
      onChange={(values) => updateFacet(k, values)}
      load={loadOptions}
    />
  )

  const loaded = results !== null
  const stale = loaded && loadedKey !== key
  const overCap = count !== null && count > SCREEN_ROWS
  const shownRows = results?.rows.length ?? 0
  const capped = results !== null && results.total > shownRows

  let matchText: string
  if (count === null || counting) matchText = 'Counting…'
  else if (count === 0) matchText = 'Nothing matches these filters'
  else matchText = `${plural(count, 'result')}${hasFilters ? ' match' : ' in total'}`

  return (
    <div className="explorer">
      <section className="panel" aria-label="Filters">
        <div className="panel-body">
          <div className="group">
            <h2 className="group-title">
              <span className="dot dot-exam" />
              Capstone &amp; student
            </h2>
            <div className="grid">
              {CP_PRIMARY.map(dropdown)}
              <DateField
                label="Date from"
                value={filters.date_from}
                max={filters.date_to || undefined}
                onChange={(v) => updateScalar('date_from', v)}
              />
              <DateField
                label="Date to"
                value={filters.date_to}
                min={filters.date_from || undefined}
                onChange={(v) => updateScalar('date_to', v)}
              />
            </div>
          </div>

          <button
            type="button"
            className={`more-toggle${showMore ? ' is-open' : ''}`}
            aria-expanded={showMore}
            aria-controls={moreId}
            onClick={() => setShowMore((v) => !v)}
          >
            <SlidersIcon />
            {showMore ? 'Hide more filters' : 'More filters'}
            {moreActive > 0 && <span className="count-badge">{moreActive} active</span>}
          </button>

          {showMore && (
            <div id={moreId} className="advanced">
              <div className="group">
                <h2 className="group-title">
                  <span className="dot dot-student" />
                  Student details
                </h2>
                <div className="grid">{CP_MORE.filter((k) => k !== 'assessment_id').map(dropdown)}</div>
              </div>
              <div className="group">
                <h2 className="group-title">
                  <span className="dot dot-date" />
                  Result details
                </h2>
                <div className="grid">
                  {dropdown('assessment_id')}
                  <NumberField label="Minimum score" value={filters.score_min} onChange={(v) => updateScalar('score_min', v)} />
                  <NumberField label="Maximum score" value={filters.score_max} onChange={(v) => updateScalar('score_max', v)} />
                  <DateField
                    label="Received from"
                    value={filters.receive_from}
                    max={filters.receive_to || undefined}
                    onChange={(v) => updateScalar('receive_from', v)}
                  />
                  <DateField
                    label="Received to"
                    value={filters.receive_to}
                    min={filters.receive_from || undefined}
                    onChange={(v) => updateScalar('receive_to', v)}
                  />
                  <DateField
                    label="Sent from"
                    value={filters.sent_from}
                    max={filters.sent_to || undefined}
                    onChange={(v) => updateScalar('sent_from', v)}
                  />
                  <DateField
                    label="Sent to"
                    value={filters.sent_to}
                    min={filters.sent_from || undefined}
                    onChange={(v) => updateScalar('sent_to', v)}
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="panel-actions">
          <div className="match" aria-live="polite">
            <span className={`match-dot${count === 0 ? ' is-zero' : ''}${counting ? ' is-busy' : ''}`} />
            <span className="match-text">{matchText}</span>
            {overCap && !counting && (
              <span className="match-note">The table shows up to {SCREEN_ROWS}; Export CSV includes all</span>
            )}
          </div>
          <div className="buttons">
            <button type="button" className="btn btn-ghost" onClick={clearAll} disabled={!hasFilters && !loaded}>
              Clear filters
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={showResults}
              disabled={searching || (count === 0 && !counting)}
            >
              {searching ? <SpinnerIcon /> : null}
              Show results
              {!searching && <ArrowIcon />}
            </button>
          </div>
        </div>
      </section>

      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      {stale && !searching && (
        <p className="stale-banner">
          Your filters have changed since these results were loaded. Click <strong>Show results</strong> to refresh.
        </p>
      )}

      {!loaded && !searching && (
        <div className="empty-state">
          <TableIcon className="empty-icon" />
          <h2>Choose your filters, then show the results</h2>
          <p>
            Nothing loads until you click <strong>Show results</strong>. The table shows at most {SCREEN_ROWS} rows,
            but <strong>Export CSV</strong> downloads every match.
          </p>
        </div>
      )}

      {!loaded && searching && (
        <div className="skeleton" aria-label="Loading results">
          {Array.from({ length: 7 }, (_, i) => (
            <div key={i} className="skeleton-row" />
          ))}
        </div>
      )}

      {loaded && results && (
        <section className="practical-section" aria-label="Capstone results table" aria-live="polite">
          <div className="section-head">
            <div>
              <h2>Results</h2>
              <p className="section-sub">
                {shownRows === 0
                  ? 'No results found for these filters.'
                  : capped
                    ? `Showing the first ${shownRows.toLocaleString('en-US')} of ${results.total.toLocaleString('en-US')} matching results${sort ? '' : ', newest first'}`
                    : `${plural(shownRows, 'result')}${sort ? '' : ', newest first'}`}
              </p>
            </div>
            <div className="results-tools">
              {(searching || sorting) && (
                <span className="refreshing">
                  <SpinnerIcon /> Updating…
                </span>
              )}
              <button
                type="button"
                className="btn btn-export"
                onClick={runExport}
                disabled={exporting !== null || shownRows === 0}
                title={`The table shows at most ${SCREEN_ROWS} results, but this downloads ALL matching results (up to ${EXPORT_MAX_ROWS.toLocaleString('en-US')} rows)`}
              >
                {exporting ? <SpinnerIcon /> : <DownloadIcon />}
                {exporting ??
                  (capped
                    ? `Export all ${Math.min(results.total, EXPORT_MAX_ROWS).toLocaleString('en-US')} results (CSV)`
                    : 'Export CSV')}
              </button>
            </div>
          </div>
          {capped && (
            <p className="cap-banner">
              The table shows only the first {SCREEN_ROWS} of {results.total.toLocaleString('en-US')} matching results.{' '}
              <strong>Export CSV</strong> downloads all of them
              {results.total > EXPORT_MAX_ROWS ? ` (up to ${EXPORT_MAX_ROWS.toLocaleString('en-US')} rows)` : ''}.
            </p>
          )}
          {shownRows > 0 && <CapstoneTable rows={results.rows} sort={sort} onSort={sortBy} busy={searching || sorting} />}
        </section>
      )}
    </div>
  )
}
