import { useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ChannelCommandSchemas, OwnerChannelStateSchema, type ChannelCommand } from '@tc/contracts'
import { Hud, IconSprite, ReadyButton, formatVnd } from '@tc/ui'
import '@tc/ui/styles.css'
import Channels from './index.tsx'
import { channelFixtureStates, channelsFixture } from './fixtures.ts'
import type { ChannelsProps } from './types.ts'

type Update = (current: ChannelsProps) => ChannelsProps
const query = new URLSearchParams(location.search)
const initialState = channelFixtureStates.find(state => state === query.get('state')) ?? 'ready'
const initialWidth = query.get('w') === '390' ? '390' : query.get('w') === '1280' ? '1280' : 'fluid'

function Preview() {
  const [fixtureState, setFixtureState] = useState<string>(initialState)
  const [width, setWidth] = useState(initialWidth)
  const [props, setProps] = useState(() => channelsFixture(initialState))
  const [ready, setReady] = useState(false)
  const [notice, setNotice] = useState('Bản xem thử dùng dữ liệu minh họa, không gửi mạng và không chạy mô phỏng.')
  const [panel, setPanel] = useState<'regions' | 'tech' | null>(null)
  const sequence = useRef(0)
  const undo = useRef(new Map<string, Update>())

  function updateQuery(state: string, nextWidth: string) {
    const url = new URL(location.href)
    url.searchParams.set('state', state)
    if (nextWidth === 'fluid') url.searchParams.delete('w')
    else url.searchParams.set('w', nextWidth)
    history.replaceState(null, '', url)
  }
  function selectFixture(state: string) {
    setFixtureState(state)
    setProps(channelsFixture(state))
    setReady(false)
    setPanel(null)
    undo.current.clear()
    setNotice('Đã nạp lại dữ liệu minh họa; chưa có lệnh nào được gửi.')
    updateQuery(state, width)
  }
  function draft(label: string, from: string, to: string, change: Update, reverse: (before: ChannelsProps) => Update) {
    const id = `preview-draft-${++sequence.current}`
    setProps(before => {
      if (before.lockedReason) return before
      const next = change(before)
      if (next.owner && fixtureState !== 'invalid-mix') {
        const checked = OwnerChannelStateSchema.safeParse(next.owner)
        if (!checked.success) {
          setNotice('Lệnh bị từ chối: dữ liệu bản nháp không hợp lệ. Hãy sửa tổng chia hàng về 100%.')
          return before
        }
        next.owner = checked.data
      }
      undo.current.set(id, reverse(before))
      return { ...next, drafts: [...next.drafts, { id, label, from, to }] }
    })
    setReady(false)
  }
  function command(command: ChannelCommand) {
    if (!ChannelCommandSchemas.some(schema => schema.safeParse(command).success)) {
      setNotice('Máy chủ sẽ từ chối lệnh không hợp lệ; bản xem thử không áp dụng lệnh này.')
      return
    }
    const label = command.type === 'SET_CHANNEL_MIX' ? 'Chia hàng' : command.type === 'SET_ONLINE_PRICE' ? 'Giá online'
      : command.type === 'OPEN_RETAIL_SITE' ? 'Mở cửa hàng' : command.type === 'CLOSE_RETAIL_SITE' ? 'Đóng cửa hàng'
        : command.type === 'OPEN_ONLINE_CHANNEL' ? 'Bật kênh online' : 'Tắt kênh online'
    draft(label, 'Hiện tại', JSON.stringify(command), current => {
      if (!current.owner) return current
      const owner = { ...current.owner }
      switch (command.type) {
        case 'SET_CHANNEL_MIX': {
          const { type: _, ...mix } = command
          owner.channelMix = [...owner.channelMix.filter(row => row.skuId !== mix.skuId), mix]
          break
        }
        case 'SET_ONLINE_PRICE': {
          const { type: _, ...price } = command
          owner.onlinePrices = [...owner.onlinePrices.filter(row => row.skuId !== price.skuId || row.kind !== price.kind), price]
          break
        }
        case 'OPEN_ONLINE_CHANNEL':
          owner.onlineChannels = [...owner.onlineChannels.filter(row => row.kind !== command.kind), {
            companyId: owner.companyId, kind: command.kind, status: command.kind === 'D2C' ? 'BUILDING' : 'OPEN',
            openedWeek: current.week, activationWeek: current.week + (command.kind === 'D2C' ? 1 : 0), closedWeek: null,
          }]
          break
        case 'CLOSE_ONLINE_CHANNEL':
          owner.onlineChannels = owner.onlineChannels.map(row => row.kind === command.kind
            ? { ...row, status: 'CLOSED', closedWeek: current.week } : row)
          break
        // Signing and closing stores remain queued drafts; the preview never resolves auctions or stock.
        case 'OPEN_RETAIL_SITE':
        case 'CLOSE_RETAIL_SITE': break
      }
      return { ...current, owner }
    }, before => current => {
      if (!before.owner || !current.owner) return current
      const owner = { ...current.owner }
      if (command.type === 'SET_CHANNEL_MIX') owner.channelMix = [
        ...owner.channelMix.filter(row => row.skuId !== command.skuId),
        ...before.owner.channelMix.filter(row => row.skuId === command.skuId),
      ]
      if (command.type === 'SET_ONLINE_PRICE') owner.onlinePrices = [
        ...owner.onlinePrices.filter(row => row.skuId !== command.skuId || row.kind !== command.kind),
        ...before.owner.onlinePrices.filter(row => row.skuId === command.skuId && row.kind === command.kind),
      ]
      if (command.type === 'OPEN_ONLINE_CHANNEL' || command.type === 'CLOSE_ONLINE_CHANNEL') owner.onlineChannels = [
        ...owner.onlineChannels.filter(row => row.kind !== command.kind),
        ...before.owner.onlineChannels.filter(row => row.kind === command.kind),
      ]
      return { ...current, owner }
    })
    setNotice('Lệnh đã thêm vào bản nháp minh họa. Không có giao dịch hoặc mô phỏng nào được thực hiện.')
  }
  const controlled: ChannelsProps = {
    ...props,
    onCommand: command,
    onViewChange: view => setProps(current => ({ ...current, view })),
    onSelectSite: siteId => setProps(current => ({ ...current, selectedSiteId: siteId,
      rentVnd: current.content.retailSites.find(site => site.id === siteId)?.weeklyRentVnd ?? current.rentVnd })),
    onRentChange: rentVnd => setProps(current => ({ ...current, rentVnd })),
    onSelectSku: selectedSkuId => setProps(current => ({ ...current, selectedSkuId })),
    onPriceKindChange: priceKind => setProps(current => ({ ...current, priceKind })),
    onProductOnlineChange: (skuId, enabled) => {
      if (!props.content.onlineSkuEligibility.some(row => row.skuId === skuId && row.onlineAllowed)) {
        setNotice('Quy cách này không được bán online trong Beta.')
        return
      }
      draft('Sản phẩm bán online', enabled ? 'Tắt' : 'Bật', enabled ? 'Bật' : 'Tắt', current => ({
        ...current, products: current.products.map(product => product.skuId === skuId ? { ...product, onlineEnabled: enabled } : product),
      }), before => current => ({ ...current, products: current.products.map(product => product.skuId === skuId
        ? { ...product, onlineEnabled: before.products.find(row => row.skuId === skuId)!.onlineEnabled } : product) }))
    },
    onOverflowChange: overflowPolicy => draft('Hàng dư ở một kênh', props.overflowPolicy, overflowPolicy,
      current => ({ ...current, overflowPolicy }), before => current => ({ ...current, overflowPolicy: before.overflowPolicy })),
    onUndoDraft: id => {
      setProps(current => {
        let next = undo.current.get(id)?.(current) ?? current
        if (id === 'mix-initial' && current.owner) next = { ...current, owner: { ...current.owner,
          channelMix: current.owner.channelMix.map(row => row.skuId === 'preview-noodle-case'
            ? { ...row, gtBps: 4250, ownedStoreBps: 4250, marketplaceBps: 1500, d2cBps: 0 } : row) } }
        return { ...next, drafts: next.drafts.filter(row => row.id !== id) }
      })
      undo.current.delete(id)
      setReady(false)
      setNotice('Đã hoàn tác bản nháp minh họa.')
    },
    onRetry: () => { setProps(current => ({ ...current, loading: false, error: undefined, owner: current.owner ?? channelsFixture().owner })); setNotice('Đã tải lại từ fixture cục bộ, không gọi máy chủ.') },
    onRetrySites: () => { setProps(current => ({ ...current, sitesLoading: false, sitesError: undefined })); setNotice('Đã tải lại danh sách mặt bằng từ fixture cục bộ.') },
    onOpenRegions: () => setPanel('regions'),
    onOpenTechShop: () => setPanel('tech'),
  }
  const toggleReady = () => { setReady(value => !value); setNotice('Sẵn sàng chỉ là trạng thái xem thử; lệnh nháp không được gửi.') }

  return <>
    <div className="tc-row tc-row--wrap" style={{ padding: 12, gap: 12, background: 'var(--tc-surface)', borderBottom: '1px solid var(--tc-border)' }}>
      <label className="tc-field"><span className="tc-field__label">Trạng thái fixture</span><select className="tc-select" value={fixtureState} onChange={event => selectFixture(event.target.value)}>{channelFixtureStates.map(state => <option key={state}>{state}</option>)}</select></label>
      <label className="tc-field"><span className="tc-field__label">Chiều rộng xem thử</span><select className="tc-select" value={width} onChange={event => { setWidth(event.target.value); updateQuery(fixtureState, event.target.value) }}><option value="fluid">Theo cửa sổ</option><option value="1280">Desktop · 1280 px</option><option value="390">Điện thoại · 390 px</option></select></label>
      <button type="button" className="tc-btn" onClick={() => selectFixture(fixtureState)}>Đặt lại fixture</button>
      <p className="tc-card__sub">Dữ liệu seed minh họa · không phải dữ liệu thị trường</p>
    </div>
    <div style={{ width: width === 'fluid' ? '100%' : `${width}px`, maxWidth: '100%', margin: '0 auto', height: '100dvh' }}>
      <div className="tc-viewport"><div className="tc-app">
        <Hud week={props.week} totalWeeks={52} phase="Chuẩn bị" secondsLeft={21} cash={props.cashVnd} profit={21_600_000} marketShare={18.7} stockDays={6.2} alertCount={2}
          profitDelta={{ text: '4,2 tr', tone: 'good', direction: 'up' }} marketShareDelta={{ text: '0,6 đ', tone: 'good', direction: 'up' }} onAlerts={() => setNotice('Hai cảnh báo minh họa: giá online dưới giá kệ và điều kiện CRM để mở web riêng.')} />
        <div className="tc-subbar"><div className="tc-tabs" role="tablist" aria-label="Ứng dụng điều hành">{(['dms', 'erp'] as const).map(view => <button key={view} type="button" className="tc-tab" role="tab" aria-selected={props.view === view} onClick={() => controlled.onViewChange(view)}>{view.toUpperCase()}</button>)}</div><ReadyButton state={props.lockedReason ? 'locked' : ready ? 'confirmed' : 'idle'} onToggle={toggleReady} /></div>
        <main className="tc-main"><div className="tc-page">
          <div role="status" className="tc-card__sub">{notice}</div>
          {panel && <section className="tc-card" aria-label={panel === 'regions' ? 'Khu vực minh họa' : 'Shop công nghệ minh họa'}><div className="tc-card__body tc-stack">
            <h2 className="tc-card__title">{panel === 'regions' ? 'Khu vực minh họa' : 'Shop công nghệ'}</h2>
            {panel === 'regions' ? <ul>{props.siteViews.map(site => <li key={site.siteId}>{site.siteId} · {site.regionName}: {site.unavailableReason ?? 'Có thể xem mặt bằng'}</li>)}</ul>
              : <><p>Mở điểm mới cần DMS/ERP/TMS 2★. Web riêng cần DMS/CRM 1★ đang trang bị. Mua công nghệ chỉ hiệu lực từ tuần sau.</p><a className="tc-btn" href="/preview-tech-shop.html">Xem Shop công nghệ</a><button className="tc-btn" type="button" onClick={() => selectFixture('d2c-ready')}>Xem fixture đã có CRM 1★</button></>}
            <button type="button" className="tc-btn" onClick={() => setPanel(null)}>Đóng hướng dẫn</button>
          </div></section>}
          <Channels {...controlled} />
          <details className="tc-card"><summary style={{ padding: 12, minHeight: 44, cursor: 'pointer' }}>Giới hạn dữ liệu minh họa</summary><div className="tc-card__body tc-stack"><p>Mẫu đơn chờ giao có giá {formatVnd(119_000)}; các trạng thái giao/hoàn dùng giỏ minh họa {formatVnd(120_000)}. Không dựng 126 giỏ hàng lịch sử khi mockup không cung cấp chi tiết. Bảng ERP là số minh họa riêng, không tính từ mẫu đơn này.</p><p>Chi phí đóng gói/cước tách riêng, chuyển đổi thùng sang gói, sức chứa kệ và tọa độ thực chưa có số đo. Mẫu đơn giao/hoàn gộp 12.000đ đóng gói và cước vào trường cước, không phải cấu hình vận hành. Thi công 7 ngày: ký tuần 9 thì kích hoạt tuần 10 theo hợp đồng dữ liệu.</p></div></details>
        </div></main>
        <div className="tc-bottom"><div className="tc-dock"><ReadyButton state={props.lockedReason ? 'locked' : ready ? 'confirmed' : 'idle'} onToggle={toggleReady} /></div><nav className="tc-bottomnav" role="tablist" aria-label="Ứng dụng điều hành điện thoại">{(['dms', 'erp'] as const).map(view => <button key={view} className="tc-bottomnav__item" type="button" role="tab" aria-selected={props.view === view} onClick={() => controlled.onViewChange(view)}>{view.toUpperCase()}</button>)}</nav></div>
      </div></div>
    </div>
  </>
}

createRoot(document.getElementById('root')!).render(<><IconSprite /><Preview /></>)
