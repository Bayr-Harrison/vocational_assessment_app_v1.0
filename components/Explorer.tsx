'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import MultiSelect from './MultiSelect'
import ResultsTable from './ResultsTable'
import { ArrowIcon, DownloadIcon, SlidersIcon, SpinnerIcon, TableIcon } from './icons'
import { fetchCount, fetchExportPage, fetchOptions, fetchResults, messageOf } from '@/lib/api'
import { csvHeader, csvRows, downloadCsv } from '@/lib/csv'
import {
  CASCADE_KEYS,
  EXAM_MORE,
  EXPORT_MAX_ROWS,
  EXPORT_PAGE,
  FACETS,
  MORE_KEYS,
  STUDENT_MORE,
  STUDENT_PRIMARY,
  emptyFilters,
  isActive,
  toPayload,
} from '@/lib/filters'
import type { FacetKey, Filters, Payload, ScalarKey, SearchResponse, Sort, SortKey } from '@/lib/filters'
import { plural } from '@/lib/format'

const ROW_LIMIT = 200

export default function Explorer() {
  const [filters, setFilters] = useState<Filters>(emptyFilters)
  const [showMore, setShowMore] = useState(false)
  const [count, setCount] = useState<number | null>(null)
  const [counting, setCounting] = useState(true)
  const [results, setResults] = useState<SearchResponse | null>(null)
  const [resultsKey, setResultsKey] = useState('')
  const [resultsPayload, setResultsPayload] = useState<Payload>({})
  const [sort, setSort] = useState<Sort | null>(null)
  const [exporting, setExporting] = useState<string | null>(null)
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const filtersRef = useRef<Filters>(filters)
  filtersRef.current = filters
  const pruneToken = useRef(0)
  const countToken = useRef(0)
  const searchToken = useRef(0)
  const exportToken = useRef(0)
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const moreId = useId()

  const payload = useMemo(() => toPayload(filters), [filters])
  const key = JSON.stringify(payload)
  const hasFilters = Object.keys(payload).length > 0
  const moreActive = MORE_KEYS.filter((k) => isActive(filters, k)).length

  // ---- Live count of matching results -----------------------------------
  useEffect(() => {
    const id = ++countToken.current
    setCounting(true)
    const timer = setTimeout(async () => {
      try {
        const n = await fetchCount(payload)
        if (id !== countToken.current) return
        setCount(n)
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

  // ---- Keep selections consistent ---------------------------------------
  // After a dropdown gains a choice, re-check the other dropdowns' choices
  // against it and drop any that no longer fit.
  const prune = async (changed: FacetKey) => {
    const token = ++pruneToken.current
    try {
      let work = { ...filtersRef.current }
      const dropped: Partial<Record<FacetKey, string[]>> = {}
      for (const f of CASCADE_KEYS) {
        if (f === changed) continue
        const selected = work[f]
        if (selected.length === 0) continue
        const rows = await fetchOptions(f, '', toPayload(work), selected, 200)
        if (token !== pruneToken.current) return
        const valid = new Set(rows.map((r) => r.value))
        const kept = selected.filter((v) => valid.has(v))
        if (kept.length !== selected.length) {
          dropped[f] = selected.filter((v) => !valid.has(v))
          work = { ...work, [f]: kept }
        }
      }
      if (token !== pruneToken.current) return
      const keys = Object.keys(dropped) as FacetKey[]
      if (keys.length === 0) return
      const next: Filters = { ...filtersRef.current }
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
        flash(
          `Removed ${plural(removed, 'selection')} that no longer matched your other filters.`
        )
      }
    } catch {
      // Not critical: the count above reports any connection problem.
    }
  }

  const updateFacet = (facet: FacetKey, values: string[]) => {
    const before = filtersRef.current[facet]
    const next = { ...filtersRef.current, [facet]: values }
    filtersRef.current = next
    setFilters(next)
    if (MORE_KEYS.includes(facet)) setShowMore(true)
    // A change tightens the search when this dropdown goes from "anything" to
    // some choices, or when one of several choices is removed. Adding a choice
    // to an existing list, or clearing the list, only widens it.
    const tightened = values.length > 0 && (before.length === 0 || before.some((v) => !values.includes(v)))
    if (tightened && FACETS[facet].cascades) void prune(facet)
  }

  const updateScalar = (field: ScalarKey, value: string) => {
    const next = { ...filtersRef.current, [field]: value }
    filtersRef.current = next
    setFilters(next)
  }

  // ---- Buttons ----------------------------------------------------------
  const showResults = async () => {
    const id = ++searchToken.current
    const forKey = key
    setSearching(true)
    setError(null)
    try {
      const res = await fetchResults(payload, sort)
      if (id !== searchToken.current) return
      setResults(res)
      setResultsKey(forKey)
      setResultsPayload(payload)
    } catch (e) {
      if (id === searchToken.current) setError(messageOf(e))
    } finally {
      if (id === searchToken.current) setSearching(false)
    }
  }

  // Clicking a header: first click sorts ascending, the next click reverses it.
  // The sort is applied by the database across ALL matches (not just the 200
  // shown), using the filters the current results were loaded with.
  const onSort = async (k: SortKey) => {
    const cur: Sort = sort ?? { key: 'date', dir: 'desc' }
    const next: Sort = { key: k, dir: cur.key === k ? (cur.dir === 'asc' ? 'desc' : 'asc') : 'asc' }
    const id = ++searchToken.current
    setSort(next)
    setSearching(true)
    setError(null)
    try {
      const res = await fetchResults(resultsPayload, next)
      if (id !== searchToken.current) return
      setResults(res)
    } catch (e) {
      if (id === searchToken.current) setError(messageOf(e))
    } finally {
      if (id === searchToken.current) setSearching(false)
    }
  }

  // Export every row matching the filters the results were loaded with
  // (up to EXPORT_MAX_ROWS), in the current sort order, as a CSV download.
  const exportCsv = async () => {
    if (!results || exporting) return
    const id = ++exportToken.current
    const total = Math.min(results.total, EXPORT_MAX_ROWS)
    setError(null)
    setExporting('Preparing…')
    try {
      const parts: string[] = [csvHeader()]
      if (results.rows.length >= results.total) {
        parts.push(csvRows(results.rows))
      } else {
        for (let offset = 0; offset < total; offset += EXPORT_PAGE) {
          const page = await fetchExportPage(resultsPayload, sort, offset, Math.min(EXPORT_PAGE, total - offset))
          if (id !== exportToken.current) return
          parts.push(csvRows(page))
          setExporting(`Exporting ${Math.min(offset + page.length, total).toLocaleString('en-US')} of ${total.toLocaleString('en-US')}…`)
          if (page.length === 0) break
        }
      }
      if (id !== exportToken.current) return
      const stamp = new Date().toISOString().slice(0, 10)
      downloadCsv(parts, `exam-results-${stamp}.csv`)
      if (results.total > EXPORT_MAX_ROWS) {
        flash(`Exported the first ${EXPORT_MAX_ROWS.toLocaleString('en-US')} of ${results.total.toLocaleString('en-US')} matching results. Add filters to export the rest.`)
      }
    } catch (e) {
      if (id === exportToken.current) setError(messageOf(e))
    } finally {
      if (id === exportToken.current) setExporting(null)
    }
  }

  const clearAll = () => {
    const fresh = emptyFilters()
    filtersRef.current = fresh
    pruneToken.current++
    searchToken.current++
    exportToken.current++
    setExporting(null)
    setSort(null)
    setFilters(fresh)
    setResults(null)
    setResultsKey('')
    setResultsPayload({})
    setSearching(false)
    setError(null)
    setNotice(null)
  }

  // ---- Pieces -----------------------------------------------------------
  const dropdown = (k: FacetKey) => (
    <MultiSelect
      key={k}
      config={FACETS[k]}
      selected={filters[k]}
      context={FACETS[k].cascades ? toPayload(filters, k) : {}}
      onChange={(values) => updateFacet(k, values)}
    />
  )

  const stale = results !== null && resultsKey !== key
  const overCap = count !== null && count > ROW_LIMIT

  let matchText: string
  if (count === null || counting) matchText = 'Counting results…'
  else if (count === 0) matchText = 'No results match these filters'
  else matchText = `${count.toLocaleString('en-US')} ${hasFilters ? 'matching results' : 'results in total'}`

  return (
    <div className="explorer">
      <section className="panel" aria-label="Filters">
        <div className="panel-body">
          <div className="group">
            <h2 className="group-title">
              <span className="dot dot-student" />
              Student
            </h2>
            <div className="grid">{STUDENT_PRIMARY.map(dropdown)}</div>
          </div>

          <div className="group">
            <h2 className="group-title">
              <span className="dot dot-exam" />
              Exam &amp; result
            </h2>
            <div className="grid">
              {dropdown('exam')}
              {dropdown('result')}
              {dropdown('attempt_index')}
              {dropdown('score_index')}
            </div>
          </div>

          <div className="group">
            <h2 className="group-title">
              <span className="dot dot-date" />
              Date &amp; score
            </h2>
            <div className="grid">
              <DateField
                label="From date"
                value={filters.date_from}
                max={filters.date_to || undefined}
                onChange={(v) => updateScalar('date_from', v)}
              />
              <DateField
                label="To date"
                value={filters.date_to}
                min={filters.date_from || undefined}
                onChange={(v) => updateScalar('date_to', v)}
              />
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
            {showMore ? 'Fewer filters' : 'More filters'}
            {moreActive > 0 && <span className="count-badge">{moreActive} active</span>}
          </button>

          {showMore && (
            <div id={moreId} className="more">
              <div className="group">
                <h2 className="group-title">
                  <span className="dot dot-student" />
                  Student details
                </h2>
                <div className="grid">{STUDENT_MORE.map(dropdown)}</div>
              </div>
              <div className="group">
                <h2 className="group-title">
                  <span className="dot dot-exam" />
                  Exam details
                </h2>
                <div className="grid">{EXAM_MORE.map(dropdown)}</div>
              </div>
            </div>
          )}
        </div>

        <div className="panel-actions">
          <div className="match" aria-live="polite">
            <span className={`match-dot${count === 0 ? ' is-zero' : ''}${counting ? ' is-busy' : ''}`} />
            <span className="match-text">{matchText}</span>
            {overCap && !counting && (
              <span className="match-note">Only the {ROW_LIMIT} most recent are listed</span>
            )}
          </div>
          <div className="buttons">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={clearAll}
              disabled={!hasFilters && results === null}
            >
              Clear filters
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={showResults}
              disabled={searching || count === 0}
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

      <section className="results-area" aria-live="polite">
        {results === null && !searching && (
          <div className="empty-state">
            <TableIcon className="empty-icon" />
            <h2>Choose your filters, then show the results</h2>
            <p>
              Results stay hidden until you click <strong>Show results</strong>, and at most {ROW_LIMIT} rows
              are shown on screen (the CSV export can include more). With no filters selected you will see the {ROW_LIMIT} most recent.
            </p>
          </div>
        )}

        {results === null && searching && (
          <div className="skeleton" aria-label="Loading results">
            {Array.from({ length: 7 }, (_, i) => (
              <div key={i} className="skeleton-row" />
            ))}
          </div>
        )}

        {results !== null && (
          <>
            <div className="results-head">
              <div>
                <h2>Results</h2>
                <p className="muted">
                  {results.rows.length === 0
                    ? 'No results found for these filters.'
                    : results.total > results.rows.length
                      ? `Showing the first ${results.rows.length} of ${results.total.toLocaleString('en-US')} matching results${sort ? '' : ', most recent first'}`
                      : `Showing all ${plural(results.rows.length, 'result')}${sort ? '' : ', most recent first'}`}
                </p>
              </div>
              <div className="results-tools">
                {searching && (
                  <span className="refreshing">
                    <SpinnerIcon /> Updating…
                  </span>
                )}
                <button
                  type="button"
                  className="btn btn-export"
                  onClick={exportCsv}
                  disabled={exporting !== null || results.rows.length === 0}
                  title={`Download all matching results as a CSV file (up to ${EXPORT_MAX_ROWS.toLocaleString('en-US')} rows)`}
                >
                  {exporting ? <SpinnerIcon /> : <DownloadIcon />}
                  {exporting ?? `Export CSV${results.total > results.rows.length ? ` (${Math.min(results.total, EXPORT_MAX_ROWS).toLocaleString('en-US')} rows)` : ''}`}
                </button>
              </div>
            </div>

            {results.total > results.rows.length && (
              <p className="cap-banner">
                There are more matches than can be listed. Add or tighten filters to narrow the list down to
                what you need.
              </p>
            )}
            {stale && !searching && (
              <p className="stale-banner">
                Your filters have changed since these results were loaded. Click <strong>Show results</strong>{' '}
                to refresh.
              </p>
            )}

            {results.rows.length > 0 && <ResultsTable rows={results.rows} sort={sort} onSort={onSort} busy={searching} />}
          </>
        )}
      </section>
    </div>
  )
}

function DateField({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string
  value: string
  min?: string
  max?: string
  onChange: (v: string) => void
}) {
  const id = useId()
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="control control-input"
        type="date"
        value={value}
        min={min}
        max={max}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  )
}

function NumberField({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (v: string) => void
}) {
  const id = useId()
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="control control-input"
        type="number"
        inputMode="numeric"
        min={0}
        max={100}
        step={1}
        placeholder="0–100"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  )
}
