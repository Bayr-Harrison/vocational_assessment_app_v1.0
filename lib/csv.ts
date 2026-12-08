import type { ResultRow } from './filters'

const COLUMNS: { header: string; get: (r: ResultRow) => unknown }[] = [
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
]

/** One CSV cell. Quotes when needed, and defuses spreadsheet formulas (=, +, -, @). */
function cell(v: unknown): string {
  if (v === null || v === undefined) return ''
  let s = String(v)
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}

export function csvHeader(): string {
  return COLUMNS.map((c) => cell(c.header)).join(',') + '\r\n'
}

export function csvRows(rows: ResultRow[]): string {
  return rows.map((r) => COLUMNS.map((c) => cell(c.get(r))).join(',')).join('\r\n') + (rows.length ? '\r\n' : '')
}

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
