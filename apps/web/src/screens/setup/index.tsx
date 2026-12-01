import { useEffect, useState, type KeyboardEvent } from 'react'
import { Badge, MapPin, formatVnd } from '@tc/ui'
import { startMatch, ApiError } from '../../api/client.ts'
import type { ScreenProps } from '../types.ts'
import { canStartMatch, getClusterPins, getOpenRegions, getRegionPoints, getWarehouseMarker, isReadyShortcut, levelLabel, sharePercent, wholesaleMargin } from './selectors.ts'
import { effectPhrase, seasonBands, seasonRows } from './seasons.ts'
import { matchWeeks } from '../../shell/duration.ts'
import SeasonCalendar from '../../shell/SeasonCalendar.tsx'
import './styles.css'

const lockedDescriptions: Record<string, string> = {
  central_market: 'Chợ Trung Tâm', new_urban: 'Đô Thị Mới', suburban: 'Ven Đô',
}

export default function SetupScreen(props: ScreenProps) {
  const yourPick = props.view.state.room?.yourPick
  const [selectedRegionId, setSelectedRegionId] = useState<string | null>(yourPick?.regionId ?? (props.view.state.room ? null : props.view.state.company.regionId))
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(yourPick?.categoryId ?? (props.view.state.room ? null : props.view.state.company.categoryId))
  const [selectionTouched, setSelectionTouched] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [artFailed, setArtFailed] = useState(false)
  const regions = props.content.regions
  const openRegions = getOpenRegions(props.content)
  const pins = getClusterPins(props.content)
  const selectedRegion = regions.find(region => region.id === selectedRegionId)
  const selectedCategory = props.content.categories.find(category => category.id === selectedCategoryId)
  const canStart = canStartMatch(selectedRegionId, selectedCategoryId)
  const seatConfirmed = Boolean(props.view.state.room?.seats.find(seat => seat.you)?.ready)
  useEffect(() => {
    if (yourPick && !selectionTouched) {
      setSelectedRegionId(yourPick.regionId)
      setSelectedCategoryId(yourPick.categoryId)
    }
  }, [yourPick?.regionId, yourPick?.categoryId, selectionTouched])
  const chooseRegion = (regionId: string) => {
    setSelectionTouched(true)
    setSelectedRegionId(regionId)
    setError(null)
  }
  const submit = async () => {
    if (!canStart || pending || !selectedRegionId || !selectedCategoryId) return
    setPending(true)
    setError(null)
    try {
      await startMatch(props.view.state.matchId, { regionId: selectedRegionId, categoryId: selectedCategoryId })
      await props.refresh()
    } catch (cause) {
      setError(cause instanceof ApiError || cause instanceof Error ? cause.message : 'Không thể bắt đầu trận đấu. Vui lòng thử lại.')
    } finally {
      setPending(false)
    }
  }

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (!event.isComposing && isReadyShortcut(event)) { event.preventDefault(); void submit() }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  })

  const warehouse = selectedRegion && getWarehouseMarker(selectedRegion.id)
  const totalWeeks = matchWeeks(props.view.state)
  const bands = seasonBands(props.content.seasons ?? [], props.view.state.startWeekOfYear, totalWeeks)
  return <>
    <div className="tc-subbar tc-subbar--keep">
      <h1 className="tc-subbar__title">Chọn khu và ngành</h1>
      <div className="tc-subbar__end"><span className="tc-subbar__hint">Các bên chốt kín, công bố đồng thời. Bạn được đổi cả hai lựa chọn trước khi bấm Sẵn sàng.</span>
        <button type="button" className="tc-ready tc-ready--idle" aria-pressed={seatConfirmed} disabled={!canStart || pending} onClick={() => void submit()}><svg className="tc-icon" aria-hidden="true"><use href="#i-check" /></svg><span className="tc-ready__label">{pending ? 'Đang bắt đầu…' : seatConfirmed ? 'Đổi lựa chọn' : 'Sẵn sàng'}</span><kbd className="tc-kbd tc-ready__hint">Enter</kbd></button>
      </div>
    </div>
    {error && <p className="tc-text-danger" role="alert">{error}</p>}
    <div className="tc-setup">
    <div className="tc-setup__left">
      <section className="tc-map-card" aria-label={`Bản đồ thành phố ${props.content.map.name}`}>
        <div className="tc-map-card__canvas"><div className="tc-map__stage">
          <svg className="tc-map" viewBox="0 0 1000 700" preserveAspectRatio="none" aria-hidden="true" focusable="false">
            <defs>
              <path id="road-ngang" d="M0 232 L1000 240" /><path id="road-doc" d="M705 0 C712 200 690 420 700 640" />
              <path id="road-nam" d="M0 455 L1000 462" /><path id="road-cheo" d="M120 440 C200 340 300 290 420 245" />
            </defs>
            <rect className="tc-map__land" width="1000" height="700" />
            <path className="tc-map__water" d="M0 612 L1000 604 L1000 700 L0 700z" />
            <path className="tc-map__river-edge" d="M405 -10 C440 100 485 160 462 250 S455 420 500 500 S520 600 540 660" />
            <path className="tc-map__river" d="M405 -10 C440 100 485 160 462 250 S455 420 500 500 S520 600 540 660" />
            {['road-ngang', 'road-doc', 'road-nam', 'road-cheo'].map(id => <use key={`${id}-casing`} href={`#${id}`} className="tc-map__road-casing" />)}
            {['road-ngang', 'road-doc', 'road-nam', 'road-cheo'].map(id => <use key={id} href={`#${id}`} className="tc-map__road" />)}
          </svg>
          {!artFailed && <img className="tc-map__art" src="/assets/an-phu-map.webp" alt="" onError={() => setArtFailed(true)} />}
          <svg className="tc-map tc-map--with-art" viewBox="0 0 1000 700" preserveAspectRatio="none" role="group" aria-label={`Bản đồ ${props.content.map.name}: ${openRegions.length} khu đang mở, ${regions.length - openRegions.length} khu chưa mở`}>
            <defs><pattern id="tc-hatch" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="10" height="10" fill="#ddd5bf" /><path d="M0 0v10" stroke="#cfc6ae" strokeWidth="4" /></pattern></defs>
            {regions.map(region => {
              const points = getRegionPoints(region.id)
              if (!points) return null
              const selected = region.id === selectedRegionId
              const residential = region.id === 'residential'
              const labelX = residential ? 205 : region.id === 'industrial' ? 590 : region.id === 'central_market' ? 590 : region.id === 'new_urban' ? 840 : 250
              const labelY = residential ? 150 : region.id === 'industrial' ? 76 : region.id === 'central_market' ? 322 : region.id === 'new_urban' ? 335 : 530
              return <g key={region.id} className={`tc-map__region ${region.open ? 'tc-map__region--open' : 'tc-map__region--locked'}${selected ? ' tc-map__region--selected' : ''}`}
                {...(region.open ? { tabIndex: 0, role: 'button', 'aria-pressed': selected, 'aria-label': `${region.name}, đang mở${selected ? ', đã chọn' : '. Chạm để xem chi tiết'}`, onClick: () => chooseRegion(region.id), onKeyDown: (event: KeyboardEvent<SVGGElement>) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); chooseRegion(region.id) } } } : { role: 'img', 'aria-label': `${region.name}, chưa mở trong kịch bản này` })}>
                <polygon points={points} />
                <text className="tc-map__label" x={labelX} y={labelY}>{region.name}</text>
                <text className="tc-map__sub" x={labelX} y={labelY + 22}>{region.open ? (selected ? `Đã chọn · ${region.outletCount} tạp hóa` : 'Đang mở · chạm để xem') : 'Chưa mở'}</text>
                {!region.open && <g className="tc-map__lock" transform={`translate(${labelX} ${labelY + 50})`}><rect x="-8" y="-2" width="16" height="12" rx="2" /><path d="M-5 -2v-4a5 5 0 0110 0v4" /></g>}
              </g>
            })}
            {warehouse && <g className="tc-kho" transform={`translate(${warehouse.x} ${warehouse.y})`} role="img" aria-label="Kho xuất phát, vị trí minh họa"><rect className="tc-kho__box" x="-13" y="-13" width="26" height="26" rx="5" /><text className="tc-kho__text" y="5">K</text></g>}
            {selectedRegion && pins.filter(pin => props.content.clusters.find(cluster => cluster.id === pin.id)?.regionId === selectedRegion.id).map(pin => <MapPin key={pin.id} {...pin} x={pin.x} y={pin.y} onSelect={() => chooseRegion(selectedRegion.id)} />)}
          </svg>
        </div></div>
        <div className="tc-setup-map-footer">
          <div className="tc-map__hint"><Badge tone="info">Vị trí đối thủ chỉ hiện sau khi mọi bên chốt</Badge></div>
          <div className="tc-map-card__legend"><ul className="tc-legend" aria-label="Chú giải">
            <li className="tc-legend__item"><span className="tc-legend__swatch tc-legend__swatch--selected" />Khu đang chọn</li>
            <li className="tc-legend__item"><span className="tc-legend__swatch" />Cụm tạp hóa (số tạp hóa)</li>
            <li className="tc-legend__item"><span className="tc-legend__swatch tc-legend__swatch--kho" />Kho xuất phát</li>
            <li className="tc-legend__item"><span className="tc-legend__swatch tc-legend__swatch--locked" />Khu chưa mở</li>
          </ul></div>
        </div>
      </section>
      {totalWeeks > 12 ? <SeasonCalendar state={props.view.state} content={props.content} /> : bands.length > 0 && <section className="tc-card tc-season" aria-labelledby="season-title">
        <header className="tc-card__head"><div><h2 className="tc-card__title" id="season-title">Mùa vụ trong trận</h2><p className="tc-card__sub">{totalWeeks} tuần kinh doanh</p></div></header>
        <div className="tc-card__body tc-season__body">
          <div className="tc-season__weeks" aria-hidden="true">{Array.from({ length: totalWeeks }, (_, i) => <span key={i}>T{i + 1}</span>)}</div>
          {seasonRows(bands).map(({ name, season, bands: group }) => {
            const categories = (season.scope.categoryIds ?? []).map(id => props.content.categories.find(category => category.id === id)?.name ?? id)
            const effects = season.effects.map(effect => effectPhrase(effect, categories)).join(' · ')
            const weeks = group.map(({ start, end }) => `T${start}${end !== start ? `–T${end}` : ''}`).join(', ')
            return <div className="tc-season__row" key={name}>
              {group.map(({ start, end }) => <div className="tc-season__band" key={start} style={{ gridColumn: `${start} / ${end + 1}`, gridRow: 1 }} aria-label={`${name}, tuần ${start} đến ${end}: ${effects}`} title={effects}><span>{name}</span></div>)}
              <p className="tc-season__details">{name} · {weeks} · {effects}</p>
            </div>
          })}
        </div>
      </section>}
      <section aria-labelledby="cat-title">
        <div className="tc-row tc-row--between"><h2 className="tc-card__title" id="cat-title">Chọn ngành</h2><span className="tc-card__sub">{props.content.categories.length} ngành của bản chơi thử {totalWeeks} tuần</span></div>
        <div className="tc-category-list" role="radiogroup" aria-labelledby="cat-title">
          {props.content.categories.map(category => {
            const fit = selectedRegionId ? category.publicProfile?.regionFit[selectedRegionId] : undefined
            const margin = wholesaleMargin(props.content, category.id)
            return <label className="tc-category" key={category.id}>
              <input className="tc-category__input" type="radio" name="nganh" value={category.id} checked={selectedCategoryId === category.id} onChange={() => { setSelectionTouched(true); setSelectedCategoryId(category.id); setError(null) }} />
              <span className="tc-category__body"><span className="tc-category__name">{category.name}</span><span className="tc-category__meta">Nhịp mua: {category.publicProfile?.buyingPattern ?? '—'} · biên sỉ: {margin === undefined ? '—' : `${margin.toLocaleString('vi-VN', { maximumFractionDigits: 2 })}%`}</span><span className="tc-category__tags">{category.storage === 'chilled' && <Badge tone="info">Cần bảo quản lạnh</Badge>}<Badge tone={fit === 'HIGH' ? 'ok' : fit === 'MID' ? 'warn' : fit === 'LOW' ? 'danger' : undefined}>Độ phù hợp: {levelLabel(fit, true)}</Badge></span></span>
            </label>
          })}
        </div>
      </section>
    </div>
    <aside className="tc-setup__side" aria-label="Chi tiết khu đã chọn">
      {selectedRegion ? <>
        <section className="tc-card tc-card--primary">
          <header className="tc-card__head"><div><h2 className="tc-card__title">{selectedRegion.name}</h2><p className="tc-card__sub">Khu đang mở · bản chơi thử {totalWeeks} tuần</p></div><Badge tone="primary">Đang chọn</Badge></header>
          <div className="tc-card__body tc-stack"><dl className="tc-kv">
            <dt>Số khách (hộ)</dt><dd>≈ {selectedRegion.households.toLocaleString('vi-VN')} hộ</dd>
            <dt>Sức mua ước tính</dt><dd>{levelLabel(selectedRegion.publicProfile?.purchasingPower)}</dd>
            <dt>Số tạp hóa trong khu</dt><dd>{selectedRegion.outletCount} (bạn bắt đầu với {props.content.startingOutletCount})</dd>
            <dt>Tiền thuê kho</dt><dd>{formatVnd(selectedRegion.weeklyRentVnd)}/tuần</dd>
            <dt>Kho xuất phát</dt><dd>{selectedRegion.publicProfile?.warehouseName ?? '—'} · {props.content.startingWarehouseCapacityUnits.toLocaleString('vi-VN')} đơn vị</dd>
            <dt>Điều kiện giao hàng</dt><dd>{selectedRegion.publicProfile?.deliveryNote ?? '—'}</dd>
          </dl><hr className="tc-divider" /><h3 className="tc-field__label">Nhóm khách</h3>
            <div className="tc-stack tc-stack--sm">{selectedRegion.publicProfile ? selectedRegion.publicProfile.customerGroups.map((group, index) => <div className="tc-trait" key={`${group.name}-${index}`}><span className="tc-trait__label">{group.name}</span><div className="tc-bar" role="img" aria-label={`${group.name}: ${sharePercent(group.shareBps)}`}><span className="tc-bar__fill" style={{ width: `${group.shareBps / 100}%` }} /></div><span className="tc-trait__value">{sharePercent(group.shareBps)}</span></div>) : <div className="tc-trait"><span className="tc-trait__label">—</span><div className="tc-bar" role="img" aria-label="Chưa có dữ liệu" /><span className="tc-trait__value">—</span></div>}</div>
          </div>
        </section>
        <section className="tc-card"><header className="tc-card__head"><h2 className="tc-card__title">Đặc điểm thị trường</h2><Badge tone="info">Thẻ khu</Badge></header>
          <div className="tc-card__body tc-stack">{([['Mua theo ca', 'shiftBuying'], ['Nhạy giá', 'priceSensitivity'], ['Mật độ tạp hóa', 'outletDensity'], ['Nguồn địa phương', 'localSupply']] as const).map(([label, key]) => {
            const level = selectedRegion.publicProfile?.traits[key]
            return <div className="tc-trait" key={key}><span className="tc-trait__label">{label}</span><div className="tc-bar" role="img" aria-label={level === undefined ? 'Chưa có dữ liệu' : `${label}: ${level}/100`}>{level !== undefined && <span className={`tc-bar__fill${level < 34 ? ' tc-bar__fill--muted' : level < 67 ? ' tc-bar__fill--warn' : ''}`} style={{ width: `${level}%` }} />}</div><span className="tc-trait__value">{level === undefined ? '—' : `${level}/100`}</span></div>
          })}</div>
        </section>
        {!props.view.state.room && <section className="tc-card"><header className="tc-card__head"><h2 className="tc-card__title">Đối thủ NPC</h2><span className="tc-card__sub">{props.view.state.competitors.length} bên</span></header>
          <ul className="tc-card__body tc-stack tc-stack--sm">{props.view.state.competitors.map((competitor, index) => <li className="tc-row tc-row--between" key={competitor.companyId}><Badge tone={(['a', 'b', 'c'] as const)[index]}>{competitor.name}</Badge><span className="tc-badge">Đang chọn…</span></li>)}</ul>
          <footer className="tc-card__foot"><span className="tc-card__sub">Bạn: <strong>{selectedRegion.name}{selectedCategory ? ` · ${selectedCategory.name}` : ''}</strong></span></footer>
        </section>}
      </> : <section className="tc-card tc-card--primary"><header className="tc-card__head"><div><h2 className="tc-card__title">Chọn khu vực</h2><p className="tc-card__sub">Chạm một khu đang mở để xem thông tin công khai.</p></div></header><div className="tc-card__body">{regions.filter(region => !region.open).map(region => <p className="tc-card__sub" key={region.id}><span aria-hidden="true">🔒 </span>{lockedDescriptions[region.id] ?? region.name} · Chưa mở</p>)}</div></section>}
    </aside>
  </div></>
}
