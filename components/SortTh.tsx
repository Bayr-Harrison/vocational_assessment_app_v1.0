import type { ReactNode } from 'react'
import { SortIcon } from './icons'
import type { PrSort } from '@/lib/practical'

/** A clickable, sortable column header (first click ascending, next click descending). */
export default function SortTh<K extends string>({
  k,
  shown,
  onSort,
  num,
  title,
  children,
}: {
  k: K
  shown: PrSort<K>
  onSort: (key: K) => void
  num?: boolean
  title?: string
  children: ReactNode
}) {
  const active = shown.key === k
  const ariaSort = active ? (shown.dir === 'asc' ? 'ascending' : 'descending') : 'none'
  return (
    <th className={num ? 'num' : undefined} aria-sort={ariaSort} title={title}>
      <button type="button" className={`th-btn${active ? ' is-sorted' : ''}`} onClick={() => onSort(k)}>
        <span>{children}</span>
        <SortIcon dir={active ? shown.dir : null} />
      </button>
    </th>
  )
}
