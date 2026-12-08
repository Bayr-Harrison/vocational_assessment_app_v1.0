// Everything about *what can be filtered* lives here, so adding a new
// filter later means: add it to the SQL functions, then add a line below.

export type FacetKey =
  | 'name'
  | 'iatc_id'
  | 'nat_id'
  | 'class'
  | 'student_curriculum'
  | 'specialization'
  | 'program'
  | 'status'
  | 'exam'
  | 'module'
  | 'exam_curriculum'
  | 'qualification'
  | 'result'
  | 'type'
  | 'attempt_index'
  | 'score_index'

export type ScalarKey = 'date_from' | 'date_to' | 'score_min' | 'score_max'

/** The full filter state held by the page. */
export type Filters = Record<FacetKey, string[]> & Record<ScalarKey, string>

/** What is sent to the database: only filters that actually have a value. */
export type Payload = Partial<Record<FacetKey, string[]>> & Partial<Record<ScalarKey, string>>

export interface FacetConfig {
  key: FacetKey
  label: string
  placeholder: string
  /** Does choosing a value here narrow the other dropdowns? */
  cascades: boolean
  /** Shows "27 students" beside each option when set. */
  unit?: 'students' | 'exams' | 'results'
}

export const FACETS: Record<FacetKey, FacetConfig> = {
  name: { key: 'name', label: 'Student name', placeholder: 'All students', cascades: true },
  iatc_id: { key: 'iatc_id', label: 'IATC ID', placeholder: 'All IATC IDs', cascades: true },
  nat_id: { key: 'nat_id', label: 'National ID', placeholder: 'All national IDs', cascades: true },
  class: { key: 'class', label: 'Class', placeholder: 'All classes', cascades: true, unit: 'students' },
  student_curriculum: {
    key: 'student_curriculum',
    label: 'Student curriculum',
    placeholder: 'All curricula',
    cascades: true,
    unit: 'students',
  },
  specialization: {
    key: 'specialization',
    label: 'Specialization',
    placeholder: 'All specializations',
    cascades: true,
    unit: 'students',
  },
  program: { key: 'program', label: 'Program', placeholder: 'All programs', cascades: true, unit: 'students' },
  status: { key: 'status', label: 'Student status', placeholder: 'All statuses', cascades: true, unit: 'students' },
  exam: { key: 'exam', label: 'Exam', placeholder: 'All exams', cascades: true },
  module: { key: 'module', label: 'Module', placeholder: 'All modules', cascades: true, unit: 'exams' },
  exam_curriculum: {
    key: 'exam_curriculum',
    label: 'Exam curriculum',
    placeholder: 'All curricula',
    cascades: true,
    unit: 'exams',
  },
  qualification: {
    key: 'qualification',
    label: 'Qualification',
    placeholder: 'All qualifications',
    cascades: true,
    unit: 'exams',
  },
  result: { key: 'result', label: 'Result', placeholder: 'All results', cascades: false, unit: 'results' },
  type: { key: 'type', label: 'Exam type', placeholder: 'All types', cascades: false, unit: 'results' },
  attempt_index: {
    key: 'attempt_index',
    label: 'Attempt number',
    placeholder: 'Any attempt',
    cascades: false,
    unit: 'results',
  },
  score_index: {
    key: 'score_index',
    label: 'Score index',
    placeholder: 'Any score index',
    cascades: false,
    unit: 'results',
  },
}

export const FACET_KEYS = Object.keys(FACETS) as FacetKey[]
export const SCALAR_KEYS: ScalarKey[] = ['date_from', 'date_to', 'score_min', 'score_max']

/** Dropdowns whose choices narrow each other (in the order they are re-checked). */
export const CASCADE_KEYS: FacetKey[] = FACET_KEYS.filter((k) => FACETS[k].cascades)

// ---- Page layout ----------------------------------------------------------
export const STUDENT_PRIMARY: FacetKey[] = ['name', 'iatc_id', 'nat_id', 'class']
export const STUDENT_MORE: FacetKey[] = ['student_curriculum', 'specialization', 'program', 'status']
export const EXAM_MORE: FacetKey[] = ['module', 'exam_curriculum', 'qualification', 'type']
export const MORE_KEYS: (FacetKey | ScalarKey)[] = [...STUDENT_MORE, ...EXAM_MORE]

// ---- Helpers --------------------------------------------------------------
export function emptyFilters(): Filters {
  const f = {} as Filters
  for (const k of FACET_KEYS) f[k] = []
  for (const k of SCALAR_KEYS) f[k] = ''
  return f
}

/** Drops empty filters; optionally leaves one dropdown out (its own). */
export function toPayload(f: Filters, skip?: FacetKey): Payload {
  const p: Payload = {}
  for (const k of FACET_KEYS) {
    if (k !== skip && f[k].length > 0) p[k] = f[k]
  }
  for (const k of SCALAR_KEYS) {
    const v = f[k].trim()
    if (v) p[k] = v
  }
  return p
}

export function isActive(f: Filters, k: FacetKey | ScalarKey): boolean {
  const v = f[k]
  return Array.isArray(v) ? v.length > 0 : v.trim() !== ''
}

// ---- Data shapes returned by the database ---------------------------------
export interface OptionRow {
  value: string
  label: string
  hint: string | null
  n: number
  total: number
}

export interface ResultRow {
  id: string
  date: string | null
  session: string | null
  nat_id: number
  student_name: string | null
  iatc_id: number | null
  class: string | null
  exam: string | null
  exam_long: string | null
  module: string | null
  exam_curriculum: string | null
  type: string | null
  attempt_index: number | null
  score_index: number | null
  score: number
  capped_score: number | null
  result: string
  comments: string | null
}

export interface SearchResponse {
  total: number
  limit: number
  rows: ResultRow[]
}

// ---- Sorting & export -----------------------------------------------------
export type SortKey =
  | 'date'
  | 'session'
  | 'student'
  | 'iatc_id'
  | 'nat_id'
  | 'class'
  | 'exam'
  | 'exam_title'
  | 'module'
  | 'type'
  | 'attempt'
  | 'score_index'
  | 'score'
  | 'capped'
  | 'result'
  | 'comments'

export type SortDir = 'asc' | 'desc'
export interface Sort {
  key: SortKey
  dir: SortDir
}

/** Most rows ever shown on screen (the database enforces the same limit). */
export const SCREEN_ROWS = 500

/** CSV export: rows per request, and the most rows one export will ever contain.
 *  The database enforces the same ceiling (max_rows in er_export). */
export const EXPORT_PAGE = 5000
export const EXPORT_MAX_ROWS = 50000
