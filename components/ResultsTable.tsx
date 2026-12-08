import type { ReactNode } from 'react'
import type { ResultRow, Sort, SortKey } from '@/lib/filters'
import { formatDate, formatTime } from '@/lib/format'
import { SortIcon } from './icons'

function Missing({ text }: { text: string }) {
  return <span className="missing">{text}</span>
}

interface Props {
  rows: ResultRow[]
  sort: Sort | null
  onSort: (key: SortKey) => void
  busy?: boolean
}

function Th({
  k,
  shown,
  onSort,
  num,
  children,
}: {
  k: SortKey
  shown: Sort
  onSort: (key: SortKey) => void
  num?: boolean
  children: ReactNode
}) {
  const active = shown.key === k
  const ariaSort = active ? (shown.dir === 'asc' ? 'ascending' : 'descending') : 'none'
  return (
    <th className={num ? 'num' : undefined} aria-sort={ariaSort}>
      <button type="button" className={`th-btn${active ? ' is-sorted' : ''}`} onClick={() => onSort(k)}>
        <span>{children}</span>
        <SortIcon dir={active ? shown.dir : null} />
      </button>
    </th>
  )
}

export default function ResultsTable({ rows, sort, onSort, busy }: Props) {
  // With no sort chosen the list is newest first, so the Date header shows ▼.
  const shown: Sort = sort ?? { key: 'date', dir: 'desc' }

  return (
    <div
      className={`table-wrap${busy ? ' is-busy' : ''}`}
      role="region"
      aria-label="Exam results"
      aria-busy={busy ? true : undefined}
      tabIndex={0}
    >
      <table className="results">
        <thead>
          <tr>
            <Th shown={shown} onSort={onSort} k="date">Date</Th>
            <Th shown={shown} onSort={onSort} k="session">Session</Th>
            <Th shown={shown} onSort={onSort} k="student">Student</Th>
            <Th shown={shown} onSort={onSort} k="iatc_id">IATC ID</Th>
            <Th shown={shown} onSort={onSort} k="nat_id">National ID</Th>
            <Th shown={shown} onSort={onSort} k="class">Class</Th>
            <Th shown={shown} onSort={onSort} k="exam">Exam</Th>
            <Th shown={shown} onSort={onSort} k="exam_title">Exam title</Th>
            <Th shown={shown} onSort={onSort} k="module">Module</Th>
            <Th shown={shown} onSort={onSort} k="type">Type</Th>
            <Th shown={shown} onSort={onSort} k="attempt" num>
              Attempt
            </Th>
            <Th shown={shown} onSort={onSort} k="score_index" num>
              Score idx
            </Th>
            <Th shown={shown} onSort={onSort} k="score" num>
              Score
            </Th>
            <Th shown={shown} onSort={onSort} k="capped" num>
              Capped
            </Th>
            <Th shown={shown} onSort={onSort} k="result">Result</Th>
            <Th shown={shown} onSort={onSort} k="comments">Comments</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="nowrap">{formatDate(r.date)}</td>
              <td className="nowrap muted">{formatTime(r.session)}</td>
              <td className="student">{r.student_name ?? <Missing text="Not in student list" />}</td>
              <td className="mono">{r.iatc_id ?? '—'}</td>
              <td className="mono">{r.nat_id}</td>
              <td>{r.class ?? '—'}</td>
              <td className="mono strong nowrap">{r.exam ?? '—'}</td>
              <td className="title">{r.exam_long ?? <Missing text="Not in exam list" />}</td>
              <td className="nowrap">{r.module ?? '—'}</td>
              <td>
                {r.type ? <span className={`tag tag-${r.type.toLowerCase()}`}>{r.type}</span> : '—'}
              </td>
              <td className="num">{r.attempt_index ?? '—'}</td>
              <td className="num muted">{r.score_index ?? '—'}</td>
              <td className="num strong">{r.score}</td>
              <td className="num muted">{r.capped_score ?? '—'}</td>
              <td>
                <span className={`badge ${r.result === 'PASS' ? 'pass' : 'fail'}`}>{r.result}</span>
              </td>
              <td className="comments" title={r.comments ?? ''}>
                {r.comments ?? ''}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
