import SortTh from './SortTh'
import { formatDate, formatDateTime } from '@/lib/format'
import { STAGE_LABELS } from '@/lib/practical'
import type { PrLogRow, PrLogSortKey, PrSort } from '@/lib/practical'

interface Props {
  rows: PrLogRow[]
  sort: PrSort<PrLogSortKey> | null
  onSort: (key: PrLogSortKey) => void
  busy?: boolean
}

function StagePill({ stage }: { stage: number | null }) {
  if (stage == null) return <>—</>
  return (
    <span className="stage-pill">
      <span className={`stage-num s${stage}`}>{stage}</span>
      <span className="stage-label">{STAGE_LABELS[stage] ?? `Stage ${stage}`}</span>
    </span>
  )
}

/** Every stage entry of each batch, oldest stage first. The batch details show once per batch. */
export default function BatchLogTable({ rows, sort, onSort, busy }: Props) {
  // Default order: newest task date first.
  const shown: PrSort<PrLogSortKey> = sort ?? { key: 'task_date', dir: 'desc' }
  const head = 'Sorts the batches; each batch keeps its stages in order'

  return (
    <div
      className={`table-wrap log-wrap${busy ? ' is-busy' : ''}`}
      role="region"
      aria-label="Batch log"
      aria-busy={busy ? true : undefined}
      tabIndex={0}
    >
      <table className="results log">
        <thead>
          <tr>
            <SortTh k="batch" shown={shown} onSort={onSort} title={head}>
              Batch
            </SortTh>
            <SortTh k="task" shown={shown} onSort={onSort} title={head}>
              Task
            </SortTh>
            <SortTh k="type" shown={shown} onSort={onSort} title={head}>
              Type
            </SortTh>
            <SortTh k="class" shown={shown} onSort={onSort} title={head}>
              Class
            </SortTh>
            <SortTh k="task_date" shown={shown} onSort={onSort} title={head}>
              Task date
            </SortTh>
            <SortTh k="stage" shown={shown} onSort={onSort} title="Sorts batches by their current stage">
              Stage
            </SortTh>
            <SortTh k="date_time" shown={shown} onSort={onSort} title="Sorts batches by their latest update">
              Reached at
            </SortTh>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const first = i === 0 || rows[i - 1].batch !== r.batch
            return (
              <tr key={r.id} className={first ? 'batch-start' : undefined}>
                <td className={`mono batch-no${first ? '' : ' repeat'}`}>{r.batch}</td>
                <td className={`nowrap strong${first ? '' : ' repeat'}`}>{r.task ?? '—'}</td>
                <td className={first ? undefined : 'repeat'}>
                  {r.type ? <span className={`tag tag-${r.type.toLowerCase()}`}>{r.type}</span> : '—'}
                </td>
                <td className={first ? undefined : 'repeat'}>{r.class ?? '—'}</td>
                <td className={`nowrap${first ? '' : ' repeat'}`}>{formatDate(r.task_date)}</td>
                <td>
                  <StagePill stage={r.stage} />
                </td>
                <td className="nowrap muted">{formatDateTime(r.date_time)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
