import type { ButtonHTMLAttributes, ReactNode } from 'react'
import type { TechEffect, TechFamily, TechOwnedProduct } from '@tc/contracts'
import { formatVnd, Icon } from '@tc/ui'

export function totalVnd(values: readonly number[]): number {
  const total = values.reduce((sum, value) => {
    if (!Number.isSafeInteger(value)) throw new RangeError('VND must be a safe integer')
    return sum + BigInt(value)
  }, 0n)
  if (total > BigInt(Number.MAX_SAFE_INTEGER) || total < BigInt(Number.MIN_SAFE_INTEGER)) throw new RangeError('VND total overflows')
  return Number(total)
}
export function ratioVnd(value: number, bps: number): number {
  if (!Number.isSafeInteger(value) || !Number.isSafeInteger(bps)) throw new RangeError('VND must be a safe integer')
  const result = BigInt(value) * BigInt(bps) / 10_000n
  if (result > BigInt(Number.MAX_SAFE_INTEGER) || result < BigInt(Number.MIN_SAFE_INTEGER)) throw new RangeError('VND total overflows')
  return Number(result)
}
export const paid = (product: TechOwnedProduct) => totalVnd(product.purchasePaymentsVnd)
export const pct = (bps: number) => (bps / 100).toLocaleString('vi-VN', { maximumFractionDigits: 2 }) + '%'

