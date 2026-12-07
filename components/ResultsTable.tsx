import type { ResultRow } from '@/lib/filters'
import { formatDate, formatTime } from '@/lib/format'

function Missing({ text }: { text: string }) {
  return <span className="missing">{text}</span>
}

export default function ResultsTable({ rows }: { rows: ResultRow[] }) {
  return (
    <div className="table-wrap" role="region" aria-label="Exam results" tabIndex={0}>
      <table className="results">
        <thead>
          <tr>
            <th>Date</th>
            <th>Session</th>
            <th>Student</th>
            <th>IATC ID</th>
            <th>National ID</th>
            <th>Class</th>
            <th>Exam</th>
            <th>Exam title</th>
            <th>Module</th>
            <th>Type</th>
            <th className="num">Attempt</th>
            <th className="num">Score</th>
            <th className="num">Capped</th>
            <th>Result</th>
            <th>Comments</th>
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
