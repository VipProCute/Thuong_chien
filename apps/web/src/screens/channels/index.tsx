import { Fragment, type CSSProperties } from 'react'
import { SetChannelMixCommandSchema, SetOnlinePriceCommandSchema, type ChannelKind, type OwnerOnlineOrder } from '@tc/contracts'
import { Icon } from '@tc/ui'
import type { ChannelsProps } from './types.ts'
import { Action, Badge, count, DataTable, Facts, gateReason, Gates, Kpis, money, Notice, NumberControl, Panel, pct, sumVnd } from './presentation.tsx'
import './styles.css'

export type { ChannelsProps, ChannelFinanceRow, SiteView, ProductView } from './types.ts'
const channelNames: Record<ChannelKind, string> = { GT: 'Tạp hóa (GT)', OWNED_STORE: 'Chuỗi riêng', MARKETPLACE: 'Sàn · Chợ Mạng Sen', D2C: 'Web riêng' }
const orderStatuses: Record<OwnerOnlineOrder['status'], string> = { PLACED: 'Đã đặt', IN_TRANSIT: 'Đang giao', DELIVERED: 'Giao thành công', REFUSED: 'Từ chối nhận', RETURNED: 'Đã hoàn hàng', CANCELLED: 'Đã hủy' }
const statusText = { OPEN: 'Đang bán', BUILDING: 'Đang xây', CLOSED: 'Đã đóng' }
const unknown = 'đang đo'

