import { useState } from 'react'
import './styles.css'
import { MAX_COMMAND_HEADCOUNT } from '@tc/contracts'
import { Badge, Button, Card, CardList, KpiTile, Locked, Money, Stepper } from '@tc/ui'
import type { DataColumn } from '@tc/ui'
import type { ScreenProps } from '../types.ts'
import { capacityPerDay, layoffCap, projectedHeadcount, projectedWageBill, projectWorkforce } from './selectors.ts'
import HrmsAdvanced from './advanced.tsx'
import { hrmsAdvancedProps, type HrmsAdvancedSync } from '../../api/hrms-advanced.ts'

type Role = 'sales' | 'warehouse' | 'admin'
const roles: { role: Role; name: string; description: string; unit: string }[] = [
  { role: 'sales', name: 'Bán hàng (Sales)', description: 'Tiếp cận tạp hóa', unit: 'tạp hóa' },
  { role: 'warehouse', name: 'Kho', description: 'Nhập, xuất, soạn hàng', unit: 'đơn vị xuất' },
  { role: 'admin', name: 'Hành chính (Admin)', description: 'Xử lý đơn và chứng từ', unit: 'đơn xử lý' },
]

export default function HrmsScreen({ view, content, draft, refresh, hrmsAdvancedSync }: ScreenProps & { hrmsAdvancedSync?: HrmsAdvancedSync }) {
  const [counts, setCounts] = useState<Record<Role, number>>({ sales: 1, warehouse: 1, admin: 1 })
  const workforce = view.state.company.workforce
  const manualCommands = draft.commands.filter(command => (command.type !== 'HIRE' && command.type !== 'LAYOFF') || command.regionId === undefined)
  const projected = projectWorkforce(workforce, content.roles, manualCommands)
  const currentBill = projectedWageBill(workforce)
  const nextBill = projectedWageBill(projected)
  const total = roles.reduce((sum, item) => sum + projectedHeadcount(workforce, item.role), 0)
  const hires = manualCommands.filter(command => command.type === 'HIRE')
  const hrCommands = manualCommands.filter(command => command.type === 'HIRE' || command.type === 'LAYOFF')
  const [sortDir, setSortDir] = useState<'ascending' | 'descending'>()
  const locked = view.state.phase !== 'PREPARE'
  const rows = roles.map(row => ({ ...row, headcount: projectedHeadcount(workforce, row.role), wage: content.roles.find(item => item.role === row.role)?.baseWeeklyWageVnd, capacity: capacityPerDay(workforce, content.roles, row.role), cost: projectedWageBill(workforce, row.role) }))
  const sortedRows = sortDir ? [...rows].sort((a, b) => (a.cost - b.cost) * (sortDir === 'ascending' ? 1 : -1)) : rows
  const columns: DataColumn<(typeof rows)[number]>[] = [
    { key: 'role', header: 'Vai trò', render: row => <><div className="tc-table__name">{row.name}</div><div className="tc-table__meta">{row.description}</div>{projectedHeadcount(workforce, row.role) === 0 && <Badge>Chưa tuyển</Badge>}</> },
    { key: 'headcount', header: 'Số người', render: row => <>{projectedHeadcount(workforce, row.role)} người{projectedHeadcount(projected, row.role) !== projectedHeadcount(workforce, row.role) && <div className="tc-table__meta">Dự kiến: {projectedHeadcount(projected, row.role)} người</div>}</> },
    { key: 'wage', header: 'Lương mặc định / người / tuần', render: row => {
      const wage = content.roles.find(item => item.role === row.role)?.baseWeeklyWageVnd
      return wage === undefined ? '—' : <Locked feature="HRMS" stars={1}><Stepper label={`Lương ${row.name} mỗi tuần, mặc định theo vai trò`} value={wage / 1_000_000} min={0} max={wage / 1_000_000} onChange={() => {}} size="sm" unit="tr" /></Locked>
    } },
    { key: 'capacity', header: 'Công suất và tải', render: row => <><div className="tc-row tc-row--between"><span className="tc-table__meta">{capacityPerDay(workforce, content.roles, row.role).toLocaleString('vi-VN')} {row.unit}/ngày</span><span className="tc-strong tc-nowrap">chưa có</span></div><div className="tc-bar" role="img" aria-label="Chưa có tải"><span className="tc-bar__fill tc-w-0" /></div>{projectedHeadcount(projected, row.role) !== projectedHeadcount(workforce, row.role) && <div className="tc-table__meta">Dự kiến: {capacityPerDay(projected, content.roles, row.role).toLocaleString('vi-VN')}/ngày</div>}</> },
    { key: 'cost', header: 'Chi phí / tuần', align: 'right', render: row => <><Money value={projectedWageBill(workforce, row.role)} />{projectedWageBill(projected, row.role) !== projectedWageBill(workforce, row.role) && <div className="tc-table__meta">Dự kiến: <Money value={projectedWageBill(projected, row.role)} /></div>}</> },
  ]

  return <div className="tc-page tc-hrms">
    <div className="tc-page__head"><div><h1 className="tc-page__title">HRMS · Nhân sự</h1><p className="tc-page__sub">Nhân viên không tạo doanh thu nếu không có nhu cầu và hàng. Tuyển mới cần 1 tuần để nhận việc.</p></div></div>
    <div className="tc-grid tc-grid--4">
      <KpiTile label="Quỹ lương" value={<Money value={currentBill} />} hint={`mỗi tuần · ${total} người`} />
      <KpiTile label="Đang tuyển (nháp)" value={`${hires.reduce((sum, command) => sum + command.count, 0)} người`} hint="nhận việc từ tuần sau" />
      <KpiTile label="Tải trung bình" value="—" hint="Chưa có dữ liệu tải" />
      <KpiTile label="Phí một lần (nháp)" value="—" hint="Chưa có dữ liệu phí" />
    </div>
    <div className="tc-layout">
      <div className="tc-layout__main"><section className="tc-card" aria-labelledby="roles-title">
        <header className="tc-card__head"><div><h2 className="tc-card__title" id="roles-title">Vai trò, lương và công suất</h2><p className="tc-card__sub">Đổi số người rồi xem công suất. Lương theo mặc định từng vai trò, đổi được khi có HRMS 1★. Ô viền vàng là nháp chưa chốt.</p></div></header>
        <div className="tc-card__body tc-card__body--flush">
          <div className="tc-hide-phone"><div className="tc-table-wrap"><table className="tc-table">
            <caption className="tc-sr-only">Nhân sự theo vai trò: số người, lương mỗi tuần, công suất và chi phí</caption>
            <thead><tr>{columns.map(column => column.key === 'cost' ? <th key={column.key} scope="col" className="tc-num" aria-sort={sortDir}><button type="button" className="tc-table__sort" onClick={() => setSortDir(sortDir === 'ascending' ? 'descending' : 'ascending')}>{column.header}<svg className="tc-icon" aria-hidden="true"><use href="#i-sort" /></svg></button></th> : <th key={column.key} scope="col">{column.header}</th>)}</tr></thead>
            <tbody>{sortedRows.map(row => <tr key={row.role} className={projectedHeadcount(projected, row.role) !== projectedHeadcount(workforce, row.role) ? 'tc-table__row--focus' : undefined}>{columns.map(column => <td key={column.key} className={column.align === 'right' ? 'tc-num' : undefined}>{column.render?.(row)}</td>)}</tr>)}</tbody>
            <tfoot><tr className="tc-table__foot"><td>Tổng</td><td>{total} người</td><td /><td>Tải trung bình: chưa có</td><td className="tc-num"><Money value={currentBill} /></td></tr></tfoot>
          </table></div></div>
          <div className="tc-show-phone" style={{ width: '100%', flexDirection: 'column' }}><CardList columns={columns} rows={rows} rowKey={row => row.role} caption="Nhân sự theo vai trò" /></div>
        </div>
      </section>
        {view.state.tech && <HrmsAdvanced {...hrmsAdvancedProps({ state: view.state, content, draft, sync: hrmsAdvancedSync ?? {
          preview: null, pending: draft.status === 'saving', error: 'Chưa kết nối kiểm tra nháp HRMS nâng cao. Cần kết nối bản xem trước dùng chung trước khi sửa.',
          rejected: [], onRetry: () => { void refresh().catch(() => {}) },
        } })} />}
      </div>
      <aside className="tc-layout__rail" aria-label="Tuyển và giảm nhân sự">
        <Card tone="primary" title="Tuyển hoặc giảm theo nhóm" footer={<Button variant="plain" onClick={draft.undo} disabled={locked || hrCommands.length === 0}><svg className="tc-icon" aria-hidden="true"><use href="#i-undo" /></svg>Hoàn tác</Button>}>
          <div className="tc-stack">{roles.map(row => {
            const count = counts[row.role]
            const current = projectedHeadcount(workforce, row.role)
            const cap = Math.min(current, layoffCap(workforce, manualCommands, row.role), MAX_COMMAND_HEADCOUNT)
            const hireCap = Math.max(0, MAX_COMMAND_HEADCOUNT - current)
            return <div key={row.role} className="tc-stack tc-stack--sm">
              <div className="tc-table__name">{row.name}</div>
              <Stepper label={`Số người thay đổi ${row.name}`} value={count} min={1} max={MAX_COMMAND_HEADCOUNT} size="sm" disabled={locked} onChange={value => setCounts(previous => ({ ...previous, [row.role]: value }))} />
              <div className="tc-row tc-row--wrap"><Button size="sm" variant="primary" disabled={locked || count > hireCap} onClick={() => draft.add({ type: 'HIRE', role: row.role, count })}>Tuyển {row.name}</Button><Button size="sm" disabled={locked || count > cap} onClick={() => draft.add({ type: 'LAYOFF', role: row.role, count })}>Giảm {row.name}</Button></div>
              <div className="tc-table__meta">Có thể giảm tối đa {cap} người. Lệnh cùng loại thay thế nháp trước đó.</div>
            </div>
          })}
          <dl className="tc-kv"><dt>Quỹ lương hiện tại</dt><dd><Money value={currentBill} />/tuần</dd><dt>Thay đổi dự kiến</dt><dd className={nextBill > currentBill ? 'tc-delta--bad' : undefined}><Money value={nextBill - currentBill} signed />/tuần</dd><dt>Phí tuyển một lần</dt><dd>—</dd><dt>Phí cho nghỉ việc</dt><dd>—</dd><dt className="tc-kv__total">Quỹ lương sau thay đổi</dt><dd className="tc-kv__total"><Money value={nextBill} />/tuần</dd></dl>
          <p className="tc-table__meta">Dự kiến khi tuyển mới đã nhận việc; lệnh nháp cần được xác nhận.</p>
          </div>
        </Card>
        <Card title={`Bản nháp · ${hrCommands.length} thay đổi`}><ul className="tc-draft">{hrCommands.length === 0 ? <li className="tc-draft__item">Chưa có thay đổi nhân sự.</li> : hrCommands.map(command => { const from = projectedHeadcount(workforce, command.role); return <li className="tc-draft__item" key={`${command.type}-${command.role}`}><span>{roles.find(row => row.role === command.role)?.name}<br /><span className="tc-draft__from">{from}</span> → <span className="tc-draft__to">{from + (command.type === 'HIRE' ? command.count : -command.count)} người{command.type === 'HIRE' && ` (vào tuần ${view.state.round + 1})`}</span></span></li> })}</ul></Card>
      </aside>
    </div>
  </div>
}
