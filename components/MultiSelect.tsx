'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import { fetchOptions, messageOf } from '@/lib/api'
import type { FacetKey, OptionRow, Payload } from '@/lib/filters'
import { plural } from '@/lib/format'
import { CheckIcon, ChevronIcon, CloseIcon, SearchIcon } from './icons'

/** What a dropdown needs to know about itself (theory and practical pages share this). */
export interface DropdownConfig {
  key: string
  label: string
  placeholder: string
  unit?: 'students' | 'exams' | 'results' | 'batches'
}

/** Loads the options for one dropdown from the database. */
export type OptionLoader = (
  facet: string,
  search: string,
  context: object,
  values: string[] | null,
  limit: number
) => Promise<OptionRow[]>

interface Props {
  config: DropdownConfig
  selected: string[]
  /** The OTHER active filters. The options shown are limited to what fits them. */
  context: object
  onChange: (values: string[]) => void
  /** Defaults to the theory page's options. */
  load?: OptionLoader
}

interface Row {
  value: string
  hint: string | null
  n: number | null
}

const POPOVER_WIDTH = 340

const defaultLoader: OptionLoader = (facet, search, context, values, limit) =>
  fetchOptions(facet as FacetKey, search, context as Payload, values, limit)

/** A searchable dropdown where several values can be ticked. Options load from the database as you type. */
export default function MultiSelect({ config, selected, context, onChange, load }: Props) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [items, setItems] = useState<OptionRow[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [active, setActive] = useState(0)
  const [alignRight, setAlignRight] = useState(false)

  const wrapRef = useRef<HTMLDivElement>(null)
  const controlRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const hints = useRef<Map<string, string>>(new Map())
  const keyboardMove = useRef(false)

  const uid = useId()
  const listId = `${uid}-list`
  const labelId = `${uid}-label`
  const contextKey = JSON.stringify(context)

  // Load options whenever the popover opens, the search text changes,
  // or one of the other filters changes.
  useEffect(() => {
    if (!open) return
    let cancelled = false
    setLoading(true)
    setLoadError(null)
    const timer = setTimeout(
      async () => {
        try {
          const rows = await (load ?? defaultLoader)(config.key, search, context, null, 50)
          if (cancelled) return
          for (const r of rows) if (r.hint) hints.current.set(r.value, r.hint)
          setItems(rows)
          setTotal(rows.length > 0 ? Number(rows[0].total) : 0)
          setActive(0)
          setLoading(false)
        } catch (e) {
          if (cancelled) return
          setLoadError(messageOf(e))
          setLoading(false)
        }
      },
      search ? 250 : 0
    )
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, search, contextKey, config.key])

  // Close when clicking elsewhere.
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  // Put the cursor in the search box when opening.
  useEffect(() => {
    if (open) searchRef.current?.focus()
  }, [open])

  // Keep the highlighted row visible when moving with the keyboard.
  useEffect(() => {
    if (!open || !keyboardMove.current) return
    keyboardMove.current = false
    const el = listRef.current?.querySelector('[data-active="true"]')
    if (el) (el as HTMLElement).scrollIntoView({ block: 'nearest' })
  }, [active, open])

  // Ticked values first (when not searching), then the options from the database.
  const rows: Row[] = useMemo(() => {
    const picked = new Set(selected)
    const top: Row[] = search
      ? []
      : selected.map((v) => ({ value: v, hint: hints.current.get(v) ?? null, n: null }))
    const rest: Row[] = items
      .filter((it) => (search ? true : !picked.has(it.value)))
      .map((it) => ({ value: it.value, hint: it.hint, n: it.n }))
    return [...top, ...rest]
  }, [items, selected, search])
  const pickedAtTop = search ? 0 : selected.length

  const openPopover = () => {
    const el = wrapRef.current
    if (el) {
      const r = el.getBoundingClientRect()
      setAlignRight(r.left + POPOVER_WIDTH > window.innerWidth - 12 && r.right - POPOVER_WIDTH > 8)
    }
    // Start clean so options from an earlier search never flash up.
    setSearch('')
    setActive(0)
    setItems([])
    setTotal(0)
    setLoadError(null)
    setLoading(true)
    setOpen(true)
  }

  const closePopover = (refocus = false) => {
    setOpen(false)
    if (refocus) controlRef.current?.focus()
  }

  const toggleValue = (v: string) => {
    onChange(selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v])
  }

  const onControlKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
      e.preventDefault()
      if (open) closePopover()
      else openPopover()
    } else if (e.key === 'Escape' && open) {
      closePopover()
    }
  }

  const onSearchKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      keyboardMove.current = true
      setActive((a) => Math.min(a + 1, Math.max(rows.length - 1, 0)))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      keyboardMove.current = true
      setActive((a) => Math.max(a - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const r = rows[active]
      if (r) toggleValue(r.value)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      closePopover(true)
    } else if (e.key === 'Tab') {
      setOpen(false)
    }
  }

  let status: string
  if (loadError) status = loadError
  else if (loading && items.length === 0) status = 'Loading…'
  else if (items.length === 0) status = 'No matching options'
  else if (total > items.length)
    status = `Showing ${items.length} of ${total.toLocaleString('en-US')} — type to narrow`
  else status = plural(total, 'option')

  return (
    <div className={`field${open ? ' is-open' : ''}`} ref={wrapRef}>
      <div className="field-label" id={labelId}>
        {config.label}
      </div>

      <div
        ref={controlRef}
        className="control"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-labelledby={labelId}
        tabIndex={0}
        onClick={() => (open ? closePopover() : openPopover())}
        onKeyDown={onControlKey}
      >
        <div className="control-value">
          {selected.length === 0 ? (
            <span className="placeholder">{config.placeholder}</span>
          ) : (
            <>
              <span className="chip" title={selected.join(', ')}>
                {selected[0]}
              </span>
              {selected.length > 1 && <span className="chip-more">+{selected.length - 1}</span>}
            </>
          )}
        </div>
        {selected.length > 0 && (
          <button
            type="button"
            className="clear-x"
            aria-label={`Clear ${config.label}`}
            onClick={(e) => {
              e.stopPropagation()
              onChange([])
            }}
          >
            <CloseIcon />
          </button>
        )}
        <ChevronIcon className="chevron" />
      </div>

      {open && (
        <div className={`popover${alignRight ? ' align-right' : ''}`}>
          <div className="popover-search">
            <SearchIcon className="popover-search-icon" />
            <input
              ref={searchRef}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={onSearchKey}
              placeholder={`Search ${config.label.toLowerCase()}…`}
              aria-label={`Search ${config.label}`}
              autoComplete="off"
              spellCheck={false}
            />
          </div>
          <div className={`popover-bar${loading ? ' is-loading' : ''}`} />

          <ul className="options" role="listbox" aria-multiselectable="true" id={listId} ref={listRef}>
            {rows.map((r, i) => {
              const checked = selected.includes(r.value)
              return (
                <li
                  key={`${i}-${r.value}`}
                  role="option"
                  aria-selected={checked}
                  data-active={i === active ? 'true' : 'false'}
                  className={`option${checked ? ' is-checked' : ''}${
                    i === pickedAtTop && pickedAtTop > 0 ? ' after-picked' : ''
                  }`}
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => toggleValue(r.value)}
                >
                  <span className="check">{checked && <CheckIcon />}</span>
                  <span className="option-text">
                    <span className="option-label">{r.value}</span>
                    {r.hint && <span className="option-hint">{r.hint}</span>}
                  </span>
                  {config.unit && r.n !== null && (
                    <span className="option-count">{plural(r.n, config.unit.slice(0, -1), config.unit)}</span>
                  )}
                </li>
              )
            })}
          </ul>

          <div className={`popover-foot${loadError ? ' is-error' : ''}`}>
            <span>{status}</span>
            {selected.length > 0 && (
              <button type="button" className="link" onClick={() => onChange([])}>
                Clear
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
