import { useState, type Key, type ReactNode } from 'react'

export type DataColumn<T> = {
  key: keyof T & string
  header: ReactNode
  align?: 'left' | 'right'
  render?: (row: T) => ReactNode
  sortable?: boolean
}
export type DataTableProps<T> = {
  columns: DataColumn<T>[]
  rows: T[]
  rowKey: (row: T) => Key
  caption: string
  empty?: ReactNode
  focusedKey?: Key
  variant?: 'table' | 'cards'
}

export function compareTableValues(a: unknown, b: unknown): number {
  if (typeof a === 'number' && typeof b === 'number') return a < b ? -1 : a > b ? 1 : 0
  return String(a ?? '').localeCompare(String(b ?? ''), 'vi')
}

export function DataTable<T>({ columns, rows, rowKey, caption, empty, focusedKey, variant = 'table' }: DataTableProps<T>) {
  const [sort, setSort] = useState<{ key: keyof T & string; dir: 'ascending' | 'descending' }>()
  const sorted = sort ? [...rows].sort((a, b) => compareTableValues(a[sort.key], b[sort.key]) * (sort.dir === 'ascending' ? 1 : -1)) : rows
  const cell = (column: DataColumn<T>, row: T) => column.render ? column.render(row) : String(row[column.key] ?? '')
  if (!rows.length) return <>{empty}</>
  if (variant === 'cards') return <div className="tc-stack tc-stack--sm" aria-label={caption}>{sorted.map(row => <article className={`tc-cluster${rowKey(row) === focusedKey ? ' tc-cluster--focus' : ''}`} key={rowKey(row)} id={String(rowKey(row))}>
    <header className="tc-cluster__head"><h3 className="tc-cluster__name">{columns[0] && cell(columns[0], row)}</h3></header>
    <ul>{columns.slice(1).map(column => <li className="tc-cluster__sku" key={column.key}><div><span className="tc-cluster__sku-meta">{column.header}</span><span className="tc-cluster__sku-name">{cell(column, row)}</span></div></li>)}</ul>
  </article>)}</div>
  return <div className="tc-table-wrap"><table className="tc-table"><caption className="tc-sr-only">{caption}</caption><thead><tr>{columns.map(column => <th key={column.key} scope="col" className={column.align === 'right' ? 'tc-num' : undefined} aria-sort={sort?.key === column.key ? sort.dir : undefined}>
    {column.sortable ? <button type="button" className="tc-table__sort" onClick={() => setSort({ key: column.key, dir: sort?.key === column.key && sort.dir === 'ascending' ? 'descending' : 'ascending' })}>{column.header}<svg className="tc-icon" aria-hidden="true"><use href="#i-sort" /></svg></button> : column.header}
  </th>)}</tr></thead><tbody>{sorted.map(row => <tr key={rowKey(row)} id={String(rowKey(row))} className={rowKey(row) === focusedKey ? 'tc-table__row--focus' : undefined}>{columns.map(column => <td key={column.key} className={column.align === 'right' ? 'tc-num' : undefined}>{cell(column, row)}</td>)}</tr>)}</tbody></table></div>
}

export function CardList<T>(props: Omit<DataTableProps<T>, 'variant'>) {
  return <DataTable {...props} variant="cards" />
}
