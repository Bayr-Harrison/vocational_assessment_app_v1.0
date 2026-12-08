// Everything about the capstone results page: filters, row shape, sortable columns.
// Student details come from student_list; capstone details from capstone_results.

import type { SortDir } from './filters'

export type CpFacetKey =
  | 'capstone'
  | 'batch'
  | 'name'
  | 'iatc_id'
  | 'class'
  | 'assessment_id'
  | 'student_curriculum'
  | 'specialization'
  | 'program'
  | 'status'

export type CpScalarKey =
  | 'date_from'
  | 'date_to'
  | 'score_min'
  | 'score_max'
  | 'receive_from'
  | 'receive_to'
  | 'sent_from'
  | 'sent_to'

export type CpFilters = Record<CpFacetKey, string[]> & Record<CpScalarKey, string>
export type CpPayload = Partial<Record<CpFacetKey, string[]>> & Partial<Record<CpScalarKey, string>>

export interface CpFacetConfig {
  key: CpFacetKey
  label: string
  placeholder: string
  unit?: 'students' | 'results'
}

export const CP_FACETS: Record<CpFacetKey, CpFacetConfig> = {
  capstone: { key: 'capstone', label: 'Capstone', placeholder: 'All capstones', unit: 'results' },
  batch: { key: 'batch', label: 'Batch number', placeholder: 'All batches', unit: 'results' },
  name: { key: 'name', label: 'Student name', placeholder: 'All students' },
  iatc_id: { key: 'iatc_id', label: 'IATC ID', placeholder: 'All IATC IDs' },
  class: { key: 'class', label: 'Student class', placeholder: 'All classes', unit: 'students' },
  assessment_id: { key: 'assessment_id', label: 'Assessed by', placeholder: 'Everyone', unit: 'results' },
  student_curriculum: {
    key: 'student_curriculum',
    label: 'Student curriculum',
    placeholder: 'All curricula',
    unit: 'students',
  },
  specialization: { key: 'specialization', label: 'Specialization', placeholder: 'All specializations', unit: 'students' },
  program: { key: 'program', label: 'Program', placeholder: 'All programs', unit: 'students' },
  status: { key: 'status', label: 'Student status', placeholder: 'All statuses', unit: 'students' },
}

export const CP_FACET_KEYS = Object.keys(CP_FACETS) as CpFacetKey[]
export const CP_SCALAR_KEYS: CpScalarKey[] = [
  'date_from',
  'date_to',
  'score_min',
  'score_max',
  'receive_from',
  'receive_to',
  'sent_from',
  'sent_to',
]

// ---- Page layout ------------------------------------------------------------
export const CP_PRIMARY: CpFacetKey[] = ['capstone', 'batch', 'name', 'iatc_id', 'class']
export const CP_MORE: CpFacetKey[] = ['assessment_id', 'student_curriculum', 'specialization', 'program', 'status']
export const CP_MORE_KEYS: (CpFacetKey | CpScalarKey)[] = [
  ...CP_MORE,
  'score_min',
  'score_max',
  'receive_from',
  'receive_to',
  'sent_from',
  'sent_to',
]

export function emptyCpFilters(): CpFilters {
  const f = {} as CpFilters
  for (const k of CP_FACET_KEYS) f[k] = []
  for (const k of CP_SCALAR_KEYS) f[k] = ''
  return f
}

export function toCpPayload(f: CpFilters, skip?: CpFacetKey): CpPayload {
  const p: CpPayload = {}
  for (const k of CP_FACET_KEYS) if (k !== skip && f[k].length > 0) p[k] = f[k]
  for (const k of CP_SCALAR_KEYS) {
    const v = f[k].trim()
    if (v) p[k] = v
  }
  return p
}

export function hasCpFilters(p: CpPayload): boolean {
  return Object.keys(p).length > 0
}

export function isCpActive(f: CpFilters, k: CpFacetKey | CpScalarKey): boolean {
  const v = f[k]
  return Array.isArray(v) ? v.length > 0 : v.trim() !== ''
}

// ---- Data from the database ---------------------------------------------------
export interface CpRow {
  id: string
  batch: string | null
  capstone: string
  iatc_id: number | null
  student_name: string | null
  student_class: string | null
  score: number | null
  date: string | null
  assessment_id: string | null
  receive_date: string | null
  sent_date: string | null
}

export interface CpResponse {
  total: number
  limit: number
  rows: CpRow[]
}

export type CpSortKey =
  | 'date'
  | 'batch'
  | 'capstone'
  | 'student'
  | 'iatc_id'
  | 'class'
  | 'score'
  | 'receive_date'
  | 'assessment'
  | 'sent_date'

export interface CpSort {
  key: CpSortKey
  dir: SortDir
}
