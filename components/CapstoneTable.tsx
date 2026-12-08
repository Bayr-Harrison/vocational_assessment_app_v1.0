import SortTh from './SortTh'
import { formatDate } from '@/lib/format'
import type { CpRow, CpSort, CpSortKey } from '@/lib/capstone'

interface Props {
  rows: CpRow[]
  sort: CpSort | null
  onSort: (key: CpSortKey) => void
  busy?: boolean
}

export default function CapstoneTable({ rows, sort, onSort, busy }: Props) {
  // Default order: newest date first.
  const shown: CpSort = sort ?? { key: 'date', dir: 'desc' }
  const th = { shown, onSort }

  return (
    <div
      className={`table-wrap${busy ? ' is-busy' : ''}`}
      role="region"
      aria-label="Capstone results"
      aria-busy={busy ? true : undefined}
      tabIndex={0}
    >
      <table className="results">
        <thead>
          <tr>
            <SortTh k="date" {...th}>
              Date
            </SortTh>
            <SortTh k="batch" {...th}>
              Batch
            </SortTh>
            <SortTh k="capstone" {...th}>
              Capstone
            </SortTh>
            <SortTh k="student" {...th}>
              Student
            </SortTh>
            <SortTh k="iatc_id" {...th}>
              IATC ID
            </SortTh>
            <SortTh k="class" {...th}>
              Class
            </SortTh>
            <SortTh k="score" {...th} num>
              Score
            </SortTh>
            <SortTh k="receive_date" {...th}>
              Received
            </SortTh>
            <SortTh k="assessment" {...th}>
              Assessed by
            </SortTh>
            <SortTh k="sent_date" {...th}>
              Sent
            </SortTh>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="nowrap">{formatDate(r.date)}</td>
              <td className="mono strong">{r.batch ?? '—'}</td>
              <td className="nowrap strong">{r.capstone}</td>
              <td className="student">{r.student_name ?? <span className="missing">Not in student list</span>}</td>
              <td className="mono">{r.iatc_id ?? '—'}</td>
              <td>{r.student_class ?? '—'}</td>
              <td className="num strong">{r.score ?? '—'}</td>
              <td className="nowrap">{formatDate(r.receive_date)}</td>
              <td className="mono">{r.assessment_id ?? '—'}</td>
              <td className="nowrap">{formatDate(r.sent_date)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
