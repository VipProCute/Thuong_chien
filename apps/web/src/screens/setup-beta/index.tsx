import { useId, useState, type KeyboardEvent } from 'react'
import type { CreateMatchResponse, StartMatchRequest } from '@tc/contracts'
import { ErrorState, Icon, formatVnd, type IconName } from '@tc/ui'
import { getRegionPoints, isReadyShortcut } from '../setup/selectors.ts'
import { setupSeatPar } from './selectors.ts'
import './styles.css'

type PublicContent = CreateMatchResponse['content']
type Storage = PublicContent['categories'][number]['storage']
type Group = 'drink' | 'food' | 'snack' | 'cold' | 'home'
type Traits = NonNullable<PublicContent['regions'][number]['publicProfile']>['traits']
type FactMeter = { label: string; value: string; percent?: number; tone?: 'warn' | 'muted' }
export type SetupBetaProps = {
  content: Pick<PublicContent, 'map' | 'regions' | 'categories' | 'startingCashVnd' | 'startingOutletCount' | 'startingWarehouseCapacityUnits'> & Partial<Pick<PublicContent, 'clusters' | 'outlets' | 'scoringV2'>>
  industryDetails: Record<string, { group: Group; storage: Storage; description?: string; risk?: string }>
  regionDetails?: Record<string, {
    weeklyPurchasingPowerVnd?: number
    storage?: FactMeter[]
    traitLabels?: Partial<Record<keyof Traits, string>>
    traitValueLabels?: Partial<Record<keyof Traits, string>>
    marketNote?: string
  }>
  dataNote?: string
  regionLocks?: Record<string, string>
  industryLocks?: Record<string, Record<string, string>>
  selectedRegionId: string | null
  selectedIndustryId: string | null
  status?: 'ready' | 'loading' | 'error'
  error?: string
  confirmLockReason?: string
  pending?: boolean
  submitted?: boolean
  submitError?: string
  onRetrySubmit?: () => void
  onSelectRegion: (id: string) => void
  onSelectIndustry: (id: string | null) => void
  onConfirm: (selection: StartMatchRequest) => void
  onRetry?: () => void
}

const groups: [Group, string][] = [['drink', 'Đồ uống'], ['food', 'Thực phẩm'], ['snack', 'Ăn vặt và quà'], ['cold', 'Đông lạnh và tươi'], ['home', 'Gia dụng và chăm sóc']]
const storageLabels: Record<Storage, string> = { ambient: 'Khô thường', chilled: 'Giữ mát', frozen: 'Đông lạnh', fresh: 'Tươi' }
const positions: Record<string, [number, number]> = { residential: [205, 150], industrial: [590, 76], central_market: [598, 300], new_urban: [842, 312], suburban: [250, 512] }
// shortcut: schematic warehouse positions from screen 14; use public warehouse coordinates when available.
const warehouses: Record<string, [number, number]> = { residential: [95, 118], industrial: [535, 128], central_market: [548, 270], new_urban: [770, 285], suburban: [112, 518] }
const traitLabels: Record<keyof Traits, string> = { shiftBuying: 'Mua theo ca', priceSensitivity: 'Nhạy giá', outletDensity: 'Mật độ tạp hóa', localSupply: 'Nguồn địa phương' }
const levels = { HIGH: 'Cao', MID: 'Vừa', LOW: 'Thấp' }

function SetupIcon({ name }: { name: IconName | 'search' | 'thermo' | 'snow' | 'leaf' }) {
  if (!['search', 'thermo', 'snow', 'leaf'].includes(name)) return <Icon name={name as IconName} />
  return <svg className="tc-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    {name === 'search' ? <><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></> : <path d={name === 'thermo' ? 'M10 14V5a2 2 0 014 0v9a4 4 0 11-4 0z' : name === 'snow' ? 'M12 3v18M4.5 7.5l15 9M19.5 7.5l-15 9' : 'M5 19c0-8 5-14 15-14 0 10-6 15-14 15M5 19l8-8'} />}
  </svg>
}
const storageIcons = { ambient: 'box', chilled: 'thermo', frozen: 'snow', fresh: 'leaf' } as const

