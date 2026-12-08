const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "2026-12-02" -> "02 Dec 2026" (no time-zone shifting). */
export function formatDate(value: string | null | undefined): string {
  if (!value) return '—'
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  if (!m) return value
  return `${m[3]} ${MONTHS[Number(m[2]) - 1] ?? m[2]} ${m[1]}`
}

/** "13:30:00" -> "13:30" */
export function formatTime(value: string | null | undefined): string {
  if (!value) return '—'
  const m = /^(\d{1,2}):(\d{2})/.exec(value)
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : value
}

export function plural(n: number, singular: string, pluralForm?: string): string {
  return `${n.toLocaleString('en-US')} ${n === 1 ? singular : (pluralForm ?? singular + 's')}`
}

/** "2026-12-02T11:30:32" -> "02 Dec 2026, 11:30" */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—'
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{1,2}:\d{2})/.exec(value)
  return m ? `${formatDate(m[1])}, ${formatTime(m[2])}` : value
}
