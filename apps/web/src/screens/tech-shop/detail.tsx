import type { ReactNode, Ref } from 'react'
import type { TechContent, TechOwnedProduct, TechProduct } from '@tc/contracts'
import { formatVnd, Icon } from '@tc/ui'
import { paid, Panel, ratioVnd, Stars, starText } from './presentation.tsx'
import type { TechEstimate } from './types.ts'

export function TechDetail({ product, owned, stars, content, week, weeksTotal, estimate, synergy, upgradeAction, actions, onClose, onRetry, panelRef }: {
  product: TechProduct; owned?: TechOwnedProduct; stars: number; content: TechContent; week: number; weeksTotal: number
  estimate?: TechEstimate; synergy: ReactNode; upgradeAction: ReactNode; actions: ReactNode
  onClose: () => void; onRetry: () => void; panelRef: Ref<HTMLElement>
}) {
  const family = content.families.find(f => f.id === product.familyId)!
  const minWeek = weeksTotal === 12 ? content.rules.star3MinWeek.weeks12 : content.rules.star3MinWeek.weeks26And52
  const remaining = Math.max(0, weeksTotal - week + 1)
  const positive = estimate?.status === 'ready' && estimate.netSavingVnd > 0
  const recovers = positive && estimate.paybackWeeks !== null && estimate.paybackWeeks <= remaining
  const requires = family.requires
  return <aside ref={panelRef} className="tc-drawer tc-drawer--open tc-detail" role="dialog" aria-modal="false" aria-labelledby="tech-detail-title" tabIndex={-1}>
    <div className="tc-drawer__grabber" aria-hidden="true" />
    <header className="tc-drawer__head"><div className="tc-row"><span className={`tc-tile${family.kind === 'ACTIVE' ? ' tc-tile--active' : ''}`} aria-hidden="true">{family.id.toUpperCase().replaceAll('_', ' ')}</span><div><h2 className="tc-drawer__title" id="tech-detail-title">{product.publicName}</h2><p className="tc-card__sub">{family.name} · <Stars stars={stars} /> {stars}★ · {owned ? owned.equipped ? 'Đang trang bị' : 'Trong hàng chờ' : 'Bản chào bán'}</p></div></div><button type="button" className="tc-btn tc-btn--ghost tc-btn--icon" aria-label="Đóng chi tiết" onClick={onClose}><Icon name="close" /></button></header>
    <div className="tc-drawer__body tc-detail__body">
      <section className="tc-detail__section"><h3 className="tc-detail__h">Bản {stars}★ {owned?.equipped ? 'đang dùng' : 'sẽ'} làm gì</h3><p className="tc-effects">{starText(family, stars)}</p><p className="tc-detail__why">{family.kind === 'ACTIVE' ? 'Tính năng sao cao bao gồm các tính năng đã mở ở sao thấp.' : 'Sao cao thay sao thấp, không cộng dồn hiệu ứng. Công nghệ bổ trợ không có màn hình riêng.'} Hiệu lực từ tuần sau khi chốt.</p>
        <p className="tc-detail__why">{requires.equippedFamilyIds.length > 0 ? `Cần trang bị: ${requires.equippedFamilyIds.map(id => content.families.find(f => f.id === id)?.name ?? 'Công nghệ bổ trợ').join(', ')}. ` : 'Không yêu cầu công nghệ khác. '}{requires.minHistoryWeeks > 0 && `Cần ${requires.minHistoryWeeks} tuần lịch sử. `}{requires.minPaidActiveApps > 0 && `Cần ${requires.minPaidActiveApps} ứng dụng chủ động trả phí. `}</p>
        {family.kind === 'PASSIVE' && family.stars[stars - 1]!.effects.map(effect => <p className="tc-detail__why" key={effect.metric}>Giới hạn hiệu ứng: {effect.operation === 'SET_WEEKS' ? `${effect.cap} tuần` : effect.operation === 'SET_LEVEL' ? `cấp ${effect.cap}` : `${effect.cap / 100}%`}.{effect.requires.equippedFamilyIds.length > 0 && ` Cần trang bị ${effect.requires.equippedFamilyIds.map(id => content.families.find(f => f.id === id)?.name ?? 'Công nghệ bổ trợ').join(', ')}.`}{effect.requires.minHistoryWeeks > 0 && ` Cần ${effect.requires.minHistoryWeeks} tuần dữ liệu.`}{effect.requires.minPaidActiveApps > 0 && ` Cần ${effect.requires.minPaidActiveApps} ứng dụng chủ động trả phí.`}</p>)}
      </section>
      <section className="tc-detail__section"><h3 className="tc-detail__h">Ba bậc sao</h3><div className="tc-table-wrap"><table className="tc-table tc-table--compact"><caption className="tc-sr-only">Hiệu ứng, phí và giá theo sao của {product.publicName}</caption><thead><tr><th scope="col">Sao</th><th scope="col">Hiệu ứng và tính năng</th><th scope="col" className="tc-num">Phí/tuần · giá lên</th></tr></thead><tbody>{family.stars.map((star, i) => <tr key={i} className={stars === i + 1 ? 'tc-table__row--focus' : undefined}><th scope="row"><Stars stars={i + 1} />{stars === i + 1 && <span className="tc-badge tc-badge--ok">{owned ? 'Đang sở hữu' : 'Đang xem'}</span>}</th><td>{starText(family, i + 1)}</td><td className="tc-num">{formatVnd(star.weeklyFeeVnd)} · {formatVnd(ratioVnd(family.basePriceVnd, (i + 1) * 10_000))}{i === 2 && week < minWeek && <span className="tc-locked__chip">Từ tuần {minWeek}</span>}</td></tr>)}</tbody></table></div>{upgradeAction}</section>
      <section className="tc-detail__section"><h3 className="tc-detail__h">Đổi gì trong DMS, ERP, HRMS <span className="tc-badge tc-badge--est">ước tính</span></h3>
        {estimate?.impacts.length ? <div className="tc-impact">{estimate.impacts.map(impact => <div className="tc-impact__cell" key={impact.app}><span className={`tc-impact__app${impact.from ? '' : ' tc-impact__app--none'}`}>{impact.app}</span><div className="tc-impact__line">{impact.from && <span className="tc-impact__from">{impact.from}</span>}<span className="tc-impact__to">{impact.to}</span></div><p className="tc-impact__txt">{impact.note}</p></div>)}</div> : <p className="tc-detail__why">Chưa có dữ liệu tác động. Không suy đoán kết quả từ hiệu ứng danh mục.</p>}
        <p className="tc-detail__why">{estimate && estimate.historyWeeks > 0 ? `Dựa trên ${estimate.historyWeeks} tuần dữ liệu gần nhất của bạn, không phải kết quả mô phỏng tương lai.` : 'Cần dữ liệu quan sát của công ty để ước tính tác động.'}</p>
      </section>
      <section className="tc-detail__section"><h3 className="tc-detail__h">Hoàn vốn <span className="tc-badge tc-badge--est">ước tính</span></h3>
        {estimate?.status === 'loading' ? <div className="tc-state tc-state--inline" role="status"><span className="tc-spinner" aria-hidden="true" />Đang tải ước tính…</div>
          : estimate?.status === 'error' ? <div className="tc-state tc-state--error tc-state--inline" role="alert"><h4 className="tc-state__title">Không tải được ước tính</h4><p className="tc-state__text">{estimate.error} Hiệu ứng và bảng sao vẫn đúng. Lệnh nháp của bạn được giữ.</p><button type="button" className="tc-btn tc-btn--primary" onClick={onRetry}>Thử lại ước tính</button></div>
            : estimate?.status === 'ready' ? <>
              <dl className="tc-kv tc-kv--sm"><dt>Tổng đã mua</dt><dd>{owned ? formatVnd(paid(owned)) : 'Chưa mua'}</dd>{estimate.baseline && <><dt>{estimate.baseline.label}</dt><dd>{formatVnd(estimate.baseline.valueVnd)}/tuần</dd></>}<dt>Tiết kiệm trực tiếp</dt><dd>{formatVnd(estimate.directSavingVnd, true)}/tuần</dd><dt>Phí duy trì sau hiệp lực</dt><dd>{formatVnd(estimate.upkeepVnd)}/tuần</dd><dt>Tiết kiệm ròng</dt><dd>{formatVnd(estimate.netSavingVnd, true)}/tuần</dd></dl>
              <div className={`tc-payback${!positive || estimate.paybackWeeks === null ? ' tc-payback--none' : recovers ? ' tc-payback--ok' : ''}`} role="group" aria-label="Hoàn vốn ước tính"><span className="tc-card__sub">Hoàn vốn tĩnh · ước tính</span><span className="tc-payback__value">{positive && estimate.paybackWeeks !== null ? <>≈ {estimate.paybackWeeks.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} <small>tuần</small></> : 'Chưa thể tính'}</span><p className="tc-payback__verdict">{!positive ? 'Không tính hoàn vốn khi tiết kiệm ròng ≤ 0.' : estimate.paybackWeeks === null ? 'Chưa đủ lịch sử tiết kiệm ròng dương.' : `${recovers ? '✓ Có thể hoàn vốn' : '⚠ Khó hoàn vốn'} trong ${remaining} tuần còn lại tính cả tuần này. Không quy công suất tăng thêm thành tiền.`}</p></div>
              {estimate.upgrade && <p className="tc-detail__why">Nâng tiếp: thêm {formatVnd(estimate.upgrade.priceVnd)}, ròng thêm {formatVnd(estimate.upgrade.netSavingVnd, true)}/tuần · {estimate.upgrade.paybackWeeks === null ? 'chưa thể tính hoàn vốn riêng' : `hoàn vốn riêng ≈ ${estimate.upgrade.paybackWeeks.toLocaleString('vi-VN')} tuần`}.</p>}
            </> : <div className="tc-payback tc-payback--none"><strong>Chưa có ước tính hoàn vốn</strong><p>Cần dữ liệu tiết kiệm quan sát; không dùng số minh họa thay cho kết quả của bạn.</p></div>}
        <p className="tc-formula">Tiết kiệm ròng = tiết kiệm trực tiếp − phí duy trì. Hoàn vốn = tổng đã mua ÷ tiết kiệm ròng. Cửa sổ tiết kiệm ròng dương: 4 tuần.</p>
      </section>
      <Panel title="Hiệp lực nhà cung cấp"><div className="tc-card__body">{synergy}</div></Panel>
    </div><footer className="tc-drawer__foot"><div className="tc-detail__acts">{actions}</div></footer>
  </aside>
}
