import type { ResultRow } from './filters'
import { STAGE_LABELS } from './practical'
import type { PrLogRow, PrResultRow } from './practical'
import type { CpRow } from './capstone'

export interface CsvColumn<T> {
  header: string
  get: (r: T) => unknown
}

/** One CSV cell. Quotes when needed, and defuses spreadsheet formulas (=, +, -, @). */
function cell(v: unknown): string {
  if (v === null || v === undefined) return ''
  let s = String(v)
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}

export interface CsvKit<T> {
  header: () => string
  rows: (rows: T[]) => string
}

export function makeCsv<T>(columns: CsvColumn<T>[]): CsvKit<T> {
  return {
    header: () => columns.map((c) => cell(c.header)).join(',') + '\r\n',
    rows: (rows) =>
      rows.map((r) => columns.map((c) => cell(c.get(r))).join(',')).join('\r\n') + (rows.length ? '\r\n' : ''),
  }
}

// ---- Theory results ---------------------------------------------------------
const theory = makeCsv<ResultRow>([
  { header: 'Date', get: (r) => r.date },
  { header: 'Session', get: (r) => r.session },
  { header: 'Student', get: (r) => r.student_name },
  { header: 'IATC ID', get: (r) => r.iatc_id },
  { header: 'National ID', get: (r) => r.nat_id },
  { header: 'Class', get: (r) => r.class },
  { header: 'Exam', get: (r) => r.exam },
  { header: 'Exam title', get: (r) => r.exam_long },
  { header: 'Module', get: (r) => r.module },
  { header: 'Exam curriculum', get: (r) => r.exam_curriculum },
  { header: 'Type', get: (r) => r.type },
  { header: 'Attempt number', get: (r) => r.attempt_index },
  { header: 'Score index', get: (r) => r.score_index },
  { header: 'Score', get: (r) => r.score },
  { header: 'Capped score', get: (r) => r.capped_score },
  { header: 'Result', get: (r) => r.result },
  { header: 'Comments', get: (r) => r.comments },
])
export const csvHeader = theory.header
export const csvRows = theory.rows

// ---- Practical results ------------------------------------------------------
export const prResultsCsv = makeCsv<PrResultRow>([
  { header: 'Task date', get: (r) => r.task_date },
  { header: 'Batch', get: (r) => r.batch },
  { header: 'Task', get: (r) => r.task },
  { header: 'Type', get: (r) => r.type },
  { header: 'Batch class', get: (r) => r.class },
  { header: 'Student', get: (r) => r.student_name },
  { header: 'IATC ID', get: (r) => r.iatc_id },
  { header: 'Student class', get: (r) => r.student_class },
  { header: 'Score', get: (r) => r.score },
  { header: 'Status', get: (r) => r.status },
  { header: 'Received', get: (r) => r.receive_date },
  { header: 'Assessed by', get: (r) => r.assessment_id },
  { header: 'Sent', get: (r) => r.sent_date },
  { header: 'Instructor', get: (r) => r.instructor_id },
  { header: 'Batch current stage', get: (r) => r.stage },
])

export const prLogCsv = makeCsv<PrLogRow>([
  { header: 'Batch', get: (r) => r.batch },
  { header: 'Stage', get: (r) => r.stage },
  { header: 'Stage meaning', get: (r) => (r.stage != null ? STAGE_LABELS[r.stage] : '') },
  { header: 'Reached at', get: (r) => (r.date_time ?? '').replace('T', ' ') },
  { header: 'Task', get: (r) => r.task },
  { header: 'Type', get: (r) => r.type },
  { header: 'Class', get: (r) => r.class },
  { header: 'Task date', get: (r) => r.task_date },
])

/** Starts a browser download. The BOM makes Excel read Arabic/accents correctly. */
export function downloadCsv(parts: string[], filename: string) {
  const blob = new Blob(['﻿', ...parts], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

// ---- Capstone results ---------------------------------------------------------
export const cpCsv = makeCsv<CpRow>([
  { header: 'Date', get: (r) => r.date },
  { header: 'Batch', get: (r) => r.batch },
  { header: 'Capstone', get: (r) => r.capstone },
  { header: 'Student', get: (r) => r.student_name },
  { header: 'IATC ID', get: (r) => r.iatc_id },
  { header: 'Student class', get: (r) => r.student_class },
  { header: 'Score', get: (r) => r.score },
  { header: 'Received', get: (r) => r.receive_date },
  { header: 'Assessed by', get: (r) => r.assessment_id },
  { header: 'Sent', get: (r) => r.sent_date },
])
