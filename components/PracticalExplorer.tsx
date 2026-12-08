'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import BatchLogTable from './BatchLogTable'
import { DateField, NumberField } from './Fields'
import MultiSelect from './MultiSelect'
import type { OptionLoader } from './MultiSelect'
import PracticalResultsTable from './PracticalResultsTable'
import { ArrowIcon, DownloadIcon, SlidersIcon, SpinnerIcon, TableIcon } from './icons'
import {
  fetchPrCount,
  fetchPrLog,
  fetchPrLogExport,
  fetchPrOptions,
  fetchPrResults,
  fetchPrResultsExport,
  messageOf,
} from '@/lib/api'
import { prLogCsv, prResultsCsv } from '@/lib/csv'
import { exportPaged } from '@/lib/exportCsv'
import { EXPORT_MAX_ROWS, SCREEN_ROWS } from '@/lib/filters'
import { plural } from '@/lib/format'
import {
  PR_FACETS,
  PR_FACET_KEYS,
  PR_LOG_ONLY,
  PR_RESULT_ONLY,
  PR_SECTION_KEYS,
  PR_SHARED,
  emptyPrFilters,
  hasPrFilters,
  isPrActive,
  toPrPayload,
} from '@/lib/practical'
import type {
  PrCounts,
  PrFacetKey,
  PrFilters,
  PrLogResponse,
  PrLogSortKey,
  PrPayload,
  PrResultSortKey,
  PrResultsResponse,
  PrScalarKey,
  PrSort,
} from '@/lib/practical'

const loadOptions: OptionLoader = (facet, search, context, values, limit) =>
  fetchPrOptions(facet, search, context as PrPayload, values, limit)

type Section = 'log' | 'results'