function Meter({ label, value, percent, tone }: FactMeter) {
  return <div className="tc-trait">
    <span className="tc-trait__label">{label}</span>
    <div className="tc-bar" role="img" aria-label={`${label}: ${value}${percent === undefined ? '' : ` (${percent.toLocaleString('vi-VN')}%)`}`} title={`${label}: ${value}`} tabIndex={0}>
      {percent !== undefined && <span className={`tc-bar__fill${tone ? ` tc-bar__fill--${tone}` : ''}`} style={{ width: `${Math.max(0, Math.min(100, percent))}%` }} />}
    </div>
    <span className="tc-trait__value">{value}</span>
  </div>
}

export default function SetupBeta({ content, industryDetails, regionDetails = {}, dataNote = 'Hộ, sức mua, thuê kho của 3 khu mới là giả định thiết kế, chưa hiệu chỉnh.', regionLocks = {}, industryLocks = {}, selectedRegionId, selectedIndustryId, status = 'ready', error, confirmLockReason, pending = false, submitted = false, submitError, onRetrySubmit, onSelectRegion, onSelectIndustry, onConfirm, onRetry }: SetupBetaProps) {
  const id = useId()
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<Group | 'all'>('all')
  const [storage, setStorage] = useState<Storage[]>([])
  const selectedRegion = content.regions.find(r => r.id === selectedRegionId)
  const industryLock = selectedRegionId && selectedIndustryId ? industryLocks[selectedRegionId]?.[selectedIndustryId] : undefined
  const selectedIndustry = !industryLock ? content.categories.find(c => c.id === selectedIndustryId) : undefined
  const details = selectedRegion ? regionDetails[selectedRegion.id] : undefined
  const lockForRegion = (region: PublicContent['regions'][number]) => regionLocks[region.id] || (!region.open ? 'Khu chưa mở' : undefined)
  const reason = pending ? 'Đang gửi lựa chọn…' : status === 'loading' ? 'Đang tải dữ liệu' : status === 'error' ? 'Chưa tải được dữ liệu' : confirmLockReason || (!selectedRegion ? 'Hãy chọn khu' : lockForRegion(selectedRegion)) || industryLock || (!selectedIndustry ? 'Hãy chọn ngành' : undefined)
  const confirm = () => { if (!reason && selectedRegion && selectedIndustry) onConfirm({ regionId: selectedRegion.id, categoryId: selectedIndustry.id }) }
  const chooseRegion = (region: PublicContent['regions'][number]) => {
    if (lockForRegion(region) || status !== 'ready' || pending) return
    onSelectRegion(region.id)
    if (selectedIndustryId && industryLocks[region.id]?.[selectedIndustryId]) onSelectIndustry(null)
  }
  const clearFilters = () => { setQuery(''); setGroup('all'); setStorage([]) }
  const filtered = content.categories.filter(c => {
    const detail = industryDetails[c.id]
    return `${c.id} ${c.name}`.toLocaleLowerCase('vi').includes(query.trim().toLocaleLowerCase('vi')) && (group === 'all' || detail?.group === group) && (!storage.length || storage.includes(detail?.storage ?? c.storage))
  })
  const pins = (content.clusters ?? []).filter(cluster => cluster.regionId === selectedRegionId).flatMap(cluster => {
    const outlets = (content.outlets ?? []).filter(outlet => outlet.clusterId === cluster.id)
    const position = cluster.position ?? (outlets.length ? { x: outlets.reduce((sum, outlet) => sum + outlet.position.x, 0) / outlets.length, y: outlets.reduce((sum, outlet) => sum + outlet.position.y, 0) / outlets.length } : undefined)
    return position && outlets.length ? [{ ...cluster, x: position.x / content.map.width * 1000, y: position.y / content.map.height * 700, count: outlets.length }] : []
  })

  return <div className="tcb-setup-viewport" onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
    if (!event.nativeEvent.isComposing && isReadyShortcut(event)) { event.preventDefault(); confirm() }
  }}>
    <div className="tc-subbar tc-subbar--keep">
      <h1 className="tc-subbar__title">Chọn khu và ngành</h1>
      <div className="tc-subbar__end"><span className="tc-subbar__hint">Các bên chốt kín, công bố đồng thời. Bạn được đổi cả hai lựa chọn trước khi bấm Sẵn sàng.</span><div className="tcb-confirm">
        <button type="button" className={`tc-ready tc-ready--${submitted ? 'confirmed' : 'idle'}`} disabled={!!reason} aria-busy={pending} aria-pressed={submitted} aria-describedby={reason ? `${id}-confirm` : undefined} onClick={confirm}><Icon name="check" /><span className="tc-ready__label">{pending ? 'Đang gửi…' : submitted ? 'Đổi lựa chọn' : 'Sẵn sàng'}</span><kbd className="tc-kbd tc-ready__hint">Enter</kbd></button>
        {reason && <span id={`${id}-confirm`} className="tcb-confirm-reason">{reason}</span>}
      </div></div>
    </div>
    <div className="tcb-setup">
      {submitError && onRetrySubmit && <fieldset disabled={pending} className="tcb-submit-error"><ErrorState title="Không thể cập nhật lựa chọn" text={submitError} onRetry={onRetrySubmit} /></fieldset>}
      {submitted && <p className="tcb-note" role="status">Đã chốt khu và ngành — chờ người chơi khác. Bạn vẫn có thể đổi lựa chọn trước khi mọi bên chốt.</p>}
      <div className="tcb-choice" role="status" aria-live="polite" aria-label="Lựa chọn của bạn">
        <span className="tcb-choice__item"><span className="tc-muted">Khu</span><b>{selectedRegion?.name ?? 'Chưa chọn'}</b></span>
        <span className="tcb-choice__item"><span className="tc-muted">Ngành</span><b>{selectedIndustry ? `${selectedIndustry.id} · ${selectedIndustry.name}` : 'Chưa chọn ngành'}</b></span>
        <span className="tcb-choice__item"><span className="tc-muted">Độ dài trận</span><span className="tc-badge tc-badge--info"><Icon name="clock" size="sm" />52 tuần · 4 quý</span></span>
      </div>
      {status === 'loading' ? <section className="tc-card" aria-busy="true" aria-label="Đang tải"><header className="tc-card__head"><h2 className="tc-card__title">Đang tải dữ liệu khu và ngành</h2><span className="tc-spinner" role="status" aria-label="Đang tải" /></header><div className="tc-card__body tcb-skel-row" aria-hidden="true"><div className="tc-skeleton tc-skeleton--block" /><div className="tc-skeleton" /><div className="tc-skeleton tc-skeleton--short" /><div className="tc-skeleton" /></div></section> : status === 'error' ? <section className="tc-card"><div className="tc-state tc-state--error" role="alert"><span className="tc-state__icon"><Icon name="alert" /></span><h2 className="tc-state__title">Không tải được danh sách ngành</h2><p className="tc-state__text">{error || 'Lựa chọn khu của bạn vẫn được giữ. Kiểm tra mạng rồi thử lại.'}</p><button className="tc-btn tc-btn--primary" type="button" disabled={!onRetry} aria-describedby={!onRetry ? `${id}-retry` : undefined} onClick={onRetry}><Icon name="undo" size="sm" />Thử lại</button>{!onRetry && <p className="tc-state__text" id={`${id}-retry`}>Chưa thể thử lại. Vui lòng mở lại màn chọn khu.</p>}</div></section> : <>
        <div className="tcb-setup__top">
          <section className="tc-map-card tcb-map" aria-label={`Bản đồ thành phố ${content.map.name}, ${content.regions.length} khu`}>
            {content.regions.length === 0 ? <div className="tc-state tc-state--empty"><span className="tc-state__icon"><Icon name="map" /></span><h2 className="tc-state__title">Chưa có khu vực</h2><p className="tc-state__text">Danh sách khu vực chưa sẵn sàng.</p></div> : <div className="tc-map-card__canvas"><div className="tc-map__stage">
              <svg className="tc-map" viewBox="0 0 1000 700" preserveAspectRatio="none" aria-hidden="true" focusable="false"><rect className="tc-map__land" width="1000" height="700" /><path className="tc-map__water" d="M0 612 L1000 604 L1000 700 L0 700z" /><path className="tc-map__river-edge" d="M405 -10 C440 100 485 160 462 250 S455 420 500 500 S520 600 540 660" /><path className="tc-map__river" d="M405 -10 C440 100 485 160 462 250 S455 420 500 500 S520 600 540 660" />{['M0 232 L1000 240', 'M705 0 C712 200 690 420 700 640', 'M0 455 L1000 462', 'M120 440 C200 340 300 290 420 245'].map(d => <g key={d}><path className="tc-map__road-casing" d={d} /><path className="tc-map__road" d={d} /></g>)}</svg>
              <svg className="tc-map tc-map--with-art" viewBox="0 0 1000 700" preserveAspectRatio="none" role="group" aria-label="Chọn khu trên bản đồ">
                <defs><pattern id={`${id}-hatch`} width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="10" height="10" fill="var(--tc-map-land)" /><path d="M0 0v10" stroke="var(--tc-border-control)" strokeWidth="4" /></pattern></defs>
                {content.regions.map(region => {
                  const points = getRegionPoints(region.id)
                  const position = positions[region.id]
                  if (!points || !position) return null
                  const locked = lockForRegion(region)
                  const selected = region.id === selectedRegionId
                  return <g key={region.id} className={`tc-map__region tc-map__region--${locked ? 'locked' : 'open'}${selected ? ' tc-map__region--selected' : ''}`} role={locked ? 'img' : 'button'} tabIndex={locked ? undefined : 0} aria-pressed={locked ? undefined : selected} aria-label={`${region.name}, ${region.outletCount} tạp hóa${locked ? `. ${locked}` : selected ? ', đã chọn' : '. Chạm để xem chi tiết'}`} {...(!locked && { onClick: () => chooseRegion(region), onKeyDown: (event: KeyboardEvent<SVGGElement>) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); chooseRegion(region) } } })}>
                    <polygon points={points} style={locked ? { fill: `url(#${id}-hatch)` } : undefined} /><text className="tc-map__label" x={position[0]} y={position[1]}>{region.name}</text><text className="tc-map__sub" x={position[0]} y={position[1] + 22}>{locked ? '🔒 Khu chưa mở' : `${selected ? '✓ Đã chọn · ' : ''}${region.outletCount} tạp hóa`}</text>
                  </g>
                })}
                {content.regions.map(region => { const position = warehouses[region.id]; return position && <g className="tc-kho" key={region.id} transform={`translate(${position.join(' ')})`} role="img" aria-label={`Kho xuất phát ${region.name}, vị trí minh họa`}><rect className="tc-kho__box" x="-13" y="-13" width="26" height="26" rx="5" /><text className="tc-kho__text" y="5">K</text></g> })}
                {pins.map(pin => <g className="tc-pin" key={pin.id} transform={`translate(${pin.x} ${pin.y})`} role="img" aria-label={`Cụm ${pin.name}, ${pin.count} tạp hóa`}><circle className="tc-pin__ring" r="20" /><circle className="tc-pin__dot" r="15" /><text className="tc-pin__count" y="5">{pin.count}</text><text className="tc-pin__label" y="38">{pin.name}</text></g>)}
              </svg>
            </div></div>}
            {content.regions.filter(region => lockForRegion(region)).map(region => <p className="tcb-region-reason" id={`${id}-${region.id}-lock`} key={region.id}><Icon name="lock" size="sm" />{region.name}: {lockForRegion(region)}</p>)}
            <div className="tcb-region-tabs" role="group" aria-label="Chọn khu">{content.regions.map(region => { const lock = lockForRegion(region); return <button key={region.id} type="button" className="tc-chip" disabled={!!lock || pending} aria-describedby={lock ? `${id}-${region.id}-lock` : undefined} aria-pressed={region.id === selectedRegionId} onClick={() => chooseRegion(region)}>{region.name}</button> })}</div>
            <div className="tc-map-card__legend"><ul className="tc-legend" aria-label="Chú giải"><li className="tc-legend__item"><span className="tc-legend__swatch tc-legend__swatch--selected" />Khu đang chọn</li><li className="tc-legend__item"><span className="tc-legend__swatch" />Cụm tạp hóa (số tạp hóa)</li><li className="tc-legend__item"><span className="tc-legend__swatch tc-legend__swatch--kho" />Kho xuất phát</li><li className="tc-legend__item"><span className="tc-badge tc-badge--info">Vị trí đối thủ chỉ hiện sau khi mọi bên chốt</span></li></ul></div>
          </section>
          <aside className="tcb-facts" aria-label="Chi tiết khu đã chọn">
            {selectedRegion ? <>
              <section className="tc-card tc-card--primary"><header className="tc-card__head"><div><h2 className="tc-card__title">{selectedRegion.name}</h2><p className="tc-card__sub">{lockForRegion(selectedRegion) || 'Khu đang mở'} · trận 52 tuần</p></div><span className="tc-badge tc-badge--primary"><Icon name="check" size="sm" />Đang chọn</span></header><div className="tc-card__body tc-stack"><dl className="tc-kv">
                <dt>Số khách (hộ)</dt><dd>≈ {selectedRegion.households.toLocaleString('vi-VN')} hộ</dd><dt>Sức mua ước tính</dt><dd>{details?.weeklyPurchasingPowerVnd !== undefined ? `${formatVnd(details.weeklyPurchasingPowerVnd)}/tuần` : selectedRegion.publicProfile ? levels[selectedRegion.publicProfile.purchasingPower] : 'Chưa có dữ liệu'}</dd><dt>Tạp hóa trong khu</dt><dd>{selectedRegion.outletCount} (bạn bắt đầu với {content.startingOutletCount})</dd><dt>Tiền thuê kho</dt><dd>{formatVnd(selectedRegion.weeklyRentVnd)}/tuần</dd><dt>Kho xuất phát</dt><dd>{selectedRegion.publicProfile?.warehouseName ?? 'Chưa có dữ liệu'} · {content.startingWarehouseCapacityUnits.toLocaleString('vi-VN')} đơn vị</dd><dt>Giao hàng</dt><dd>{selectedRegion.publicProfile?.deliveryNote ?? 'Chưa có dữ liệu'}</dd>
              </dl><hr className="tc-divider" /><h3 className="tc-field__label">Nhóm khách</h3><div className="tc-stack tc-stack--sm">{selectedRegion.publicProfile?.customerGroups.map(g => <Meter key={g.name} label={g.name} value={`${(g.shareBps / 100).toLocaleString('vi-VN')}%`} percent={g.shareBps / 100} />) ?? <p className="tc-card__sub">Chưa có dữ liệu</p>}</div></div></section>
              <section className="tc-card"><header className="tc-card__head"><h2 className="tc-card__title">Hạ tầng bảo quản tại tạp hóa</h2><span className="tc-badge tc-badge--info">Quyết định ngành lạnh</span></header><div className="tc-card__body tc-stack tc-stack--sm">{details?.storage?.length ? details.storage.map(item => <Meter key={item.label} {...item} />) : <p className="tc-card__sub">Chưa có dữ liệu</p>}<p className="tc-card__sub">Ngành giữ mát, đông lạnh và hàng tươi chỉ bán được ở điểm có đủ hạ tầng; thiếu hạ tầng thì ngành bị khóa.</p></div></section>
              <section className="tc-card"><header className="tc-card__head"><h2 className="tc-card__title">Đặc điểm thị trường</h2><span className="tc-badge tc-badge--info">Thẻ khu</span></header><div className="tc-card__body tc-stack">{selectedRegion.publicProfile ? (Object.entries(selectedRegion.publicProfile.traits) as [keyof Traits, number][]).map(([key, value]) => <Meter key={key} label={details?.traitLabels?.[key] ?? traitLabels[key]} value={details?.traitValueLabels?.[key] ?? `${value}/100`} percent={value} tone={key === 'priceSensitivity' ? 'warn' : key === 'localSupply' ? 'muted' : undefined} />) : <p className="tc-card__sub">Chưa có dữ liệu</p>}{details?.marketNote && <p className="tc-card__sub">{details.marketNote}</p>}</div></section>
            </> : <section className="tc-card"><div className="tc-state tc-state--empty"><span className="tc-state__icon"><Icon name="map" /></span><h2 className="tc-state__title">Chọn khu để xem chi tiết</h2><p className="tc-state__text">Chạm một khu đang mở trên bản đồ.</p></div></section>}
            {dataNote && <p className="tcb-note"><b>Số liệu minh họa.</b> {dataNote}</p>}
          </aside>
        </div>
        <section className="tc-card" aria-labelledby={`${id}-picker`}>
          <header className="tc-card__head"><div><h2 className="tc-card__title" id={`${id}-picker`}>Chọn ngành</h2><p className="tc-card__sub">{content.categories.length} ngành trên cùng bản đồ · NPC được chọn trùng ngành với bạn</p></div><span className="tc-badge tc-badge--info"><Icon name="info" size="sm" />Nhãn hợp khu đổi theo khu bạn chọn</span></header>
          <div className="tcb-picker__bar"><div className="tcb-picker__row"><div className="tcb-search"><label className="tc-sr-only" htmlFor={`${id}-search`}>Tìm ngành</label><SetupIcon name="search" /><input id={`${id}-search`} className="tc-input" type="search" autoComplete="off" placeholder="Tìm ngành hoặc mã, ví dụ: mì, C07" value={query} onChange={event => setQuery(event.target.value)} /></div><span className="tcb-picker__count" role="status" aria-live="polite">{filtered.length}/{content.categories.length} ngành</span></div>
            <div className="tcb-picker__row tcb-picker__row--scroll" role="group" aria-label="Lọc theo nhóm"><span className="tc-field__label">Nhóm</span>{([['all', 'Tất cả'], ...groups] as const).map(([value, label]) => <button className="tc-chip" type="button" key={value} aria-pressed={group === value} onClick={() => setGroup(value)}>{label}</button>)}</div>
            <div className="tcb-picker__row tcb-picker__row--scroll" role="group" aria-label="Lọc theo cách bảo quản"><span className="tc-field__label">Bảo quản</span>{(Object.entries(storageLabels) as [Storage, string][]).map(([value, label]) => <button className="tc-chip" type="button" key={value} aria-pressed={storage.includes(value)} onClick={() => setStorage(old => old.includes(value) ? old.filter(item => item !== value) : [...old, value])}><SetupIcon name={storageIcons[value]} />{label}</button>)}</div>
          </div>
          <div className="tcb-picker__body">{filtered.length === 0 ? <div className="tc-state tc-state--empty tcb-empty"><span className="tc-state__icon"><SetupIcon name="search" /></span><h3 className="tc-state__title">Không có ngành phù hợp</h3><p className="tc-state__text">{content.categories.length ? 'Thử bỏ bớt bộ lọc hoặc gõ tên khác.' : 'Danh sách ngành chưa sẵn sàng.'}</p><button type="button" className="tc-btn" onClick={clearFilters}>Xóa bộ lọc</button></div> : <div className="tcb-ind-grid tc-category-list" role="radiogroup" aria-labelledby={`${id}-picker`}>{filtered.map(category => {
            const detail = industryDetails[category.id]
            const lock = selectedRegionId ? industryLocks[selectedRegionId]?.[category.id] : undefined
            const fit = selectedRegionId ? category.publicProfile?.regionFit[selectedRegionId] : undefined
            const store = detail?.storage ?? category.storage
            const par = setupSeatPar(content, selectedRegion?.id ?? null, category.id)
            const [solo, pair, triple] = par?.map(row => row.profitVnd) ?? []
            const crowding = solo !== undefined && solo > 0 && pair !== undefined && triple !== undefined ? (pair <= 0 ? 2 : triple <= 0 ? 3 : undefined) : undefined
            return <label className="tc-category tcb-ind" key={category.id}><input className="tc-category__input" type="radio" name={`${id}-industry`} value={category.id} checked={selectedIndustry?.id === category.id} disabled={!!lock || pending} aria-disabled={lock || pending ? true : undefined} aria-labelledby={`${id}-${category.id}-name`} aria-describedby={`${id}-${category.id}-meta${par ? ` ${id}-${category.id}-par` : ''}${crowding ? ` ${id}-${category.id}-crowding` : ''}${lock ? ` ${id}-${category.id}-reason` : ''}`} onChange={() => { if (!lock && !pending) onSelectIndustry(category.id) }} /><span className="tc-category__body"><span className="tcb-ind__top"><span className="tcb-code">{category.id}</span><span className="tc-category__name" id={`${id}-${category.id}-name`}>{category.name}</span></span><span className="tc-category__meta" id={`${id}-${category.id}-meta`}>{detail?.description ?? category.publicProfile?.buyingPattern ?? 'Chưa có dữ liệu'}</span><span className="tc-category__tags"><span className={`tc-badge tcb-store tcb-store--${store}`}><SetupIcon name={storageIcons[store]} />{storageLabels[store]}</span>{lock ? <span className="tc-badge tcb-fit tcb-fit--no"><Icon name="lock" />Chưa hỗ trợ</span> : fit && <span className={`tc-badge tcb-fit tcb-fit--${fit === 'HIGH' ? 'good' : fit === 'MID' ? 'ok' : 'poor'}`}><Icon name={fit === 'HIGH' ? 'check' : fit === 'MID' ? 'minus' : 'alert'} />{fit === 'HIGH' ? 'Hợp khu này' : fit === 'MID' ? 'Vừa' : 'Ít hợp'}</span>}{detail?.risk && <span className="tc-badge tc-badge--warn">Rủi ro: {detail.risk}</span>}</span>{par && <span className="tcb-seat-par"><span className="tcb-seat-par__details" id={`${id}-${category.id}-par`}>
              <b>Điểm chuẩn ghế</b>
              {par.map(row => <span className="tcb-seat-par__row" key={row.occupancy}><span>{row.occupancy} công ty</span>{' '}<span>{row.profitVnd === undefined ? 'Chưa có dữ liệu' : formatVnd(row.profitVnd)}</span></span>)}
              <span className="tc-category__meta">Hạng cuối trận so lợi nhuận của bạn với điểm chuẩn của đúng ghế này, không so tuyệt đối giữa các ngành</span>
              </span>{crowding && <span className="tc-category__meta" id={`${id}-${category.id}-crowding`}><span className="tc-badge tc-badge--warn"><Icon name="alert" size="sm" />Ghế dễ chật</span>{`: khi có từ ${crowding} công ty cùng khu và ngành, mức lãi tham chiếu cả năm là âm. Một mình vẫn có lãi; đây không phải cam kết lợi nhuận.`}</span>}
            </span>}{lock && <span className="tcb-ind__reason" id={`${id}-${category.id}-reason`}><Icon name="lock" />{lock}</span>}</span></label>
          })}</div>}</div>
          <footer className="tc-card__foot"><span className="tc-card__sub"><Icon name="lock" size="sm" /> Ngành bị khóa luôn ghi lý do; chuyển ngành sau đó vẫn được.</span></footer>
        </section>
      </>}
    </div>
  </div>
}