export default function Channels(p: ChannelsProps) {
  const { owner, content } = p
  if (p.loading) return <div className="tc-channel-screen"><Panel title="Kênh bán"><div className="tc-state" role="status" aria-busy="true"><div className="tc-spinner" aria-hidden="true" /><h3>Đang tải kênh bán</h3><span className="tc-skeleton tc-skeleton--block" /></div></Panel></div>
  if (p.error) return <div className="tc-channel-screen"><Panel title="Kênh bán"><div className="tc-state tc-state--error" role="alert"><h3>Không tải được kênh bán</h3><p>{p.error}</p><Action id="channels-retry" onClick={p.onRetry}>Thử lại</Action></div></Panel></div>
  if (!owner) return <div className="tc-channel-screen"><Panel title="Kênh bán"><div className="tc-state" role="status"><h3>Kênh bán chưa sẵn sàng</h3><p>Chưa có dữ liệu kênh của công ty.</p></div></Panel></div>

  const mix = owner.channelMix.find(row => row.skuId === p.selectedSkuId)
    ?? (p.selectedSkuId && p.products.some(product => product.skuId === p.selectedSkuId)
      ? { skuId: p.selectedSkuId, gtBps: 10_000, ownedStoreBps: 0, marketplaceBps: 0, d2cBps: 0 } : undefined)
  const onlineBps = mix ? mix.marketplaceBps + mix.d2cBps : 0
  const totalBps = mix ? mix.gtBps + mix.ownedStoreBps + onlineBps : 0
  const validMix = !!mix && SetChannelMixCommandSchema.safeParse({ ...mix, type: 'SET_CHANNEL_MIX' }).success
  const remaining = mix ? mix.gtBps + mix.ownedStoreBps : 0
  const ratio = remaining ? Math.round(mix!.gtBps * 100 / remaining) : 50
  const mixReason = p.lockedReason || (!mix ? 'Chọn sản phẩm có dữ liệu chia hàng' : undefined)
  const onlineEligibilityReason = !content.onlineSkuEligibility.some(row => row.skuId === p.selectedSkuId && row.onlineAllowed)
    ? 'Sản phẩm này không đủ điều kiện bán online' : undefined
  const hasOnlineChannel = owner.onlineChannels.some(channel => channel.status === 'OPEN')
  const onlineReserveReason = mixReason || onlineEligibilityReason || (!hasOnlineChannel ? 'Mở một kênh online trước khi chia hàng' : undefined)
  const emitMix = (gtRatio: number, reserveBps: number) => {
    if (mixReason || !mix || !Number.isInteger(reserveBps) || reserveBps < 0 || reserveBps > 10_000 || (reserveBps > 0 && onlineReserveReason)) return
    const gtBps = Math.round((10_000 - reserveBps) * gtRatio / 100)
    const marketplaceBps = onlineBps ? Math.round(reserveBps * mix.marketplaceBps / onlineBps) : owner.onlineChannels.some(channel => channel.kind === 'MARKETPLACE' && channel.status === 'OPEN') ? reserveBps : 0
    const parsed = SetChannelMixCommandSchema.safeParse({ type: 'SET_CHANNEL_MIX', skuId: mix.skuId, gtBps, ownedStoreBps: 10_000 - reserveBps - gtBps, marketplaceBps, d2cBps: reserveBps - marketplaceBps })
    if (parsed.success) p.onCommand(parsed.data)
  }
  const ownedSites = owner.retailSites.filter(site => site.status !== 'CLOSED')
  const openSites = ownedSites.filter(site => site.status === 'OPEN')
  const buildingSites = ownedSites.filter(site => site.status === 'BUILDING')
  const ownedRequirements = content.openingRules.ownedStore.requiredActiveStars
  const techReason = gateReason(ownedRequirements, p.activeStars)
  const siteReason = (id: string) => {
    const site = content.retailSites.find(row => row.id === id)
    const view = p.siteViews.find(row => row.siteId === id)
    return p.lockedReason || techReason || view?.unavailableReason
      || (owner.retailSites.some(row => row.siteId === id && row.status !== 'CLOSED') ? 'Đã có hợp đồng của bạn' : undefined)
      || (!view ? 'Chưa có dữ liệu điều kiện mặt bằng' : undefined)
      || view?.staffReason || view?.handlingReason
      || (site && site.openingCostVnd > p.cashVnd ? 'Không đủ vốn mở cửa hàng' : undefined)
      || (p.week >= 52 ? 'Không còn tuần khai trương trong trận' : undefined)
  }
  const selectedSite = !p.sitesLoading && !p.sitesError ? content.retailSites.find(site => site.id === p.selectedSiteId) : undefined
  const selectedView = p.siteViews.find(row => row.siteId === selectedSite?.id)
  const rentReason = selectedSite && (!Number.isSafeInteger(p.rentVnd) || p.rentVnd < selectedSite.weeklyRentVnd || p.rentVnd > 1_000_000_000_000) ? 'Giá thuê cam kết phải là VND nguyên, không thấp hơn niêm yết' : undefined
  const channels = content.onlineChannels
  const marketplace = channels.find(row => row.kind === 'MARKETPLACE')
  const d2c = channels.find(row => row.kind === 'D2C')
  const orders = owner.onlineOrders
  const lastWeekOrders = orders.filter(order => order.placedDay >= (p.week - 2) * 7 && order.placedDay < (p.week - 1) * 7)
  const lastWeekFees = sumVnd(lastWeekOrders.flatMap(order => Object.values(order.fees)))
  const financeTotals = p.finance ? {
    revenue: sumVnd(p.finance.map(row => row.revenueVnd)), fees: sumVnd(p.finance.map(row => row.feesVnd)),
    collected: sumVnd(p.finance.map(row => row.collectedVnd)), outstanding: sumVnd(p.finance.map(row => row.outstandingVnd)),
  } : null
  const exampleMarketNet = p.example ? sumVnd([p.example.grossVnd, -p.example.costVnd, -p.example.marketplaceFeesVnd, -p.example.marketplaceShippingVnd]) : null
  const exampleD2cNet = p.example ? sumVnd([p.example.grossVnd, -p.example.costVnd, -p.example.d2cFeesVnd, -p.example.d2cShippingVnd, -p.example.marketingVnd]) : null
  const exampleGain = exampleD2cNet == null || exampleMarketNet == null ? null : sumVnd([exampleD2cNet, -exampleMarketNet])
  const waits = [
    { kind: 'GT', name: channelNames.GT, days: content.openingRules.gt.receivableDays, text: `${content.openingRules.gt.receivableDays} ngày` },
    { kind: 'OWNED_STORE', name: channelNames.OWNED_STORE, days: 0, text: 'ngay tại quầy' },
    { kind: 'MARKETPLACE', name: 'Sàn', days: marketplace?.settlementDays ?? null, text: marketplace ? `${marketplace.settlementDays} ngày` : unknown },
    { kind: 'D2C', name: 'Web riêng, trả trước', days: d2c?.prepaidSettlementDays ?? null, text: d2c ? `${d2c.prepaidSettlementDays} ngày` : unknown },
    { kind: 'D2C', name: 'Web riêng, thu hộ (COD)', days: d2c?.cod.settlementDaysAfterDelivery ?? null, text: d2c?.cod.settlementDaysAfterDelivery == null ? 'sau giao · đang đo' : `${d2c.cod.settlementDaysAfterDelivery} ngày sau giao` },
  ] as const
  const maxWaitDays = Math.max(1, ...waits.map(wait => wait.days ?? 0))
  const draftPanel = <Panel title="Bản nháp tuần này">
    <p className="tc-card__sub">Máy chủ kiểm tra lệnh theo thứ tự. Bỏ một lệnh sẽ kiểm tra lại các lệnh sau.</p>
    {p.pending && <p role="status" aria-busy="true">Đang kiểm tra bản nháp kênh bán…</p>}
    {p.draftError && <div role="alert" className="tc-state tc-state--error"><p>{p.draftError}</p><Action id="draft-retry" onClick={p.onRetry}>Tải lại và thử lại</Action></div>}
    {p.drafts.length ? <ul className="tc-draft">{p.drafts.map(draft => <li className="tc-draft__item" key={draft.id}><span>{draft.label}<br /><span className="tc-draft__from">{draft.from}</span> → <span className="tc-draft__to">{draft.to}</span></span><Action id={`undo-${draft.id}`} reason={p.undoReason ?? (p.draftError ? undefined : p.lockedReason)} onClick={() => p.onUndoDraft(draft.id)}>Hoàn tác: {draft.label}</Action></li>)}</ul> : <p>Chưa có thay đổi trong bản nháp.</p>}
    {p.rejections?.map((row, index) => <div key={index} role="alert" className="tc-state tc-state--error">{row.label}: {row.reason}</div>)}
    {p.onUndo && <Action id="channel-undo" reason={p.undoReason || (!p.canUndo ? 'Chưa có thay đổi để hoàn tác' : undefined)} onClick={p.onUndo}>Hoàn tác thay đổi cuối</Action>}
  </Panel>

  return <div className="tc-channel-screen tc-stack" onKeyDown={event => {
    if (event.key === 'Escape' && p.selectedSiteId) {
      event.stopPropagation()
      event.currentTarget.querySelector<HTMLInputElement>('input[name="channel-site"]:checked')?.focus()
      p.onSelectSite(null)
    }
  }}>
    <div className="tc-page__head"><div><h1 className="tc-page__title">{p.view === 'dms' ? 'DMS' : 'ERP'} · Kênh bán</h1><p className="tc-page__sub">{p.view === 'dms' ? 'Chia hàng giữa tạp hóa, chuỗi riêng và online; mở cửa hàng; quản lý gian hàng online. Chỉ ERP mới cho thấy tiền đã về.' : 'Doanh thu ghi theo giá bán lẻ khi giao thành công. Tiền mặt chỉ tăng khi tiền thực về; phần còn lại là khoản phải thu.'}</p></div><Action id="channel-view" onClick={() => p.onViewChange(p.view === 'dms' ? 'erp' : 'dms')}>{p.view === 'dms' ? 'ERP · Doanh thu và tiền thu' : 'Về DMS · Kênh bán'}</Action></div>
    {p.lockedReason && <Notice title="Lệnh kênh bán đã khóa" warn>{p.lockedReason}</Notice>}
    {p.shelfProducts && <Panel title="Tồn kệ cửa hàng riêng" sub="Hàng trên kệ thuộc công ty; chuyển nội bộ chưa ghi doanh thu.">
      {!ownedSites.length && <div className="tc-state" role="status"><Icon name="store" /><h3>Chưa có cửa hàng riêng</h3><p>Chọn mặt bằng bên dưới để thêm dự án vào bản nháp.</p></div>}
      {owner.ownedShelfLots.length ? <DataTable caption="Tồn kệ cửa hàng riêng" headers={['Cửa hàng', 'Lô hàng', 'Sản phẩm', 'Số gói', 'Hạn dùng']} rows={owner.ownedShelfLots.map(lot => [content.retailSites.find(site => site.id === lot.location.siteId)?.name ?? lot.location.siteId, lot.id, p.shelfProducts!.find(sku => sku.id === lot.skuId)?.name ?? lot.skuId, count(lot.qty), `Ngày ${lot.expiryDay}`])} /> : <p role="status">Chưa có hàng trên kệ cửa hàng riêng.</p>}
      <Action id="shelf-transfer" reason="Chưa có lệnh chuyển hàng lên kệ trong hợp đồng API." onClick={() => {}}>Chuyển hàng lên kệ</Action>
    </Panel>}
    {p.view === 'dms' ? <>
      <Kpis rows={[
        ['Công suất nhặt hàng', p.pickUsedPacks == null || !p.pickCapacityPacks ? unknown : `${Math.round(p.pickUsedPacks * 100 / p.pickCapacityPacks)}%`, `${p.pickUsedPacks == null ? '—' : count(p.pickUsedPacks)}/${p.pickCapacityPacks == null ? '—' : count(p.pickCapacityPacks)} gói/ngày · dùng chung 3 kênh`],
        ['Cửa hàng riêng', `${openSites.length} đang bán`, buildingSites.length ? `+${buildingSites.length} đang xây, khai trương tuần ${buildingSites.map(s => s.activationWeek).join(', ')}` : 'Chưa có công trình đang xây'],
        ['Đơn online tuần trước', `${lastWeekOrders.length} đơn`, `Sàn ${lastWeekOrders.filter(o => o.kind === 'MARKETPLACE').length} · web riêng ${lastWeekOrders.filter(o => o.kind === 'D2C').length}`],
        ['Phí và cước kênh', money(lastWeekFees), 'Theo đơn online phát sinh tuần trước'],
      ]} />
      <Panel title="Ba kênh bán" sub="Cùng kho, cùng nhân sự kho và công suất nhặt hàng. Một lượt mua của hộ chỉ hoàn tất một lần."><div className="tc-chan-grid">
        {[
          { kind: 'gt', name: 'Tạp hóa (GT)', icon: 'truck', share: mix?.gtBps, state: 'Đang bán', facts: [['Điểm bán', `${p.gtOutlets} tạp hóa`], ['Giá DMS đặt', 'giá chào sỉ'], ['Thu tiền', `công nợ ${content.openingRules.gt.receivableDays} ngày`]] },
          { kind: 'own', name: 'Chuỗi riêng', icon: 'store', share: mix?.ownedStoreBps, state: `${openSites.length} bán · ${buildingSites.length} xây`, facts: [['Cửa hàng', openSites.map(s => content.retailSites.find(c => c.id === s.siteId)?.name ?? s.siteId).join(', ') || 'Chưa mở'], ['Đang xây', buildingSites.map(s => `${content.retailSites.find(c => c.id === s.siteId)?.name ?? s.siteId} · tuần ${s.activationWeek}`).join(', ') || 'Không có'], ['Thu tiền', 'ngay tại quầy']] },
          { kind: 'web', name: 'Online', icon: 'shop', share: mix ? onlineBps : undefined, state: `${owner.onlineChannels.filter(c => c.status === 'OPEN').length} kênh đang bán`, facts: [['Gian hàng sàn', statusText[owner.onlineChannels.find(c => c.kind === 'MARKETPLACE')?.status ?? 'CLOSED']], ['Web riêng', statusText[owner.onlineChannels.find(c => c.kind === 'D2C')?.status ?? 'CLOSED']], ['Tiền về', marketplace ? `sàn đối soát sau ${marketplace.settlementDays} ngày` : unknown]] },
        ].map(channel => <article key={channel.kind} className={`tc-chan tc-ch--${channel.kind}`} aria-label={channel.name}><div className="tc-chan__head"><h3 className="tc-chan__title"><Icon name={channel.icon as 'truck' | 'store' | 'shop'} />{channel.name}</h3><Badge>✓ {channel.state}</Badge></div><div className="tc-chan__share">{channel.share == null ? '—' : pct(channel.share)}<small> hàng</small></div><Facts rows={channel.facts as [string, string][]} />{channel.kind === 'own' && <Gates requirements={ownedRequirements} stars={p.activeStars} />}</article>)}
      </div></Panel>
      <Panel title="Chia hàng và công suất nhặt" sub="Chia một lần khi chốt lệnh. Kênh thiếu hàng nhận phần dư đúng một lượt phân bổ lại.">
        <label className="tc-field"><span className="tc-field__label">Sản phẩm chia hàng</span><select className="tc-select" aria-label="Sản phẩm chia hàng" value={p.selectedSkuId ?? ''} disabled={!!p.lockedReason || !p.products.length} onChange={event => p.onSelectSku(event.target.value)}><option value="" disabled>Chọn sản phẩm</option>{p.products.map(product => <option key={product.skuId} value={product.skuId}>{product.name}</option>)}</select></label>
        {mix ? <>
          <div className="tc-split" role="img" aria-label={`Chia hàng: tạp hóa ${pct(mix.gtBps)}, chuỗi riêng ${pct(mix.ownedStoreBps)}, online ${pct(onlineBps)}`}>{[['gt', 'GT', mix.gtBps], ['own', 'Chuỗi', mix.ownedStoreBps], ['web', 'Online', onlineBps]].map(([kind, label, bps]) => <span key={kind} tabIndex={0} title={`${label} ${pct(Number(bps))}`} className={`tc-split__seg tc-ch--${kind}`} style={{ '--seg': Math.max(0, Number(bps)) } as CSSProperties}><span>{label} {pct(Number(bps))}</span><span className="tc-channel-tip" aria-hidden="true">{label} {pct(Number(bps))}</span></span>)}</div>
          <div className="tc-split__key">{[['gt', 'Tạp hóa (nền đặc)'], ['own', 'Chuỗi riêng (gạch chéo)'], ['web', 'Online (chấm)']].map(([kind, label]) => <span key={kind}><span className={`tc-split__sw tc-ch--${kind}`} aria-hidden="true" />{label}</span>)}</div>
          <div className="tc-field"><span className="tc-field__label">Chia phần còn lại giữa GT và chuỗi riêng</span><div className="tc-segmented tc-segmented--block" role="radiogroup" aria-label="Chia GT và chuỗi riêng" onKeyDown={event => {
            const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]')]
            const index = buttons.indexOf(event.target as HTMLButtonElement)
            if (index < 0 || !['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
            event.preventDefault()
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (index + (['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : -1) + buttons.length) % buttons.length
            buttons[next]?.focus()
            buttons[next]?.click()
          }}>{[[70, 'GT trước'], [50, 'Cân bằng'], [30, 'Chuỗi trước']].map(([value, label]) => <button key={value} type="button" className="tc-segmented__btn" role="radio" aria-checked={ratio === value} tabIndex={ratio === value || (![30, 50, 70].includes(ratio) && value === 50) ? 0 : -1} disabled={!!mixReason} onClick={() => emitMix(Number(value), onlineBps)}>{label}<span className="tc-segmented__sub">{value} / {100 - Number(value)}</span></button>)}</div><span className="tc-field__hint">Tổng GT và chuỗi riêng luôn là 100% của phần không dành cho online. Áp dụng cho sản phẩm đã chọn.</span></div>
          <div className="tc-mix"><span className="tc-mix__label">Giữ cho online trước khi chia</span><NumberControl label="Phần hàng dành cho online" value={onlineBps / 100} max={100} step={5} unit="%" reason={onlineReserveReason} onChange={value => emitMix([30, 50, 70].includes(ratio) ? ratio : 50, value * 100)} /><span className="tc-mix__label">Tạp hóa (GT)</span><NumberControl label="Phần hàng cho tạp hóa" value={mix.gtBps / 100} max={100} unit="%" reason="Tự suy ra từ mức chia đã chọn" onChange={() => {}} /><span className="tc-mix__label">Chuỗi riêng</span><NumberControl label="Phần hàng cho chuỗi riêng" value={mix.ownedStoreBps / 100} max={100} unit="%" reason="Tự suy ra từ mức chia đã chọn" onChange={() => {}} /><div className="tc-mix__total"><Badge tone={validMix ? 'ok' : 'danger'}>{validMix ? '✓' : '⚠'} Tổng {pct(totalBps)}</Badge>{!validMix && <span role="alert">Tổng chia hàng sai: máy chủ từ chối lệnh nếu tổng khác 100% hoặc tỷ lệ không hợp lệ.</span>}</div></div>
          <div className="tc-mix"><span className="tc-mix__label">Trong phần online: dành cho web riêng</span><NumberControl label="Phần hàng online dành cho web riêng" value={mix.d2cBps / 100} max={onlineBps / 100} unit="%" reason={onlineReserveReason || (!owner.onlineChannels.some(channel => channel.kind === 'D2C' && channel.status === 'OPEN') ? 'Web riêng chưa khai trương' : undefined)} onChange={value => {
            const result = SetChannelMixCommandSchema.safeParse({ ...mix, type: 'SET_CHANNEL_MIX', marketplaceBps: onlineBps - value * 100, d2cBps: value * 100 })
            if (result.success) p.onCommand(result.data)
          }} /><span className="tc-card__sub">Sàn {pct(mix.marketplaceBps)} · web riêng {pct(mix.d2cBps)} tổng hàng. Không đổi tổng phần online.</span></div>
        </> : <p role="status">Chưa có dữ liệu chia hàng cho sản phẩm đã chọn.</p>}
        <label className="tc-field"><span className="tc-field__label">Hàng dư ở một kênh</span><select className="tc-select" aria-label="Hàng dư ở một kênh" value={p.overflowPolicy} disabled={!!p.lockedReason || !!p.overflowReason} aria-describedby={p.overflowReason ? 'overflow-reason' : undefined} onChange={event => { if (event.target.value === 'REDISTRIBUTE_ONCE' || event.target.value === 'KEEP_IN_WAREHOUSE') p.onOverflowChange(event.target.value) }}><option value="REDISTRIBUTE_ONCE">Chuyển một lượt sang kênh còn thiếu hàng</option><option value="KEEP_IN_WAREHOUSE">Giữ lại kho chung</option></select></label>
        {p.overflowReason && <p className="tc-field__hint" id="overflow-reason">{p.overflowReason}</p>}
        <Notice title="Công suất nhặt hàng dùng chung">Đơn online tranh công suất với GT và chuỗi riêng. WMS 2★ tăng công suất nhặt; TMS 2★ giảm phần cước biến đổi.</Notice><p className="tc-card__sub">Thay đổi vào bản nháp; chốt khi bạn bấm Sẵn sàng hoặc hết giờ.</p>
      </Panel>
      <div className="tc-layout tc-channel-layout"><div className="tc-stack"><Panel title="Mở cửa hàng riêng" sub="Chọn mặt bằng. Giá, sức chứa và tuần khai trương là số seed để cân bằng, chưa phải dữ liệu thị trường.">
        <Gates requirements={ownedRequirements} stars={p.activeStars} />
        {techReason && <><Notice title="Dự án mở mới bị khóa" warn>{techReason}. Cửa hàng và công trình đã ký vẫn chạy, vẫn chịu phí {money(sumVnd(ownedSites.map(s => s.weeklyFixedCashCostVnd)))}/tuần.</Notice><Action id="channel-tech" onClick={p.onOpenTechShop}>Mở Shop công nghệ</Action></>}
        {p.sitesLoading ? <div className="tc-state" role="status" aria-busy="true"><div className="tc-spinner" aria-hidden="true" /><h3>Đang tải mặt bằng và giá thuê</h3><span className="tc-skeleton tc-skeleton--block" /><span className="tc-skeleton tc-skeleton--block" /></div> : p.sitesError ? <div className="tc-state tc-state--error" role="alert"><h3>Không tải được danh sách mặt bằng</h3><p>{p.sitesError}</p><p>Lệnh nháp và phần chia hàng của bạn vẫn được giữ.</p><Action id="site-retry" onClick={p.onRetrySites}>Thử lại mặt bằng</Action></div> : <>
          {!content.retailSites.some(site => !siteReason(site.id)) && <div className="tc-state" role="status"><Icon name="store" /><h3>Chưa có mặt bằng nào chọn được</h3><p>Mọi mặt bằng đang bị ký, nằm ở khu chưa mở hoặc chưa đủ điều kiện. Mở thêm khu trong DMS hoặc quay lại tuần sau.</p><Action id="channel-regions" onClick={p.onOpenRegions}>Xem khu đang khóa</Action></div>}
          <div className="tc-pick-list" role="radiogroup" aria-label="Mặt bằng">{content.retailSites.map(site => {
            const view = p.siteViews.find(row => row.siteId === site.id)
            const reason = siteReason(site.id)
            return <label className="tc-pick" key={site.id}><input type="radio" className="tc-pick__input" name="channel-site" value={site.id} checked={p.selectedSiteId === site.id} disabled={!!reason} aria-disabled={!!reason || undefined} aria-describedby={`site-${site.id}-reason`} onChange={() => { if (!reason) p.onSelectSite(site.id) }} /><span className="tc-pick__radio" aria-hidden="true" /><span className="tc-pick__body"><span className="tc-pick__top"><span className="tc-pick__name">{site.name}{!site.name.includes(view?.regionName ?? site.regionId) && ` · ${view?.regionName ?? site.regionId}`}</span>{reason ? <span className="tc-locked__chip">🔒 {reason}</span> : <Badge tone={view?.bidders ? 'warn' : 'ok'}>{view?.availabilityText ?? (view?.bidders ? `${view.bidders} công ty cùng chào` : '✓ Còn trống')}</Badge>}</span><dl className="tc-pick__facts">{[['Thuê mỗi tuần', money(site.weeklyRentVnd)], ['Chi phí mở', money(site.openingCostVnd)], ['Sức chứa', `${count(site.dailyServiceCapacityPacks)} gói/ngày`], ['Khai trương', reason ? '—' : `Tuần ${p.week + 1}`]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl><span className="tc-pick__why" id={`site-${site.id}-reason`}>{reason || view?.overlapText || 'Độ trùng khách: đang đo'}</span></span></label>
          })}</div>
        </>}
        <Notice title="Hạ sao không đóng cửa hàng đang chạy">Nếu sau này TMS hoặc ERP xuống dưới 2★, cửa hàng đã mở và công trình đã ký vẫn chạy và chịu phí. Chỉ dự án mở mới bị khóa.</Notice>
      </Panel>
      {owner.retailSites.length > 0 && <Panel title="Cửa hàng và công trình đã ký">{owner.retailSites.map(site => <div key={site.siteId} className="tc-channel-signed"><strong>{content.retailSites.find(c => c.id === site.siteId)?.name ?? site.siteId}</strong><Badge>{statusText[site.status]}{site.status === 'BUILDING' && ` · tuần ${site.activationWeek}`}</Badge><span>{money(site.weeklyFixedCashCostVnd)}/tuần</span><Action id={`close-site-${site.siteId}`} reason={p.lockedReason || (site.status === 'CLOSED' ? 'Cửa hàng đã đóng' : undefined)} onClick={() => p.onCommand({ type: 'CLOSE_RETAIL_SITE', siteId: site.siteId })}>Đóng {site.siteId} (nháp)</Action></div>)}</Panel>}
      </div><aside className="tc-stack" aria-label="Chốt mặt bằng và bản nháp">
        {selectedSite && <aside className="tc-channel-detail" role="complementary" aria-label={`Chốt mặt bằng ${selectedSite.name}`}><header className="tc-drawer__head"><div><h2 className="tc-drawer__title">Chốt mặt bằng {selectedSite.name}</h2><p className="tc-card__sub">{selectedView?.regionName} · {selectedView?.availabilityText ?? (selectedView?.bidders ? `${selectedView.bidders} công ty cùng chào` : 'Còn trống')}</p></div><button type="button" className="tc-btn tc-btn--ghost tc-btn--icon" aria-label="Đóng chốt mặt bằng" onClick={() => p.onSelectSite(null)}><Icon name="close" /></button></header><div className="tc-drawer__body tc-stack">
          <h3>Giá thuê cam kết</h3><NumberControl label="Giá thuê cam kết mỗi tuần" value={p.rentVnd} min={selectedSite.weeklyRentVnd} max={1_000_000_000_000} step={100_000} unit="đ" reason={siteReason(selectedSite.id)} onChange={p.onRentChange} />
          <p className="tc-field__hint">Niêm yết {money(selectedSite.weeklyRentVnd)}. Xét theo giá thuê đã cam kết; hòa dùng hạt giống xoay. Bên thua được trả toàn bộ tiền giữ chỗ.</p>
          <h3>Tiền và thời gian</h3><Gates requirements={ownedRequirements} stars={p.activeStars} /><Facts rows={[
            ['Giữ chỗ ngay (chi phí mở)', money(selectedSite.openingCostVnd)], ['Thuê và vận hành mỗi tuần', rentReason ? '—' : money(sumVnd([selectedSite.weeklyFixedCashCostVnd, p.rentVnd, -selectedSite.weeklyRentVnd]))],
            ['Nhân sự cần', selectedView?.staffText ?? unknown], ['Bảo quản', selectedSite.permittedHandling.map(h => ({ ambient: 'thường', chilled: 'mát', frozen: 'đông lạnh', fresh: 'tươi' })[h]).join(', ')],
            ['Khai trương', `đầu tuần ${p.week + 1} (thi công ${selectedSite.buildDays} ngày)`], ['Tiền mặt (bản nháp)', `${money(p.cashVnd)} → ${money(sumVnd([p.cashVnd, -selectedSite.openingCostVnd]))}`],
          ]} />
          <h3>Hòa vốn <Badge tone="est">ước tính</Badge></h3><div className="tc-channel-payback"><span>Cần khoảng</span><strong>{selectedView?.breakEvenOrders == null ? unknown : `≈ ${count(selectedView.breakEvenOrders)} đơn/tuần`}</strong><p>{selectedView?.overlapText ?? 'Độ trùng khách: đang đo'}. Một phần doanh thu có thể chuyển từ GT, không phải khách mới.</p></div>
        </div><footer className="tc-drawer__foot"><Action id="open-site" primary reason={siteReason(selectedSite.id) || rentReason} onClick={() => p.onCommand({ type: 'OPEN_RETAIL_SITE', siteId: selectedSite.id, maxWeeklyRentVnd: p.rentVnd })}>Thêm vào lệnh nháp · {money(selectedSite.openingCostVnd)}</Action><Action id="clear-site" onClick={() => p.onSelectSite(null)}>Bỏ chọn</Action></footer></aside>}
        {draftPanel}
      </aside></div>
      <h2 className="tc-card__title">Kênh online</h2><div className="tc-grid tc-grid--2">{channels.map(channel => {
        const state = owner.onlineChannels.find(c => c.kind === channel.kind)
        const active = state && state.status !== 'CLOSED'
        const reason = p.lockedReason || (!active ? gateReason(channel.requiredActiveStars, p.activeStars) || (channel.setupVnd > p.cashVnd ? 'Không đủ vốn dựng kênh' : undefined) || (channel.kind === 'MARKETPLACE' ? p.marketplaceOpenReason : undefined) || (channel.kind === 'D2C' && p.week >= 52 ? 'Không còn tuần khai trương trong trận' : undefined) : undefined)
        return <Panel key={channel.kind} title={channel.kind === 'MARKETPLACE' ? 'Gian hàng trên sàn · Chợ Mạng Sen' : 'Web riêng (D2C)'} sub={channel.kind === 'MARKETPLACE' ? 'Mở được từ tuần 1 bằng ERP thủ công; không tạo rủi ro kênh số cho web của bạn.' : 'Kênh có dữ liệu khách, nhưng tạo rủi ro kênh số: thẻ nghẽn kênh, phá cổng web và sự cố trung tâm dữ liệu.'}>
          <div className="tc-row tc-row--between tc-row--wrap"><Badge tone={state?.status === 'OPEN' ? 'ok' : ''}>{state ? statusText[state.status] : 'Chưa mở'}{state?.status === 'BUILDING' && ` · tuần ${state.activationWeek}`}</Badge>{channel.createsWebExposure && <Badge tone="warn">⚠ Có rủi ro kênh số</Badge>}</div><Gates requirements={channel.requiredActiveStars} stars={p.activeStars} />
          <Facts rows={[
            ['Phí dựng', `${money(channel.setupVnd)} · ${channel.buildDays} ngày`], ['Cố định mỗi tuần', money(channel.weeklyFixedVnd)],
            [channel.kind === 'MARKETPLACE' ? 'Phí sàn' : 'Phí thanh toán', `${pct(channel.kind === 'MARKETPLACE' ? channel.platformFeeBps : channel.paymentFeeBps)} giá bán`],
            ['Đóng gói và cước người bán chịu', channel.fulfilment.packingPerOrderVnd == null || channel.fulfilment.sellerShippingPerOrderVnd == null ? unknown : `${money(sumVnd([channel.fulfilment.packingPerOrderVnd, channel.fulfilment.sellerShippingPerOrderVnd]))}/đơn`],
            ['Đối soát / trả trước về sau', `${channel.kind === 'MARKETPLACE' ? channel.settlementDays : channel.prepaidSettlementDays} ngày`],
            ['Tỷ lệ hoàn hàng', channel.fulfilment.returnRateBps == null ? 'chưa có số đo: hiện sau 4 tuần bán' : pct(channel.fulfilment.returnRateBps)],
            ['Hoàn hàng', `Hàng về kho sau khi trừ phí xử lý ${money(channel.fulfilment.returnHandlingPerOrderVnd)}`],
            ...(channel.kind === 'D2C' ? [['Thu hộ (COD)', `về sau khi giao ${channel.cod.settlementDaysAfterDelivery ?? 'đang đo'} ngày; tỷ lệ từ chối: ${channel.cod.refusalBps == null ? unknown : pct(channel.cod.refusalBps)}`] as [string, string]] : [['Khách thấy', 'số đơn và đánh giá'] as [string, string]]),
          ]} />
          {channel.kind === 'D2C' && active && p.activeStars.CRM < 1 && <Notice title="Hiệu ứng giữ khách không hoạt động" warn>Web riêng vẫn hoạt động và chịu phí; cần CRM 1★ để dùng hiệu ứng giữ khách.</Notice>}
          <Action id={`online-${channel.kind}`} reason={reason} switchOn={channel.kind === 'MARKETPLACE' ? !!active : undefined} onClick={() => p.onCommand({ type: active ? 'CLOSE_ONLINE_CHANNEL' : 'OPEN_ONLINE_CHANNEL', kind: channel.kind })}>{active ? `Tắt ${channel.kind === 'MARKETPLACE' ? 'bán trên sàn' : 'web riêng'} (nháp)` : channel.kind === 'MARKETPLACE' ? 'Bán trên sàn' : `Mở web riêng · ${money(channel.setupVnd)}`}</Action>
        </Panel>
      })}</div>
      <Panel title="Sản phẩm bán online" sub="Đơn nhỏ có thể lỗ vì cước cố định trên mỗi đơn; cân nhắc quy cách lớn.">
        <label className="tc-field"><span className="tc-field__label">Kênh đặt giá online</span><select className="tc-select" aria-label="Kênh đặt giá online" value={p.priceKind} onChange={event => { if (event.target.value === 'MARKETPLACE' || event.target.value === 'D2C') p.onPriceKindChange(event.target.value) }}><option value="MARKETPLACE">Sàn · Chợ Mạng Sen</option><option value="D2C">Web riêng</option></select></label>
        {!p.products.length ? <p role="status">Chưa có sản phẩm bán online.</p> : <DataTable caption="Sản phẩm bán online" headers={['Sản phẩm', 'Bán online', 'Giá kệ GT', 'Giá online', 'Ghi chú']} rows={p.products.map(product => {
          const eligibility = content.onlineSkuEligibility.find(row => row.skuId === product.skuId)
          const reason = p.lockedReason || (!eligibility?.onlineAllowed ? product.disabledReason || 'Quy cách hoặc bảo quản không phù hợp online' : product.disabledReason)
          const price = owner.onlinePrices.find(row => row.skuId === product.skuId && row.kind === p.priceKind)?.priceVnd
          return [product.name, <Action id={`product-${product.skuId}`} reason={reason || p.productToggleReason} switchOn={product.onlineEnabled} onClick={() => p.onProductOnlineChange(product.skuId, !product.onlineEnabled)}>{product.onlineEnabled ? 'Bật' : 'Tắt'} · {product.name}</Action>, money(product.shelfPriceVnd), (!product.onlineEnabled && !p.pricesEditable) || !eligibility?.onlineAllowed ? '—' : <NumberControl label={`Giá online ${product.name}`} value={price ?? product.shelfPriceVnd} max={1_000_000_000_000} step={1000} unit="đ" reason={reason} onChange={priceVnd => {
            const result = SetOnlinePriceCommandSchema.safeParse({ type: 'SET_ONLINE_PRICE', skuId: product.skuId, kind: p.priceKind, priceVnd })
            if (result.success) p.onCommand(result.data)
          }} />, <Badge tone={price != null && price < product.shelfPriceVnd ? 'warn' : ''}>{price != null && price < product.shelfPriceVnd && product.shelfPriceVnd > 0 ? `⚠ Thấp hơn kệ ${pct(Math.round((product.shelfPriceVnd - price) * 1000 / product.shelfPriceVnd) * 10)}` : product.note ?? (price === product.shelfPriceVnd ? '✓ Ngang giá kệ' : '—')}</Badge>]
        })} />}
        {p.products.some(product => owner.onlinePrices.some(price => price.kind === p.priceKind && price.skuId === product.skuId && price.priceVnd < product.shelfPriceVnd)) && <Notice title="Giá online thấp hơn giá kệ" warn>Khách chồng lấn chuyển kênh, đại lý bán chậm và tự giảm đơn. Không có phạt xung đột kênh riêng; thiệt hại nằm ở doanh thu GT.</Notice>}
      </Panel>
      <div className="tc-grid tc-grid--2"><Panel title="Nhóm hàng không bán online" sub="Hàng cần bảo quản lạnh hoặc tươi tắt ở kênh online trong bản này."><div className="tc-row tc-row--wrap">{['Hàng mát (C06)', 'Hàng đông lạnh (C14)', 'Hàng tươi (C15)', 'Trà (C04)'].map(label => <span className="tc-locked__chip" key={label}>🔒 {label}</span>)}</div><Facts rows={[...(p.reach?.map(row => [`Độ phủ online ${row.regionName}`, `${pct(row.reachBps)} hộ · ước tính`] as [string, string]) ?? [['Độ phủ online', unknown] as [string, string]]), ['Mua dùng ngay (nước uống tại chỗ, mì ly giữa ca)', 'độ phủ 0']]} /><p className="tc-card__sub">Độ phủ là seed chưa hiệu chỉnh. Thay cho khoảng cách, đơn online bị trừ điểm vì chờ giao 1–3 ngày.</p></Panel>
      <Panel title="Một đơn online, ví dụ minh họa" sub={p.example ? `Đơn gộp ${money(p.example.grossVnd)}, giá vốn ${money(p.example.costVnd)}. Tiền game minh họa, không phải số liệu thật.` : 'Chưa có số đo lãi đóng góp.'}>{p.example ? <>
        <DataTable caption="Lãi đóng góp mỗi đơn" headers={['Khoản', 'Sàn', 'Web riêng']} rows={[
          ['Phí sàn hoặc phí thanh toán', money(-p.example.marketplaceFeesVnd), money(-p.example.d2cFeesVnd)], ['Đóng gói và cước', money(-p.example.marketplaceShippingVnd), money(-p.example.d2cShippingVnd)],
          ['Marketing mỗi đơn mới', '—', money(-p.example.marketingVnd)], ['Lãi đóng góp (sau giá vốn)', money(exampleMarketNet), money(exampleD2cNet)],
        ]} />{exampleGain != null && exampleGain > 0 && d2c && <p className="tc-card__sub">Web riêng hơn sàn {money(exampleGain)}/đơn, nên cần khoảng {count(Math.ceil(d2c.weeklyFixedVnd / exampleGain))} đơn/tuần mới bù phí cố định, chưa tính phí dựng. Người chơi nhỏ nên cân nhắc ở lại sàn.</p>}<p className="tc-card__sub">So sánh lãi đóng góp với {money(d2c?.weeklyFixedVnd)} phí cố định/tuần và {money(d2c?.setupVnd)} phí dựng. Chưa tính hoàn hàng; không phải cam kết lợi nhuận.</p>
      </> : <p role="status">Lãi đóng góp: đang đo.</p>}</Panel></div>
    </> : <>
      <Kpis rows={[[`Doanh thu ghi sổ tuần ${p.week - 1}`, money(financeTotals?.revenue), 'GT + chuỗi riêng + online'], ['Phí và cước kênh', money(financeTotals?.fees), 'Chi phí của kỳ phát sinh'], ['Tiền đã về', money(financeTotals?.collected), 'Đã vào tiền mặt'], ['Đang chờ về', money(financeTotals?.outstanding), 'Khoản phải thu và đang đối soát']]} />
      <Panel title="Từ doanh thu đến tiền mặt" sub="Cùng một con số, hai thời điểm"><div className="tc-eq" role="group" aria-label="Doanh thu trừ phí bằng tiền đã về cộng tiền chờ về">{[['Doanh thu ghi sổ', financeTotals?.revenue], ['− Phí và cước', financeTotals?.fees], ['= Phải thu sau phí', financeTotals ? sumVnd([financeTotals.revenue, -financeTotals.fees]) : null], ['= Đã về', financeTotals?.collected], ['+ Chờ về', financeTotals?.outstanding]].map(([label, value]) => <span className="tc-eq__t" key={label}><small>{label}</small><strong>{money(value as number | null | undefined)}</strong></span>)}</div></Panel>
      <Panel title={`Theo kênh, tuần ${p.week - 1}`}><DataTable caption="Doanh thu và tiền thu theo kênh" headers={['Kênh', 'Doanh thu ghi sổ', 'Phí và cước', 'Đã về', 'Chờ về', 'Khi nào về']} footer={financeTotals ? ['Tổng', money(financeTotals.revenue), money(-financeTotals.fees), money(financeTotals.collected), money(financeTotals.outstanding), ''] : undefined} rows={(['GT', 'OWNED_STORE', 'MARKETPLACE', 'D2C'] as const).map(kind => {
        const row = p.finance?.find(r => r.kind === kind)
        return [channelNames[kind], money(row?.revenueVnd), money(row ? -row.feesVnd : null), money(row?.collectedVnd), money(row?.outstandingVnd), waits.find(w => w.kind === kind)?.text]
      })} />{!p.finance && <p role="status">Chưa có báo cáo tiền thu. Không suy tiền đã về từ doanh thu đơn hàng.</p>}</Panel>
      <div className="tc-grid tc-grid--2"><Panel title="Tiền sẽ về khi nào" sub="Số ngày chờ theo luật từng kênh">{waits.map(wait => <div className="tc-wait" key={wait.name} tabIndex={0} title={`${wait.name}: ${wait.text}`}><span className="tc-wait__name"><span className={`tc-split__sw tc-ch--${wait.kind === 'GT' ? 'gt' : wait.kind === 'OWNED_STORE' ? 'own' : 'web'}`} aria-hidden="true" />{wait.name}</span><span className="tc-wait__track" role="img" aria-label={`${wait.name}: ${wait.text}`}><span className={`tc-wait__fill tc-ch--${wait.kind === 'GT' ? 'gt' : wait.kind === 'OWNED_STORE' ? 'own' : 'web'}`} style={{ '--w': `${wait.days == null ? 0 : Math.min(100, Math.max(2, wait.days * 100 / maxWaitDays))}%` } as CSSProperties} /></span><span className="tc-wait__days">{wait.text}</span></div>)}</Panel>
      <Panel title="Hàng nằm ở đâu" sub="Chuyển hàng lên kệ chuỗi riêng là chuyển kho nội bộ: chưa ghi doanh thu."><Facts rows={[
        ['Kho chung', p.inventory.commonPacks == null ? unknown : `${count(p.inventory.commonPacks)} gói`], ...ownedSites.map(site => [`Kệ cửa hàng ${site.siteId}`, `${count(owner.ownedShelfLots.filter(lot => lot.location.siteId === site.siteId).reduce((sum, lot) => sum + lot.qty, 0))} gói · chưa bán`] as [string, string]),
        ['Đang giao online', p.inventory.inTransitPacks == null ? unknown : `${count(p.inventory.inTransitPacks)} gói`], ['Hàng hoàn chờ xử lý', p.inventory.returnsPacks == null ? unknown : `${count(p.inventory.returnsPacks)} gói`], ['Giữ chỗ mở cửa hàng', money(p.inventory.reservedVnd)],
      ]} /><p className="tc-card__sub">Doanh thu chuỗi riêng ghi khi khách trả tiền: giá bán lẻ và giá vốn cùng lúc. Sell-out online tính vào thị phần đúng một lần.</p></Panel></div>
      <Panel title="Đơn online và đối soát">{orders.length ? <DataTable caption="Đơn online và đối soát" headers={['Đơn', 'Kênh', 'Trạng thái', 'Doanh thu ghi sổ', 'Phí và cước', 'Đã về', 'Chờ về', 'Ngày đối soát']} rows={orders.map(order => [order.id, channelNames[order.kind], orderStatuses[order.status], money(order.recognizedRevenueVnd), money(sumVnd(Object.values(order.fees))), order.status === 'DELIVERED' && order.settlement ? money(sumVnd([order.settlement.amountVnd, -order.settlement.outstandingVnd])) : '—', order.settlement ? money(order.settlement.outstandingVnd) : '—', order.settlement ? `Ngày ${order.settlement.dueDay}` : 'Chưa đối soát'])} /> : <p role="status">Chưa có đơn online hoặc khoản đối soát.</p>}</Panel>
      {orders.filter(order => order.status === 'DELIVERED').map(order => {
        const title = `Đơn ${channelNames[order.kind]} · ngày ${order.placedDay}`
        const fees = sumVnd(Object.values(order.fees))
        const total = order.transitLots?.reduce((sum, lot) => sum + BigInt(lot.qty) * BigInt(lot.unitCostVnd) + BigInt(lot.costRemainderVnd), 0n)
        // An unrepresentable cost is shown as unknown rather than crashing the screen.
        const cogs = total !== undefined && total <= BigInt(Number.MAX_SAFE_INTEGER) ? total : undefined
        return <Fragment key={order.id}>
          {fees > order.recognizedRevenueVnd && <Notice title={`${title} lỗ trước giá vốn`} warn>Phí và cước {money(fees)} vượt doanh thu ghi sổ {money(order.recognizedRevenueVnd)}; riêng cước người bán chịu {money(order.fees.sellerShippingVnd)}.</Notice>}
          {fees > order.recognizedRevenueVnd ? null : cogs === undefined ? <Notice title={`${title} chưa rõ giá vốn`} warn>Giá vốn chưa xác định: đơn cũ không có bản chụp giá vốn lô hàng. Phí và cước {money(fees)}; doanh thu ghi sổ {money(order.recognizedRevenueVnd)}. Chưa thể kết luận lãi/lỗ sau giá vốn.</Notice>
            : BigInt(fees) + cogs > BigInt(order.recognizedRevenueVnd) && <Notice title={`${title} lỗ sau giá vốn`} warn>Phí và cước {money(fees)} + giá vốn {money(Number(cogs))} vượt doanh thu ghi sổ {money(order.recognizedRevenueVnd)}; riêng cước người bán chịu {money(order.fees.sellerShippingVnd)}.</Notice>}
        </Fragment>
      })}
      {draftPanel}
    </>}
  </div>
}
