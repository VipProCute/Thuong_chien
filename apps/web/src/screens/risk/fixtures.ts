import { MarketEventSchema, RiskContentSchema, RiskOwnerProjectionSchema, type RiskOwnerProjection } from '@tc/contracts'
import { betaRisk } from '../../../../../packages/content/src/beta-risk.ts'
import type { RiskScreenProps, RiskTargetOptions } from './types.ts'

export const riskContentFixture = RiskContentSchema.parse(betaRisk)
const scope = { kind: 'COMPANY' as const, companyId: 'company-me' }
const incident = { scope, affectedWeeklyVolumePacks: 10_000, lostVolumePacks: 0, lostStockPacks: 0, exposedStockCostVnd: 0, lostStockCostVnd: 0, recoveryFeeVnd: 0, directLossCapVnd: 0 }
export function riskOwnerFixture(overrides: Partial<RiskOwnerProjection> = {}): RiskOwnerProjection {
  return RiskOwnerProjectionSchema.parse({
    companyId: 'company-me', matchWeeks: 52, asOfRound: 10, asOfDay: 68,
    settings: { peace: false, disruptionEnabled: true, cyberEnabled: true, hazardsEnabled: true },
    lastCardRound: null, shieldThroughRound: 12, lastMajorIncidentRound: 10,
    counterWindow: { resolveRound: 10, equipmentThroughRound: 9, counters: [{ family: 'Anti-DDoS', star: 1 }, { family: 'EDR', star: 1 }] },
    incidents: [
      { ...incident, id: 'power-old', source: { kind: 'HAZARD', hazardId: 'power_outage', eventId: 'event-power' }, scope: { kind: 'REGION', regionId: 'industrial' }, startedDay: 28, endsDayExclusive: 30, lostStockPacks: 40, exposedStockCostVnd: 40_000_000, lostStockCostVnd: 4_000_000, directLossCapVnd: 10_000_000 },
      { ...incident, id: 'flood', source: { kind: 'HAZARD', hazardId: 'warehouse_flood', eventId: 'event-flood' }, scope: { kind: 'WAREHOUSE', companyId: 'company-me', warehouseId: 'warehouse-kcn', regionId: 'industrial' }, startedDay: 63, endsDayExclusive: 65, lostStockPacks: 96, exposedStockCostVnd: 180_000_000, lostStockCostVnd: 9_600_000, directLossCapVnd: 12_000_000 },
      { ...incident, id: 'card', source: { kind: 'CARD', cardId: 'malware', playId: 'incoming-play' }, startedDay: 64, endsDayExclusive: 67, lostVolumePacks: 1000, recoveryFeeVnd: 6_000_000, directLossCapVnd: 10_000_000 },
      { ...incident, id: 'cyber', source: { kind: 'CYBER', threat: 'channel_jam' }, startedDay: 66, endsDayExclusive: 67 },
      { ...incident, id: 'datacenter', source: { kind: 'HAZARD', hazardId: 'datacenter_outage', eventId: 'event-data' }, startedDay: 66, endsDayExclusive: 69 },
    ],
    insurance: { enabled: true, coveredRound: 10, averageInventoryCostVnd: 180_000_000, premiumVnd: 540_000, claims: [
      { id: 'paid', eventId: 'event-power', peril: 'power_outage', incurredDay: 28, dueDay: 42, coveredLostCostVnd: 4_000_000, payoutVnd: 3_200_000, paidDay: 42 },
      { id: 'pending', eventId: 'event-flood', peril: 'warehouse_flood', incurredDay: 64, dueDay: 78, coveredLostCostVnd: 9_600_000, payoutVnd: 7_680_000, paidDay: null },
    ] },
    targets: [
      { companyId: 'rival-a', defenseBand: 'thick', exposures: ['digital_order_channel', 'd2c_web'], insolvent: false, shieldThroughRound: 0 },
      { companyId: 'rival-b', defenseBand: 'thin', exposures: ['digital_order_channel', 'vendor_app'], insolvent: false, shieldThroughRound: 0 },
      { companyId: 'rival-c', defenseBand: 'medium', exposures: ['digital_order_channel', 'd2c_web', 'vendor_app'], insolvent: false, shieldThroughRound: 0 },
      { companyId: 'rival-d', defenseBand: 'medium', exposures: ['digital_order_channel'], insolvent: false, shieldThroughRound: 0 },
    ],
    estimates: [
      { threat: 'channel_jam', exposed: true, residualRiskBand: 'medium', counterFamilies: ['Anti-DDoS'], lossPreventedVnd: 2_000_000 },
      { threat: 'web_break', exposed: false, residualRiskBand: 'none', counterFamilies: [], lossPreventedVnd: 0 },
      { threat: 'malware', exposed: true, residualRiskBand: 'medium', counterFamilies: ['EDR'], lossPreventedVnd: 0 },
      { threat: 'data_lock', exposed: true, residualRiskBand: 'high', counterFamilies: ['EDR'], lossPreventedVnd: 0 },
    ],
    outgoingCards: [{ id: 'outgoing', round: 10, attackerCompanyId: 'company-me', targetCompanyId: 'rival-a', cardId: 'channel_jam', outcome: 'FAILED', chargedVnd: 6_000_000, refundedVnd: 0, traced: false }],
    warnings: [
      { issuedRound: 10, forRound: 11, regionId: 'industrial', band: 'high' },
      { issuedRound: 10, forRound: 11, regionId: 'new-town', band: 'medium' },
      { issuedRound: 10, forRound: 11, regionId: 'residential', band: 'low' },
    ],
    seasonWindows: [{ startRound: 8, endRound: 13 }],
    traceNotices: [{ round: 10, attackerCompanyId: 'rival-d', cardId: 'data_lock' }],
    ...overrides,
  })
}
const noop = () => {}
export function riskPropsFixture(overrides: Partial<RiskScreenProps> = {}): RiskScreenProps {
  const owner = riskOwnerFixture()
  const targetOptions = Object.fromEntries(riskContentFixture.cards.map(card => {
    const targets = owner.targets.filter(target => card.needs === 'any' || target.exposures.includes(card.needs))
    return [card.id, { targets, hiddenCount: 7 - targets.length } satisfies RiskTargetOptions]
  }))
  return {
    owner, content: riskContentFixture, openingCashVnd: 94_000_000, draftCashVnd: 94_000_000,
    ownDefenseBand: 'medium', peaceAllowed: false, targetOptions,
    companies: { 'rival-a': { name: 'Minh Phát', kind: 'NPC', overlap: 'Cao', rank: 1 }, 'rival-b': { name: 'Tân Hòa', kind: 'NPC', overlap: 'Vừa', rank: 2 }, 'rival-c': { name: 'Khánh Vy', kind: 'người chơi', overlap: 'Cao', rank: 4 }, 'rival-d': { name: 'Số Việt', kind: 'NPC', overlap: 'Thấp', rank: 6 } },
    regionNames: { industrial: 'Khu Công Nghiệp', 'new-town': 'Đô Thị Mới', residential: 'Khu Dân Cư' }, locationNames: { 'warehouse-kcn': 'Kho KCN-1' },
    incidentDetails: {
      flood: { description: 'Ngập kho KCN-1. Mất hàng theo giá vốn, không phải giá bán. Mọi công ty có kho ở khu cùng chịu sự kiện.', lostRevenueVnd: 3_200_000 },
      card: { description: 'Công suất admin và xử lý đơn kho −50% trong 3 ngày; trần 25% sản lượng tuần của phần bị ảnh hưởng.', calculation: [
        { label: 'Phòng thủ chốt trước tuần bị tấn công: EDR 1★, Anti-DDoS 1★.', value: 'đã chốt' },
        { label: 'Ngăn chặn: EDR giảm xác suất 30%.', value: '70% → 49%' },
        { label: 'Tung xúc xắc theo hạt giống của trận.', value: 'trúng' },
        { label: 'Giảm tác động: chưa có Backup/DR.', value: '−50%' },
        { label: 'Thời gian và phí khắc phục.', value: '3 ngày · 6 tr' },
        { label: 'Trần 25% sản lượng phần bị ảnh hưởng và nghĩa vụ bắt buộc.', value: 'đạt' },
      ] },
      cyber: { description: 'Sự cố ngẫu nhiên do mức số hóa, không phải thẻ của ai. Phòng thủ đã ngăn thiệt hại trực tiếp.' },
      datacenter: { description: 'Hạ tầng dữ liệu gián đoạn; app về thủ công 0★, tự động tắt. Các ô nét đứt là thời gian phục hồi được cứu.', recovery: [{ day: 66, state: 'down', label: 'gián đoạn' }, { day: 67, state: 'saved', label: 'được cứu' }, { day: 68, state: 'saved', label: 'được cứu' }, { day: 69, state: 'up', label: 'phục hồi' }] },
    },
    marketEvents: [{ event: MarketEventSchema.pick({ id: true, name: true, newsText: true }).parse({ id: 'fee-rise', name: 'Sàn tăng phí từ tuần 11', newsText: 'Phí Chợ Mạng Sen thay đổi trong 3 tuần. Xem lại giá online.' }), fromRound: 11, throughRound: 13 }],
    onCommand: noop, onUndoCard: noop, onPeaceChange: noop, onRetry: noop, onRetryTargets: noop, onViewDraft: noop, onOpenChannels: noop, onBack: noop,
    ...overrides,
  }
}
export function riskFixtures(): Record<string, RiskScreenProps> {
  const base = riskPropsFixture()
  const owner = base.owner!
  const quiet = riskOwnerFixture({ incidents: [], insurance: { ...owner.insurance, claims: [] }, outgoingCards: [], traceNotices: [], warnings: [], shieldThroughRound: 0, lastMajorIncidentRound: null })
  return {
    cards: base, picker: { ...base, initialCardId: 'channel_jam' }, incidents: { ...base, initialView: 'incidents' }, insurance: { ...base, initialView: 'insurance' }, report: { ...base, initialView: 'report' },
    'report-success': { ...base, initialView: 'report', owner: riskOwnerFixture({ outgoingCards: [{ ...owner.outgoingCards[0]!, outcome: 'SUCCEEDED', traced: true }] }) },
    'report-refund': { ...base, initialView: 'report', owner: riskOwnerFixture({ outgoingCards: [{ ...owner.outgoingCards[0]!, outcome: 'REFUNDED', refundedVnd: 6_000_000 }] }) },
    loading: { ...base, loading: true }, error: { ...base, error: 'Kết nối bị gián đoạn.' }, empty: { ...base, owner: null },
    early: { ...base, owner: riskOwnerFixture({ ...quiet, asOfRound: 6, asOfDay: 35, counterWindow: { resolveRound: 6, equipmentThroughRound: 5, counters: [] }, insurance: { ...quiet.insurance, coveredRound: 6 } }) },
    peace: { ...base, peaceAllowed: true, owner: riskOwnerFixture({ ...quiet, settings: { ...owner.settings, peace: true } }) },
    cooldown: { ...base, owner: riskOwnerFixture({ lastCardRound: 9 }) }, shield: base,
    cap: { ...base, openingCashVnd: 38_000_000 }, short: { ...base, draftCashVnd: 310_000 },
    locked: { ...base, lockedReason: 'Pha chuẩn bị đã kết thúc' }, pending: { ...base, pending: true },
    'no-targets': { ...base, initialCardId: 'web_break', targetOptions: { web_break: { targets: [], hiddenCount: 7 } } },
    'targets-loading': { ...base, initialCardId: 'channel_jam', targetsStatus: { channel_jam: { loading: true } } },
    'targets-error': { ...base, initialCardId: 'channel_jam', targetsStatus: { channel_jam: { error: 'Không kết nối được.' } } },
    rejected: { ...base, initialCardId: 'channel_jam', actionError: 'Mục tiêu không còn hợp lệ (phiên bản cũ).' },
    draft: { ...base, draftCard: { type: 'PLAY_DISRUPTION_CARD', cardId: 'channel_jam', targetCompanyId: 'rival-a' }, draftCashVnd: 88_000_000 },
    storm: { ...base, initialView: 'incidents', owner: riskOwnerFixture({ incidents: [{ ...incident, id: 'storm', source: { kind: 'HAZARD', hazardId: 'storm_flood', eventId: 'event-storm' }, scope: { kind: 'ROUTE', regionId: 'industrial', routeId: 'main-route' }, startedDay: 66, endsDayExclusive: 70, lostVolumePacks: 500 }], insurance: { ...owner.insurance, claims: [] } }) },
    power: { ...base, initialView: 'incidents', owner: riskOwnerFixture({ incidents: [{ ...incident, id: 'power', source: { kind: 'HAZARD', hazardId: 'power_outage', eventId: 'event-current-power' }, scope: { kind: 'REGION', regionId: 'industrial' }, startedDay: 67, endsDayExclusive: 69 }], insurance: { ...owner.insurance, claims: [] } }) },
    quiet: { ...base, owner: quiet, initialView: 'incidents' }, 'report-empty': { ...base, owner: quiet, initialView: 'report' },
    'insurance-off': { ...base, initialView: 'insurance', owner: riskOwnerFixture({ ...quiet, insurance: { ...quiet.insurance, enabled: false, coveredRound: null, premiumVnd: 0 } }) },
    'insurance-short': { ...base, initialView: 'insurance', draftCashVnd: 310_000, owner: riskOwnerFixture({ ...quiet, insurance: { ...quiet.insurance, enabled: false, coveredRound: null, premiumVnd: 0 } }) },
    'insurance-error': { ...base, initialView: 'insurance', owner: riskOwnerFixture({ ...quiet, insurance: { ...quiet.insurance, enabled: false, coveredRound: null, premiumVnd: 0 } }), insuranceError: 'Máy chủ từ chối lệnh. Hợp đồng chưa được bật.' },
    'claim-rejected': { ...base, initialView: 'insurance', owner: riskOwnerFixture({ insurance: { ...owner.insurance, claims: [] } }), rejectedClaims: [{ incidentId: 'flood', reason: 'Bảo hiểm chưa bật lúc xảy ra' }] },
    'claims-empty': { ...base, initialView: 'insurance', owner: quiet },
  }
}
