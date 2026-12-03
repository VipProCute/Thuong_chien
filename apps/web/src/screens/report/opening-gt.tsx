import type { WeeklyReport } from '@tc/contracts'
import { Card } from '@tc/ui'
import type { PublicContent } from '../types.ts'

const number = (value: number) => value.toLocaleString('vi-VN')

export default function OpeningGtCard({ opening, content }: { opening: NonNullable<WeeklyReport['openingGtDay1']>; content: PublicContent }) {
  return <Card title="Ngày 1 kênh GT" subtitle="Kệ tạp hóa của bạn sau giao hàng, trước và sau lượt bán ngày 1. Đơn vị: gói." className="tc-report-opening">
    <div className="tc-stack">
      <dl className="tc-stack tc-stack--sm">
        <div className="tc-report-opening__row"><dt>Đã giao ngày 1</dt><dd>{number(opening.deliveredPacks)}</dd></div>
        <div className="tc-report-opening__row"><dt>Kệ của bạn trước bán</dt><dd>{number(opening.shelfBeforeSalesPacks)}</dd></div>
        <div className="tc-report-opening__row"><dt>Kệ của bạn sau bán</dt><dd>{number(opening.shelfAfterSalesPacks)}</dd></div>
        <div className="tc-report-opening__row"><dt>Nhu cầu đã đáp ứng từ kệ của bạn</dt><dd>{number(opening.demandFulfilledPacks)}</dd></div>
      </dl>
      <div className="tc-stack tc-stack--sm">
        <h3 className="tc-field__label">Nhu cầu thị trường chưa được đáp ứng · ngày 1</h3>
        <p className="tc-card__sub">Tổng nhu cầu chưa được đáp ứng của toàn thị trường tại các cụm và sản phẩm bạn có kệ GT, không phải doanh số bị mất riêng của bạn.</p>
        {opening.marketLostDemand.length ? <dl className="tc-stack tc-stack--sm" aria-label="Nhu cầu thị trường chưa được đáp ứng theo cụm và sản phẩm">{opening.marketLostDemand.map((row, index) => <div className="tc-report-opening__row tc-report-opening__lost" key={index}>
          <dt>{content.clusters.find(cluster => cluster.id === row.clusterId)?.name ?? 'Cụm chưa có tên'} · {content.skus.find(sku => sku.id === row.skuId)?.name ?? 'Sản phẩm chưa có tên'}</dt><dd>{number(row.lostPacks)} gói</dd>
        </div>)}</dl> : <p className="tc-muted">Chưa có số liệu nhu cầu chưa được đáp ứng theo cụm và sản phẩm.</p>}
      </div>
    </div>
  </Card>
}