const metrics: Record<TechEffect['metric'], string> = {
  process_loss: 'Hao hụt xử lý', pick_capacity: 'Công suất nhặt hàng', transport_cost: 'Cước vận tải biến đổi',
  retention: 'Giữ chân khách hàng', theft_loss: 'Thất thoát do trộm', supplier_delay_risk: 'Rủi ro giao hàng trễ',
  cross_app_history: 'Lịch sử liên ứng dụng', diagnosis: 'Chẩn đoán dữ liệu', forecast_error: 'Sai số dự báo',
  admin_workload: 'Khối lượng hành chính', infra_cost: 'Chi phí hạ tầng số', sync_latency: 'Độ trễ đồng bộ',
  ddos_impact: 'Tác động gián đoạn đơn số', web_incident_risk: 'Rủi ro sự cố web', malware_risk: 'Rủi ro mã độc',
  data_loss: 'Mất dữ liệu', network_risk: 'Rủi ro mạng', cyber_recovery_time: 'Thời gian phục hồi sự cố số',
  it_fee: 'Phí CNTT', admin_cost: 'Chi phí hành chính biến đổi', outlet_acquisition: 'Khả năng mở điểm bán',
  sales_capacity: 'Công suất bán hàng', infra_recovery_time: 'Thời gian phục hồi hạ tầng',
  receivable_collection_time: 'Thời gian thu công nợ', facility_expansion_cost: 'Chi phí mở rộng cơ sở',
  residual_cyber_loss: 'Thiệt hại sự cố số còn lại', marketing_efficiency: 'Hiệu quả tiếp thị',
}
const featureLabels: Record<string, string> = {
  'dms.basic': 'Bán hàng cơ bản', 'dms.sku_price': 'Giá riêng từng SKU', 'dms.region_expand': 'Mở rộng vùng',
  'dms.sales_assignment': 'Phân bổ nhân viên bán hàng', 'dms.discount': 'Chiết khấu', 'dms.region_price': 'Giá theo vùng',
  'dms.promotion': 'Khuyến mại', 'dms.segment': 'Phân khúc khách hàng', 'dms.marketing': 'Tiếp thị',
  'dms.credit_policy': 'Chính sách công nợ', 'dms.segment_price': 'Giá theo phân khúc', 'dms.competitor_rule': 'Quy tắc cạnh tranh',
  'dms.exclusive': 'Phân phối độc quyền', 'dms.auto_price': 'Tự động định giá', 'dms.auto_expand': 'Tự động mở rộng',
  'erp.manual': 'Mua hàng thủ công', 'erp.multi_supplier': 'Chia đơn nhiều nguồn', 'erp.credit': 'Tín dụng nhà cung cấp',
  'erp.loan': 'Vay và trả nợ', 'erp.cost_view': 'Chi phí theo nghiệp vụ', 'erp.long_contract': 'Hợp đồng dài hạn',
  'erp.budget': 'Ngân sách', 'erp.asset_buy': 'Mua tài sản', 'erp.source_mix': 'Phối hợp nguồn cung', 'erp.margin_view': 'Biên lợi nhuận',
  'erp.auto_po': 'Tự động đặt hàng', 'erp.investment_plan': 'Kế hoạch đầu tư', 'erp.refinance': 'Tái cấp vốn',
  'erp.cash_floor': 'Sàn tiền mặt', 'erp.auto_budget': 'Tự động phân bổ ngân sách', 'hrms.manual': 'Nhân sự cơ bản',
  'hrms.role_hire': 'Tuyển theo vai trò', 'hrms.wage': 'Điều chỉnh lương', 'hrms.transfer': 'Điều chuyển nhân sự',
  'hrms.productivity': 'Năng suất', 'hrms.expert': 'Chuyên gia', 'hrms.kpi': 'Chỉ tiêu hiệu suất', 'hrms.training': 'Đào tạo',
  'hrms.manager': 'Quản lý', 'hrms.retention': 'Giữ chân nhân viên', 'hrms.executive': 'Lãnh đạo',
  'hrms.auto_hire': 'Tự động tuyển dụng', 'hrms.budget': 'Ngân sách nhân sự', 'hrms.auto_allocate': 'Tự động phân bổ nhân sự',
  'hrms.delegate': 'Ủy quyền',
}
export function effectText(effect: TechEffect): string {
  const value = effect.operation === 'SET_WEEKS' ? `${effect.value} tuần`
    : effect.operation === 'SET_LEVEL' ? `cấp ${effect.value}`
      : `${effect.operation === 'ADD_BPS' ? '+' : '−'}${pct(effect.value)}`
  return `${metrics[effect.metric]} ${value}`
}
export function starText(family: TechFamily, stars: number): string {
  if (family.kind === 'PASSIVE') return family.stars[stars - 1]!.effects.map(effectText).join(' · ')
  return family.stars.slice(0, stars).flatMap(star => star.features).map(feature => featureLabels[feature] ?? 'Tính năng công nghệ').join(' · ')
}
export function Stars({ stars, next }: { stars: number; next?: number }) {
  return <span className="tc-stars" role="img" aria-label={`${stars} trên 3 sao${next ? `, lần mua tiếp lên ${next} sao` : ''}`}>
    {[1, 2, 3].map(n => <svg key={n} className={`tc-icon tc-stars__s--${n <= stars ? 'on' : n === next ? 'next' : 'off'}`} viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l2.6 5.5 6 .8-4.4 4.2 1.1 6-5.3-2.9-5.3 2.9 1.1-6L3.4 9.8l6-.8z" /></svg>)}
  </span>
}
export function Action({ reason, id, children, className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { reason?: string; id: string }) {
  const control = <button {...props} type="button" className={`tc-btn ${className}`} disabled={!!reason || !!props.disabled} aria-disabled={!!reason || !!props.disabled || undefined} aria-describedby={reason ? `${id}-reason` : undefined}>{children}</button>
  // Only a locked control gets the full-row wrapper with its visible reason chip; enabled ones flow as a button row.
  return reason ? <span className="tc-locked">{control}<span className="tc-locked__chip" id={`${id}-reason`}><Icon name="lock" size="sm" />{reason}</span></span> : control
}
export function Panel({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
  return <section className="tc-card" aria-label={title}><header className="tc-card__head"><div><h2 className="tc-card__title">{title}</h2>{sub && <p className="tc-card__sub">{sub}</p>}</div></header>{children}</section>
}
export function Meter({ label, value, total = 100, text }: { label: string; value: number; total?: number; text?: string }) {
  const caption = text ?? `${value}/${total}`
  return <div className="tc-tech-meter" tabIndex={0} role="img" aria-label={`${label}: ${caption}`}>
    <span>{label}</span><span className="tc-bar" aria-hidden="true"><span className="tc-bar__fill" style={{ width: `${Math.min(100, Math.max(0, Math.round(value / total * 10000) / 100))}%` }} /></span><strong>{caption}</strong>
    <span className="tc-tech-meter__tip" aria-hidden="true">{label} · {caption}</span>
  </div>
}
export function CashFacts({ cash, cost }: { cash: number; cost: number }) {
  return <><dt>Tiền mặt dự thảo</dt><dd>{formatVnd(cash)} → {formatVnd(totalVnd([cash, -cost]))}</dd></>
}
