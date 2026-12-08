import SortTh from './SortTh'
import { formatDate } from '@/lib/format'
import type { PrResultRow, PrResultSortKey, PrSort } from '@/lib/practical'

interface Props {
  rows: PrResultRow[]
  sort: PrSort<PrResultSortKey> | null
  onSort: (key: PrResultSortKey) => void
  busy?: boolean
}

function StatusBadge({ status }: { status: string | null }) {
  if (!status) return <>—</>
  const kind = status === 'COMPLETED' ? 'pass' : status === 'ABSENT' ? 'absent' : 'neutral'
  return <span className={`badge ${kind}`}>{status}</span>
}

export default function PracticalResultsTable({ rows, sort, onSort, busy }: Props) {
  // Default order: newest task date first.
  const shown: PrSort<PrResultSortKey> = sort ?? { key: 'task_date', dir: 'desc' }
  const th = { shown, onSort }

  return (
    <div
      className={`table-wrap${busy ? ' is-busy' : ''}`}
      role="region"
      aria-label="Practical task results"
      aria-busy={busy ? true : undefined}
      tabIndex={0}
    >
      <table className="results">
        <thead>
          <tr>
            <SortTh k="task_date" {...th}>
              Task date
            </SortTh>
            <SortTh k="batch" {...th}>
              Batch
            </SortTh>
            <SortTh k="task" {...th}>
              Task
            </SortTh>
            <SortTh k="type" {...th}>
              Type
            </SortTh>
            <SortTh k="class" {...th} title="The class of the batch, from the batch log">
              Class
            </SortTh>
            <SortTh k="student" {...th}>
              Student
            </SortTh>
            <SortTh k="iatc_id" {...th}>
              IATC ID
            </SortTh>
            <SortTh k="student_class" {...th} title="The student's own class, from the student list">
              Student class
            </SortTh>
            <SortTh k="score" {...th} num>
              Score
            </SortTh>
            <SortTh k="status" {...th}>
              Status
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
            <SortTh k="instructor" {...th}>
              Instructor
            </SortTh>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="nowrap">{formatDate(r.task_date)}</td>
              <td className="mono strong">{r.batch}</td>
              <td className="nowrap strong">{r.task ?? '—'}</td>
              <td>{r.type ? <span className={`tag tag-${r.type.toLowerCase()}`}>{r.type}</span> : '—'}</td>
              <td>{r.class ?? '—'}</td>
              <td className="student">
                {r.student_name ?? <span className="missing">Not in student list</span>}
              </td>
              <td className="mono">{r.iatc_id ?? '—'}</td>
              <td>{r.student_class ?? '—'}</td>
              <td className="num strong">{r.score ?? '—'}</td>
              <td>
                <StatusBadge status={r.status} />
              </td>
              <td className="nowrap">{formatDate(r.receive_date)}</td>
              <td className="mono">{r.assessment_id ?? '—'}</td>
              <td className="nowrap">{formatDate(r.sent_date)}</td>
              <td className="mono muted">{r.instructor_id ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
