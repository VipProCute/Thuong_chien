import { useEffect, useRef, useState } from 'react'
import { CommandSchema, MAX_COMMAND_QTY } from '@tc/contracts'
import { AlertCard, Badge, Button, Card, CardList, Drawer, EmptyState, Icon, Locked, MapPin, Minimap, Money, Segmented, Stepper } from '@tc/ui'
import type { DataColumn } from '@tc/ui'
import type { ScreenProps } from '../types.ts'
import { clusterPins, clusterRows, draftPriceIndex, orderedAlerts, priceIndexExample, regionalCompetitors } from './selectors.ts'
import { MarketEventAlert, NewsPanel } from './news.tsx'
import DmsAdvanced from './advanced.tsx'
import { dmsAdvancedProps, type DmsAdvancedSync } from '../../api/dms-advanced.ts'
import './styles.css'

type Cluster = ReturnType<typeof clusterRows>[number]
type Row = Cluster['rows'][number]
export function restoreDrawerFocus(opener: HTMLElement | null, fallback: () => void) {
  if (opener?.isConnected) opener.focus()
  else fallback()
}
export function clearSharedDraft(confirm: () => boolean, clear: () => void) {
  if (confirm()) clear()
}
const number = (value: number) => value.toLocaleString('vi-VN')

export default function DmsScreen({ view: { state }, content, draft, report, focusClusterId, onOpenChannels, dmsAdvancedSync }: ScreenProps & { onOpenChannels?: () => void; dmsAdvancedSync?: DmsAdvancedSync }) {
  const root = useRef<HTMLDivElement>(null)
  const drawerOpener = useRef<HTMLElement | null>(null)
  const [selected, setSelected] = useState<string | null>(focusClusterId)
  const [drawer, setDrawer] = useState<'map' | 'cluster' | null>(null)
  const [showAllAlerts, setShowAllAlerts] = useState(false)
  const [sort, setSort] = useState<{ key: 'openPacks' | 'shelfStock'; dir: 'ascending' | 'descending' }>()
  const editable = state.phase === 'PREPARE'
  const clusters = clusterRows(state, content, draft.commands, report)
  const pins = clusterPins(state, content, report)
  const alerts = orderedAlerts(report)
  const competitors = regionalCompetitors(state)
  const region = content.regions.find(item => item.id === state.company.regionId)
  const category = content.categories.find(item => item.id === state.company.categoryId)
  const skus = content.skus.filter(item => item.categoryId === state.company.categoryId)
  const example = skus[0]
  const indexBps = draftPriceIndex(state, draft.commands)
  const focused = clusters.find(cluster => cluster.id === selected)
  const isPhone = () => (root.current?.closest('.tc-viewport')?.clientWidth ?? window.innerWidth) <= 767
  const scrollCluster = (id: string) => {
    const target = Array.from(root.current?.querySelectorAll<HTMLElement>('[data-dms-cluster]') ?? [])
      .find(element => element.dataset.dmsCluster === id && element.getClientRects().length > 0)
    target?.focus({ preventScroll: true })
    target?.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
  }
  const openCluster = (id: string) => {
    if (isPhone()) drawerOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setSelected(id)
    scrollCluster(id)
    if (isPhone()) setDrawer('cluster')
  }
  const closeDrawer = () => {
    setDrawer(null)
    const opener = drawerOpener.current
    drawerOpener.current = null
    restoreDrawerFocus(opener, () => { if (selected) scrollCluster(selected) })
  }
  useEffect(() => {
    if (!focusClusterId) return
    setSelected(focusClusterId)
    scrollCluster(focusClusterId)
    if (isPhone()) setDrawer('cluster')
  }, [focusClusterId])

  const setLimit = (row: Row, value: number) => {
    if (editable) draft.add(CommandSchema.parse({ type: 'SET_GT_DELIVERY_LIMIT', clusterId: row.clusterId, skuId: row.skuId, maxPacksPerDay: value }))
  }
  const setPrice = (value: number) => {
    if (editable) draft.add(CommandSchema.parse({ type: 'SET_PRICE_INDEX', indexBps: value }))
  }
  const limitControl = (row: Row) => <><Stepper label={`Giới hạn giao mỗi ngày, ${row.skuName}, ${row.clusterName}`} value={row.limit} min={0} max={Math.min(row.cap, MAX_COMMAND_QTY)} step={10} unit="/ngày" size="sm" changed={row.changed} disabled={!editable || row.cap === 0} onChange={value => setLimit(row, value)} />{row.configuredLimit > row.limit && <span className="tc-table__meta">Chính sách {number(row.configuredLimit)}/ngày; tuần này tối đa {number(row.limit)}/ngày</span>}</>
  const stockout = (row: Row) => row.stockoutDays === null ? <span className="tc-muted">Chưa có báo cáo</span>
    : <Badge tone={row.stockoutDays > 0 ? 'danger' : 'ok'}>{number(row.stockoutDays)} ngày</Badge>
  const sortHeader = (key: 'openPacks' | 'shelfStock', label: string) => <th scope="col" className="tc-num" aria-sort={sort?.key === key ? sort.dir : undefined}><button type="button" className="tc-table__sort" onClick={() => setSort({ key, dir: sort?.key === key && sort.dir === 'ascending' ? 'descending' : 'ascending' })}>{label}<Icon name="sort" /></button></th>
  const phoneColumns: DataColumn<Row>[] = [
    { key: 'skuName', header: 'SKU', render: row => <>{row.skuName} · <Money value={row.priceVnd} /></> },
    { key: 'openPacks', header: '', render: row => <>Đơn chờ {number(row.openPacks)} · quầy {number(row.shelfStock)} · {row.stockoutDays === null ? 'chưa có báo cáo' : `${row.stockoutDays} ngày hết hàng tuần trước`} · tối đa {number(row.cap)}/ngày</> },
    { key: 'limit', header: '', render: limitControl },
  ]
  const mobileRows = (cluster: Cluster, prefix: string) => <div className="tc-dms-sku-cards"><CardList caption={`Giới hạn giao ${cluster.name}`} rows={cluster.rows} rowKey={row => `${prefix}-${row.id}`} columns={phoneColumns} /></div>
  const competitorSignals = <div className="tc-stack tc-stack--sm">
    <p className="tc-card__sub">Tín hiệu công khai cấp khu · cùng ngành, tuần trước. Chưa có vị trí đối thủ theo cụm.</p>
    {competitors.length ? competitors.map(signal => <div className="tc-row tc-row--between tc-dms-rival" key={signal.companyId}><span><Icon name="store" size="sm" /> {signal.name}</span><span className="tc-muted">{number(signal.activeOutletCount)} điểm</span></div>) : <p className="tc-card__sub">Chưa có đối thủ công khai trong khu.</p>}
  </div>
  const priceCard = <Card title="Chỉ số giá chung · cả ngành" subtitle="Một hệ số trên giá tham chiếu, giữ từ tuần trước">
    <div className="tc-stack">
      <Segmented label="Preset giá" disabled={!editable} value={String(indexBps)} options={[
        { value: '9500', label: 'Tiết kiệm', sub: '95%' }, { value: '10000', label: 'Cân bằng', sub: '100%' }, { value: '10500', label: 'Cao cấp', sub: '105%' },
      ]} onChange={value => setPrice(Number(value))} />
      <div className="tc-field"><span className="tc-field__label">Tinh chỉnh (95% – 110%)</span><Stepper label="Chỉ số giá chung, phần trăm giá tham chiếu" value={indexBps / 100} min={95} max={110} unit="%" changed={draft.commands.some(command => command.type === 'SET_PRICE_INDEX')} disabled={!editable} onChange={value => setPrice(Math.round(value * 100))} /></div>
      {example ? <dl className="tc-kv"><dt>Ví dụ {example.name}: giá tham chiếu</dt><dd><Money value={example.wholesalePriceVnd} /></dd><dt>Giá chào sỉ sau chỉ số</dt><dd><Money value={priceIndexExample(example.wholesalePriceVnd, indexBps)} /></dd></dl> : <p className="tc-card__sub">Chưa có SKU để minh họa giá.</p>}
      <Locked feature="DMS" stars={1}><Button variant="plain">Giá riêng từng SKU</Button></Locked>
      <p className="tc-card__sub">Cột Giá sỉ trong bảng chỉ để xem. Giá được làm tròn xuống 100đ; giá chính thức do server xác nhận.</p>
    </div>
  </Card>
  const dmsCommands = draft.commands.filter(command => command.type === 'SET_GT_DELIVERY_LIMIT' || command.type === 'SET_PRICE_INDEX' || command.type === 'EXPAND_OUTLETS')

  return <div className="tc-page tc-dms" ref={root}>
    <div className="tc-page__head"><div><h1 className="tc-page__title">DMS · Điều hành kinh doanh</h1><p className="tc-page__sub">{category?.name ?? 'Chưa chọn ngành'} · {region?.name ?? 'Chưa chọn khu'} · {number(state.company.partnerOutletIds.length)} tạp hóa trong {clusters.length} cụm</p></div><Button className="tc-show-phone" onClick={() => setDrawer('map')}><Icon name="map" />Bản đồ</Button></div>
    {state.channels && onOpenChannels && <Button onClick={onOpenChannels}><Icon name="store" />Kênh bán · Cửa hàng, sàn và web riêng</Button>}
    <section id="alerts" aria-labelledby="dms-alerts-title">
      <div className="tc-row tc-row--between"><h2 className="tc-card__title" id="dms-alerts-title">Bản tin ngành · {alerts.length} việc cần xem</h2>{alerts.length > 1 && <Button variant="plain" size="sm" className="tc-show-phone" aria-expanded={showAllAlerts} onClick={() => setShowAllAlerts(value => !value)}>{showAllAlerts ? 'Thu gọn' : `Xem ${alerts.length - 1} việc khác`}<Icon name="chevron" size="sm" /></Button>}</div>
      {alerts.length ? <div className={`tc-alert-list${showAllAlerts ? ' tc-dms-alerts--expanded' : ''}`}>{alerts.map((alert, index) => alert.kind === 'MARKET_EVENT' ? <MarketEventAlert key={`${alert.clusterId}:${alert.skuId}:${alert.kind}`} priority={index + 1} message={alert.message} targetId="dms-market-news" hasNews={editable && Boolean(state.marketNews?.length)} /> : <AlertCard key={`${alert.clusterId}:${alert.skuId}:${alert.kind}`} priority={(index + 1) as 1 | 2 | 3} title={alert.message} body={`${content.clusters.find(cluster => cluster.id === alert.clusterId)?.name ?? alert.clusterId} · ${content.skus.find(sku => sku.id === alert.skuId)?.name ?? alert.skuId}`} action={`Mở ${content.clusters.find(cluster => cluster.id === alert.clusterId)?.name ?? alert.clusterId}`} clusterId={alert.clusterId} active={selected === alert.clusterId} onOpen={openCluster} />)}</div>
        : <EmptyState title={report ? 'Không có cảnh báo ưu tiên' : 'Chưa có báo cáo tuần trước'} text="Xem đơn chờ và điều chỉnh giới hạn giao cho các cụm bên dưới." />}
    </section>
    {editable && <NewsPanel id="dms-market-news" title="Tin thị trường" news={state.marketNews} content={content} />}
    <div className="tc-layout tc-dms-layout">
      <div className="tc-layout__main">
        <Card title="Cụm tạp hóa × SKU" subtitle="Giới hạn giao tối đa theo số tạp hóa đề nghị mua (đơn chờ ÷ 7 ngày, làm tròn lên). Ô viền vàng là thay đổi chưa chốt.">
          {clusters.length && skus.length ? <>
            <div className="tc-hide-phone tc-dms-tables"><div className="tc-table-wrap"><table className="tc-table">
              <caption className="tc-sr-only">Đơn chờ, giới hạn giao, tồn tại quầy, ngày hết hàng tuần trước và giá sỉ theo cụm và SKU</caption>
              <thead><tr><th scope="col">Cụm tạp hóa</th><th scope="col">SKU</th>{sortHeader('openPacks', 'Đơn chờ')}<th scope="col">Giới hạn giao / ngày</th>{sortHeader('shelfStock', 'Tồn tại quầy')}<th scope="col" className="tc-num">Ngày hết hàng<br />tuần trước</th><th scope="col" className="tc-num">Giá sỉ (chỉ xem)</th></tr></thead>
              {clusters.map(cluster => <tbody className={`tc-table__group${selected === cluster.id ? ' tc-table__group--focus' : ''}`} data-dms-cluster={cluster.id} tabIndex={-1} key={cluster.id} aria-label={cluster.name}>
                {(sort ? [...cluster.rows].sort((a, b) => (a[sort.key] - b[sort.key]) * (sort.dir === 'ascending' ? 1 : -1)) : cluster.rows).map((row, index) => <tr key={row.id}>
                  {index === 0 && <td className="tc-table__cluster" rowSpan={cluster.rows.length}><div className="tc-table__name">{cluster.name}</div><div className="tc-table__meta">{cluster.outletCount} tạp hóa</div></td>}
                  <td className="tc-table__sku">{row.skuName}</td><td className="tc-num">{number(row.openPacks)}</td><td>{limitControl(row)}</td><td className="tc-num">{number(row.shelfStock)}</td><td className="tc-num">{stockout(row)}</td><td className="tc-num"><Money value={row.priceVnd} /></td>
                </tr>)}
              </tbody>)}
            </table></div></div>
            <div className="tc-dms-phone tc-stack tc-stack--sm">{clusters.map(cluster => <section className={`tc-cluster${selected === cluster.id ? ' tc-cluster--focus' : ''}`} data-dms-cluster={cluster.id} tabIndex={-1} key={cluster.id} aria-label={cluster.name}><header className="tc-cluster__head"><div><h3 className="tc-cluster__name">{cluster.name}</h3><p className="tc-cluster__meta">{cluster.outletCount} tạp hóa</p></div>{cluster.rows.some(row => (row.stockoutDays ?? 0) > 0) && <Badge tone="danger">Hết hàng tuần trước</Badge>}</header>{mobileRows(cluster, 'dms-phone')}</section>)}</div>
          </> : <EmptyState title="Chưa có cụm đối tác hoặc SKU" text="Chọn khu và ngành để bắt đầu điều hành." />}
        </Card>
        {state.tech && <DmsAdvanced {...dmsAdvancedProps({ state, content, draft, sync: dmsAdvancedSync ?? {
          preview: null, pending: draft.status === 'saving', error: null, rejected: [],
          lockedReason: 'Chưa kết nối kiểm tra nháp DMS nâng cao; các điều khiển tạm khóa.', onRetry: () => {},
        } })} />}
      </div>
      <aside className="tc-layout__rail" aria-label="Công cụ nhanh">
        <div className="tc-hide-phone tc-dms-minimap"><Minimap title={`Bản đồ ${region?.name ?? ''}`} pins={pins} focusClusterId={selected ?? undefined} onSelect={openCluster} onOpenMap={() => setDrawer('map')} />{competitorSignals}</div>
        <div className="tc-dms-price">{priceCard}</div>
        <Card title="Mở rộng cụm tạp hóa"><div className="tc-stack tc-stack--sm">
          <Button disabled={!editable || !region} onClick={() => { if (editable && region) draft.add(CommandSchema.parse({ type: 'EXPAND_OUTLETS', regionId: region.id, budgetVnd: 0 })) }}><Icon name="store" />Mở thêm cụm ở {region?.name ?? 'khu khởi đầu'}</Button>
          <Locked feature="DMS" stars={1}><Button><Icon name="map" />Mở sang khu khác</Button></Locked>
          <p className="tc-card__sub">Bản 0★ chỉ mở cụm tại vùng khởi đầu. Chốt nháp để server kiểm tra; hiện chưa có chi phí mở điểm bán nên lệnh sẽ bị từ chối.</p>
        </div></Card>
        <Card title={`Bản nháp · ${dmsCommands.length} thay đổi DMS`} actions={<Button variant="plain" size="sm" disabled={!editable || !draft.commands.length} onClick={() => clearSharedDraft(() => window.confirm('Hoàn tác toàn bộ nháp DMS, ERP và HRMS?'), draft.clear)}><Icon name="undo" size="sm" />Hoàn tác hết</Button>} footer={<Button variant="plain" disabled={!editable || !draft.commands.length} onClick={draft.undo}><Icon name="undo" />Hoàn tác thay đổi cuối</Button>}>
          <ul className="tc-draft">{dmsCommands.map((command, index) => <li className="tc-draft__item" key={index}>{command.type === 'SET_PRICE_INDEX' ? `Chỉ số giá chung → ${number(command.indexBps / 100)}%` : command.type === 'SET_GT_DELIVERY_LIMIT' ? <span>{content.skus.find(sku => sku.id === command.skuId)?.name} · {content.clusters.find(cluster => cluster.id === command.clusterId)?.name}<br /><span className="tc-draft__to">{number(command.maxPacksPerDay)} gói/ngày</span></span> : 'Mở thêm cụm trong khu · chờ server kiểm tra'}</li>)}</ul>
          {!dmsCommands.length && <p className="tc-card__sub">Chưa có thay đổi DMS. Các chính sách tuần trước được giữ nguyên.</p>}
          <p className="tc-card__sub">Hoàn tác dùng lịch sử nháp chung, gồm cả ERP và HRMS.</p>
        </Card>
      </aside>
    </div>
    {/* Keep native Tab navigation from reaching the shared drawer's modal focus trap. */}
    <div className={drawer === 'map' ? 'tc-dms-map-drawer' : 'tc-dms-cluster-drawer'} onKeyDownCapture={event => { if (event.key === 'Tab') event.stopPropagation() }}>
      <Drawer open={drawer !== null} title={drawer === 'map' ? `Bản đồ ${region?.name ?? ''}` : focused?.name ?? 'Cụm tạp hóa'} subtitle={drawer === 'map' ? 'Chạm cụm để xem kệ và giới hạn giao' : `${focused?.outletCount ?? 0} tạp hóa`} onClose={closeDrawer} footer={<Button variant="primary" onClick={closeDrawer}>Xong</Button>}>
        <div className="tc-stack">
          {drawer === 'map' && <><svg className="tc-map tc-dms-map" viewBox="0 0 320 200" role="group" aria-label={`Các cụm đối tác tại ${region?.name ?? 'khu khởi đầu'}`}><rect className="tc-map__land" width="320" height="200" /><path className="tc-map__water" d="M0 188 L320 186 L320 200 L0 200z" /><g className="tc-map__region tc-map__region--selected"><polygon points="14,16 306,18 312,160 150,156 14,150" /></g><path className="tc-map__road-casing" d="M0 168 L320 172 M200 0 L200 200" /><path className="tc-map__road" d="M0 168 L320 172 M200 0 L200 200" />{pins.map(pin => <MapPin {...pin} key={pin.id} selected={pin.id === selected} onSelect={id => setSelected(id)} />)}</svg>
            <ul className="tc-legend" aria-label="Chú giải bản đồ"><li className="tc-legend__item"><span className="tc-legend__swatch tc-legend__swatch--stockout" />Hết hàng tuần trước (!)</li><li className="tc-legend__item"><span className="tc-legend__swatch tc-legend__swatch--selected" />Đang chọn (viền đậm)</li></ul>{competitorSignals}
            <div className="tc-row tc-row--wrap" aria-label="Chọn cụm">{clusters.map(cluster => <Button key={cluster.id} size="sm" aria-pressed={selected === cluster.id} onClick={() => setSelected(cluster.id)}>{cluster.name}</Button>)}</div>
          </>}
          {focused ? <section className="tc-dms-phone-rows" aria-label={`Điều chỉnh ${focused.name}`}><h3 className="tc-cluster__name">{focused.name}</h3>{mobileRows(focused, 'dms-drawer')}</section> : <EmptyState title="Chọn một cụm trên bản đồ" text="Các thay đổi được giữ trong bản nháp khi đóng bản đồ." />}
        </div>
      </Drawer>
    </div>
  </div>
}
