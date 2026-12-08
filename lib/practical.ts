// Everything about the practical results page: what can be filtered, the row
// shapes the database returns, and the sortable columns.

import type { SortDir } from './filters'

export type PrFacetKey =
  | 'batch'
  | 'task'
  | 'type'
  | 'class'
  | 'stage'
  | 'name'
  | 'iatc_id'
  | 'instructor_id'
  | 'assessment_id'
  | 'status'

export type PrScalarKey =
  | 'date_from'
  | 'date_to'
  | 'score_min'
  | 'score_max'
  | 'receive_from'
  | 'receive_to'
  | 'sent_from'
  | 'sent_to'

export type PrFilters = Record<PrFacetKey, string[]> & Record<PrScalarKey, string> & { separate: boolean }
export type PrPayload = Partial<Record<PrFacetKey, string[]>> &
  Partial<Record<PrScalarKey, string>> & { separate?: boolean }

export interface PrFacetConfig {
  key: PrFacetKey
  label: string
  placeholder: string
  unit?: 'batches' | 'results'
}

export const PR_FACETS: Record<PrFacetKey, PrFacetConfig> = {
  batch: { key: 'batch', label: 'Batch number', placeholder: 'All batches', unit: 'batches' },
  task: { key: 'task', label: 'Task', placeholder: 'All tasks' },
  type: { key: 'type', label: 'Batch type', placeholder: 'Regular and remedial', unit: 'batches' },
  class: { key: 'class', label: 'Class', placeholder: 'All classes', unit: 'batches' },
  stage: { key: 'stage', label: 'Current stage', placeholder: 'Any stage', unit: 'batches' },
  name: { key: 'name', label: 'Student name', placeholder: 'All students', unit: 'results' },
  iatc_id: { key: 'iatc_id', label: 'IATC ID', placeholder: 'All IATC IDs', unit: 'results' },
  instructor_id: { key: 'instructor_id', label: 'Instructor ID', placeholder: 'All instructors', unit: 'results' },
  assessment_id: { key: 'assessment_id', label: 'Assessed by', placeholder: 'Everyone', unit: 'results' },
  status: { key: 'status', label: 'Attendance status', placeholder: 'All statuses', unit: 'results' },
}

export const PR_FACET_KEYS = Object.keys(PR_FACETS) as PrFacetKey[]
export const PR_SCALAR_KEYS: PrScalarKey[] = [
  'date_from',
  'date_to',
  'score_min',
  'score_max',
  'receive_from',
  'receive_to',
  'sent_from',
  'sent_to',
]

// ---- Page layout ----------------------------------------------------------
/** Filters that narrow both sections (the main filters). */
export const PR_SHARED: PrFacetKey[] = ['batch', 'task', 'type', 'class']
/** Hidden behind "Section filters": the batch log only / the results only. */
export const PR_LOG_ONLY: PrFacetKey[] = ['stage']
export const PR_RESULT_ONLY: PrFacetKey[] = ['name', 'iatc_id', 'assessment_id', 'instructor_id', 'status']
export const PR_SECTION_KEYS: (PrFacetKey | PrScalarKey)[] = [
  ...PR_LOG_ONLY,
  ...PR_RESULT_ONLY,
  'score_min',
  'score_max',
  'receive_from',
  'receive_to',
  'sent_from',
  'sent_to',
]

// ---- Helpers --------------------------------------------------------------
export function emptyPrFilters(): PrFilters {
  const f = { separate: false } as PrFilters
  for (const k of PR_FACET_KEYS) f[k] = []
  for (const k of PR_SCALAR_KEYS) f[k] = ''
  return f
}

/** Drops empty filters; optionally leaves one dropdown out (its own). */
export function toPrPayload(f: PrFilters, skip?: PrFacetKey): PrPayload {
  const p: PrPayload = {}
  for (const k of PR_FACET_KEYS) {
    if (k !== skip && f[k].length > 0) p[k] = f[k]
  }
  for (const k of PR_SCALAR_KEYS) {
    const v = f[k].trim()
    if (v) p[k] = v
  }
  if (f.separate) p.separate = true
  return p
}

export function isPrActive(f: PrFilters, k: PrFacetKey | PrScalarKey): boolean {
  const v = f[k]
  return Array.isArray(v) ? v.length > 0 : v.trim() !== ''
}

/** True when the payload holds a real filter (the "separate" switch alone is not one). */
export function hasPrFilters(p: PrPayload): boolean {
  return Object.keys(p).some((k) => k !== 'separate')
}

export const STAGE_LABELS: Record<number, string> = {
  1: 'Delivered to assessment',
  2: 'Checked, rejected',
  3: 'Returned to practical dept.',
  4: 'Amended, back at assessment',
  5: 'Approved, sent to operations',
  6: 'Delivered to filing',
}

// ---- Data shapes returned by the database ---------------------------------
export interface PrCounts {
  results: number
  batches: number
}

export interface PrResultRow {
  id: string
  batch: string
  type: string | null
  task_date: string | null
  instructor_id: string | null
  iatc_id: number | null
  student_name: string | null
  student_class: string | null
  class: string | null
  stage: number | null
  score: number | null
  status: string | null
  task: string | null
  receive_date: string | null
  assessment_id: string | null
  sent_date: string | null
}

export interface PrLogRow {
  id: string
  batch: string
  stage: number | null
  date_time: string | null
  task: string | null
  type: string | null
  task_date: string | null
  class: string | null
}

export interface PrResultsResponse {
  total: number
  limit: number
  rows: PrResultRow[]
}

/** For the log, `total` counts batches (each batch lists all of its stage entries). */
export interface PrLogResponse {
  total: number
  limit: number
  rows: PrLogRow[]
}

// ---- Sorting --------------------------------------------------------------
export type PrResultSortKey =
  | 'task_date'
  | 'batch'
  | 'type'
  | 'task'
  | 'instructor'
  | 'iatc_id'
  | 'student'
  | 'student_class'
  | 'class'
  | 'stage'
  | 'score'
  | 'status'
  | 'receive_date'
  | 'assessment'
  | 'sent_date'

export type PrLogSortKey = 'batch' | 'task' | 'type' | 'class' | 'task_date' | 'stage' | 'date_time'

export interface PrSort<K extends string> {
  key: K
  dir: SortDir
}