export default function PracticalExplorer() {
  const [filters, setFilters] = useState<PrFilters>(emptyPrFilters)
  const [showSection, setShowSection] = useState(false)
  const [counts, setCounts] = useState<PrCounts | null>(null)
  const [counting, setCounting] = useState(true)
  const [log, setLog] = useState<PrLogResponse | null>(null)
  const [results, setResults] = useState<PrResultsResponse | null>(null)
  const [loadedKey, setLoadedKey] = useState('')
  const [loadedPayload, setLoadedPayload] = useState<PrPayload>({})
  const [logSort, setLogSort] = useState<PrSort<PrLogSortKey> | null>(null)
  const [resSort, setResSort] = useState<PrSort<PrResultSortKey> | null>(null)
  const [searching, setSearching] = useState(false)
  const [logBusy, setLogBusy] = useState(false)
  const [resBusy, setResBusy] = useState(false)
  const [exporting, setExporting] = useState<Record<Section, string | null>>({ log: null, results: null })
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const filtersRef = useRef<PrFilters>(filters)
  filtersRef.current = filters
  const pruneToken = useRef(0)
  const countToken = useRef(0)
  const searchToken = useRef(0)
  const logToken = useRef(0)
  const resToken = useRef(0)
  const exportToken = useRef<Record<Section, number>>({ log: 0, results: 0 })
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const sectionId = useId()
  const sepId = useId()

  const payload = useMemo(() => toPrPayload(filters), [filters])
  const key = JSON.stringify(payload)
  const hasFilters = hasPrFilters(payload)
  const sectionActive = PR_SECTION_KEYS.filter((k) => isPrActive(filters, k)).length

  // ---- Live count of what matches ------------------------------------------
  useEffect(() => {
    const id = ++countToken.current
    setCounting(true)
    const timer = setTimeout(async () => {
      try {
        const c = await fetchPrCount(payload)
        if (id !== countToken.current) return
        setCounts(c)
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

  // ---- Keep selections consistent --------------------------------------------
  // After a filter tightens the search, re-check the other dropdowns' choices
  // against it and drop any that no longer fit.
  const prune = async (changed: PrFacetKey | null) => {
    const token = ++pruneToken.current
    try {
      let work = { ...filtersRef.current }
      const dropped: Partial<Record<PrFacetKey, string[]>> = {}
      for (const f of PR_FACET_KEYS) {
        if (f === changed) continue
        const selected = work[f]
        if (selected.length === 0) continue
        const rows = await fetchPrOptions(f, '', toPrPayload(work), selected, 200)
        if (token !== pruneToken.current) return
        const valid = new Set(rows.map((r) => r.value))
        const kept = selected.filter((v) => valid.has(v))
        if (kept.length !== selected.length) {
          dropped[f] = selected.filter((v) => !valid.has(v))
          work = { ...work, [f]: kept }
        }
      }
      if (token !== pruneToken.current) return
      const keys = Object.keys(dropped) as PrFacetKey[]
      if (keys.length === 0) return
      const next: PrFilters = { ...filtersRef.current }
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

  const updateFacet = (facet: PrFacetKey, values: string[]) => {
    const before = filtersRef.current[facet]
    const next = { ...filtersRef.current, [facet]: values }
    filtersRef.current = next
    setFilters(next)
    const tightened = values.length > 0 && (before.length === 0 || before.some((v) => !values.includes(v)))
    if (tightened) void prune(facet)
  }

  const updateScalar = (field: PrScalarKey, value: string) => {
    const next = { ...filtersRef.current, [field]: value }
    filtersRef.current = next
    setFilters(next)
  }

  const setSeparate = (separate: boolean) => {
    const next = { ...filtersRef.current, separate }
    filtersRef.current = next
    setFilters(next)
    // Linking the sections can tighten what is allowed, so re-check the choices.
    if (!separate) void prune(null)
  }

  // ---- Buttons -------------------------------------------------------------
  const showResults = async () => {
    const id = ++searchToken.current
    ++logToken.current
    ++resToken.current
    const forKey = key
    const forPayload = payload
    setSearching(true)
    setError(null)
    try {
      const [l, r] = await Promise.all([fetchPrLog(forPayload, logSort), fetchPrResults(forPayload, resSort)])
      if (id !== searchToken.current) return
      setLog(l)
      setResults(r)
      setLoadedKey(forKey)
      setLoadedPayload(forPayload)
    } catch (e) {
      if (id === searchToken.current) setError(messageOf(e))
    } finally {
      if (id === searchToken.current) setSearching(false)
    }
  }

  // Clicking a header: first click ascending, next click descending. Each section sorts
  // on its own, in the database, across ALL matches, using the filters it was loaded with.
  const sortLog = async (k: PrLogSortKey) => {
    const cur: PrSort<PrLogSortKey> = logSort ?? { key: 'task_date', dir: 'desc' }
    const next: PrSort<PrLogSortKey> = { key: k, dir: cur.key === k ? (cur.dir === 'asc' ? 'desc' : 'asc') : 'asc' }
    const id = ++logToken.current
    setLogSort(next)
    setLogBusy(true)
    setError(null)
    try {
      const l = await fetchPrLog(loadedPayload, next)
      if (id === logToken.current) setLog(l)
    } catch (e) {
      if (id === logToken.current) setError(messageOf(e))
    } finally {
      if (id === logToken.current) setLogBusy(false)
    }
  }

  const sortResults = async (k: PrResultSortKey) => {
    const cur: PrSort<PrResultSortKey> = resSort ?? { key: 'task_date', dir: 'desc' }
    const next: PrSort<PrResultSortKey> = { key: k, dir: cur.key === k ? (cur.dir === 'asc' ? 'desc' : 'asc') : 'asc' }
    const id = ++resToken.current
    setResSort(next)
    setResBusy(true)
    setError(null)
    try {
      const r = await fetchPrResults(loadedPayload, next)
      if (id === resToken.current) setResults(r)
    } catch (e) {
      if (id === resToken.current) setError(messageOf(e))
    } finally {
      if (id === resToken.current) setResBusy(false)
    }
  }

  const runExport = async (section: Section) => {
    if (exporting[section]) return
    const id = ++exportToken.current[section]
    const cancelled = () => id !== exportToken.current[section]
    const stamp = new Date().toISOString().slice(0, 10)
    const setBusy = (text: string | null) => setExporting((e) => ({ ...e, [section]: text }))
    setError(null)
    setBusy('Preparing…')
    const progress = (n: number) => setBusy(`Exporting ${n.toLocaleString('en-US')} rows…`)
    try {
      let n: number | null
      if (section === 'log') {
        if (!log) return
        n = await exportPaged({
          loaded: log.rows,
          complete: log.total <= log.limit,
          fetchPage: (o, l) => fetchPrLogExport(loadedPayload, logSort, o, l),
          csv: prLogCsv,
          filename: `batch-log-${stamp}.csv`,
          onProgress: progress,
          isCancelled: cancelled,
        })
      } else {
        if (!results) return
        n = await exportPaged({
          loaded: results.rows,
          complete: results.rows.length >= results.total,
          fetchPage: (o, l) => fetchPrResultsExport(loadedPayload, resSort, o, l),
          csv: prResultsCsv,
          filename: `practical-results-${stamp}.csv`,
          onProgress: progress,
          isCancelled: cancelled,
        })
      }
      if (n !== null && n >= EXPORT_MAX_ROWS) {
        flash(
          `The export stopped at the ${EXPORT_MAX_ROWS.toLocaleString('en-US')}-row limit. Add filters to export the rest.`
        )
      }
    } catch (e) {
      if (!cancelled()) setError(messageOf(e))
    } finally {
      if (!cancelled()) setBusy(null)
    }
  }

  const clearAll = () => {
    const fresh = emptyPrFilters()
    filtersRef.current = fresh
    pruneToken.current++
    searchToken.current++
    logToken.current++
    resToken.current++
    exportToken.current = { log: exportToken.current.log + 1, results: exportToken.current.results + 1 }
    setExporting({ log: null, results: null })
    setLogSort(null)
    setResSort(null)
    setFilters(fresh)
    setLog(null)
    setResults(null)
    setLoadedKey('')
    setLoadedPayload({})
    setSearching(false)
    setLogBusy(false)
    setResBusy(false)
    setError(null)
    setNotice(null)
  }

  // ---- Pieces --------------------------------------------------------------
  const dropdown = (k: PrFacetKey) => (
    <MultiSelect
      key={k}
      config={PR_FACETS[k]}
      selected={filters[k]}
      context={toPrPayload(filters, k)}
      onChange={(values) => updateFacet(k, values)}
      load={loadOptions}
    />
  )

  const stale = (log !== null || results !== null) && loadedKey !== key
  const loaded = log !== null || results !== null
  const overCap = counts !== null && (counts.results > SCREEN_ROWS || counts.batches > SCREEN_ROWS)

  let matchText: string
  if (counts === null || counting) matchText = 'Counting…'
  else if (counts.batches === 0 && counts.results === 0) matchText = 'Nothing matches these filters'
  else {
    matchText = `${plural(counts.batches, 'batch', 'batches')} · ${plural(counts.results, 'result')}${
      hasFilters ? ' match' : ' in total'
    }`
  }

  const logBatches = log ? new Set(log.rows.map((r) => r.batch)).size : 0

  return (
    <div className="explorer">
      <section className="panel" aria-label="Filters">
        <div className="panel-body">
          <div className="group">
            <h2 className="group-title">
              <span className="dot dot-exam" />
              Batch &amp; task
            </h2>
            <div className="grid">
              {PR_SHARED.map(dropdown)}
              <DateField
                label="Task date from"
                value={filters.date_from}
                max={filters.date_to || undefined}
                onChange={(v) => updateScalar('date_from', v)}
              />
              <DateField
                label="Task date to"
                value={filters.date_to}
                min={filters.date_from || undefined}
                onChange={(v) => updateScalar('date_to', v)}
              />
            </div>
          </div>

          <button
            type="button"
            className={`more-toggle${showSection ? ' is-open' : ''}`}
            aria-expanded={showSection}
            aria-controls={sectionId}
            onClick={() => setShowSection((v) => !v)}
          >
            <SlidersIcon />
            {showSection ? 'Hide section filters' : 'Section filters'}
            {sectionActive > 0 && <span className="count-badge">{sectionActive} active</span>}
          </button>

          {showSection && (
            <div id={sectionId} className="advanced">
              <div>
                <label className="sep-toggle" htmlFor={sepId}>
                  <input
                    id={sepId}
                    type="checkbox"
                    checked={filters.separate}
                    onChange={(e) => setSeparate(e.target.checked)}
                  />
                  Filter each section separately
                </label>
                <p className="scoped-note">
                  {filters.separate
                    ? 'On: the batch log filter changes only the log, and the results filters change only the results.'
                    : 'Off (recommended): a results filter, such as a student, also narrows the batch log to that student’s batches, and a stage filter also narrows the results.'}
                </p>
              </div>

              <div className="group">
                <h2 className="group-title">
                  <span className="dot dot-student" />
                  Batch log only
                </h2>
                <div className="grid">{PR_LOG_ONLY.map(dropdown)}</div>
              </div>

              <div className="group">
                <h2 className="group-title">
                  <span className="dot dot-date" />
                  Results only
                </h2>
                <div className="grid">
                  {PR_RESULT_ONLY.map(dropdown)}
                  <NumberField
                    label="Minimum score"
                    value={filters.score_min}
                    onChange={(v) => updateScalar('score_min', v)}
                  />
                  <NumberField
                    label="Maximum score"
                    value={filters.score_max}
                    onChange={(v) => updateScalar('score_max', v)}
                  />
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
            <span
              className={`match-dot${counts && counts.batches === 0 && counts.results === 0 ? ' is-zero' : ''}${
                counting ? ' is-busy' : ''
              }`}
            />
            <span className="match-text">{matchText}</span>
            {overCap && !counting && (
              <span className="match-note">
                Each table shows up to {SCREEN_ROWS}; Export CSV includes all
              </span>
            )}
          </div>
          <div className="buttons">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={clearAll}
              disabled={!hasFilters && !loaded && !filters.separate}
            >
              Clear filters
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={showResults}
              disabled={searching || (counts !== null && !counting && counts.batches === 0 && counts.results === 0)}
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
          Your filters have changed since these results were loaded. Click <strong>Show results</strong> to
          refresh.
        </p>
      )}

      {!loaded && !searching && (
        <div className="empty-state">
          <TableIcon className="empty-icon" />
          <h2>Choose your filters, then show the results</h2>
          <p>
            Nothing loads until you click <strong>Show results</strong>. You get the batch log on top and the
            validated results below. Each table shows at most {SCREEN_ROWS} rows, but{' '}
            <strong>Export CSV</strong> downloads every match.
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

      {loaded && (
        <div className="practical-sections" aria-live="polite">
          <section className="practical-section" aria-label="Batch log">
            <div className="section-head">
              <div>
                <h2>Batch log</h2>
                <p className="section-sub">
                  {!log || log.rows.length === 0
                    ? 'No batches found for these filters.'
                    : log.total > logBatches
                      ? `Showing the first ${logBatches.toLocaleString('en-US')} of ${log.total.toLocaleString('en-US')} batches. Each batch lists its stages, oldest first.`
                      : `${plural(logBatches, 'batch', 'batches')}. Each batch lists its stages, oldest first.`}
                </p>
              </div>
              <div className="results-tools">
                {(searching || logBusy) && (
                  <span className="refreshing">
                    <SpinnerIcon /> Updating…
                  </span>
                )}
                <button
                  type="button"
                  className="btn btn-export"
                  onClick={() => runExport('log')}
                  disabled={exporting.log !== null || !log || log.rows.length === 0}
                  title={`The table shows at most ${SCREEN_ROWS} batches, but this downloads the log for ALL matching batches (up to ${EXPORT_MAX_ROWS.toLocaleString('en-US')} rows)`}
                >
                  {exporting.log ? <SpinnerIcon /> : <DownloadIcon />}
                  {exporting.log ?? (log && log.total > logBatches ? `Export all ${log.total.toLocaleString('en-US')} batches (CSV)` : 'Export log CSV')}
                </button>
              </div>
            </div>
            {log && log.total > logBatches && (
              <p className="cap-banner">
                The table shows only the first {SCREEN_ROWS} of {log.total.toLocaleString('en-US')} matching
                batches. <strong>Export CSV</strong> downloads the log for all of them.
              </p>
            )}
            {log && log.rows.length > 0 && (
              <BatchLogTable rows={log.rows} sort={logSort} onSort={sortLog} busy={searching || logBusy} />
            )}
          </section>

          <section className="practical-section" aria-label="Practical task results">
            <div className="section-head">
              <div>
                <h2>Results</h2>
                <p className="section-sub">
                  {!results || results.rows.length === 0
                    ? 'No validated results for these filters. Batches that have not been sent to operations yet only appear in the batch log.'
                    : results.total > results.rows.length
                      ? `Showing the first ${results.rows.length.toLocaleString('en-US')} of ${results.total.toLocaleString('en-US')} matching results${resSort ? '' : ', newest task date first'}`
                      : `${plural(results.rows.length, 'result')}${resSort ? '' : ', newest task date first'}`}
                </p>
              </div>
              <div className="results-tools">
                {(searching || resBusy) && (
                  <span className="refreshing">
                    <SpinnerIcon /> Updating…
                  </span>
                )}
                <button
                  type="button"
                  className="btn btn-export"
                  onClick={() => runExport('results')}
                  disabled={exporting.results !== null || !results || results.rows.length === 0}
                  title={`The table shows at most ${SCREEN_ROWS} results, but this downloads ALL matching results (up to ${EXPORT_MAX_ROWS.toLocaleString('en-US')} rows)`}
                >
                  {exporting.results ? <SpinnerIcon /> : <DownloadIcon />}
                  {exporting.results ??
                    (results && results.total > results.rows.length
                      ? `Export all ${Math.min(results.total, EXPORT_MAX_ROWS).toLocaleString('en-US')} results (CSV)`
                      : 'Export results CSV')}
                </button>
              </div>
            </div>
            {results && results.total > results.rows.length && (
              <p className="cap-banner">
                The table shows only the first {SCREEN_ROWS} of {results.total.toLocaleString('en-US')} matching
                results. <strong>Export CSV</strong> downloads all of them
                {results.total > EXPORT_MAX_ROWS ? ` (up to ${EXPORT_MAX_ROWS.toLocaleString('en-US')} rows)` : ''}.
              </p>
            )}
            {results && results.rows.length > 0 && (
              <PracticalResultsTable
                rows={results.rows}
                sort={resSort}
                onSort={sortResults}
                busy={searching || resBusy}
              />
            )}
          </section>
        </div>
      )}
    </div>
  )
}
