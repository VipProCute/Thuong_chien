import { CommandSchema, type Command, type Company, type Content, type MatchConfig, type MatchState, type ValidateCommands } from '@tc/contracts'
import { eventSchedule, modifiersFor } from './events/index.ts'
import { applyTechCommand, isTechCommand } from './tech/lifecycle.ts'

// GDD §3.1–3.3
const FREE_FEATURES: readonly string[] = ['dms.basic', 'erp.manual', 'hrms.manual']

// Cash a draft may spend = cash minus what this round already owes: due payables, POs arriving, wages (GDD §2.1, §4.4).
export const availableCash = (state: MatchState, company: Company): bigint => {
  const lastDay = state.round * 7
  return [
    ...state.payables.filter(p => p.companyId === company.id && p.dueDay <= lastDay).map(p => BigInt(p.outstandingVnd)),
    ...state.purchaseOrders.filter(p => p.companyId === company.id && p.etaDay <= lastDay).map(p => BigInt(p.qty) * BigInt(p.unitCostVnd)),
    ...company.workforce.filter(g => g.effectiveDay <= lastDay).map(g => BigInt(g.headcount) * BigInt(g.weeklyWageVnd)),
  ].reduce((cash, owed) => cash - owed, BigInt(company.cash))
}

// Legacy callers omit config; event-aware callers must supply it to reserve modified PO costs.
export const validateCommands = (state: MatchState, companyId: string, commands: Command[], content: Content, config?: MatchConfig): ReturnType<ValidateCommands> => {
  const accepted: ReturnType<ValidateCommands>['accepted'] = []
  const rejected: ReturnType<ValidateCommands>['rejected'] = []
  const company = state.companies.find(item => item.id === companyId)
  let cash = company ? availableCash(state, company) : 0n
  const supply = config ? modifiersFor(config, content, eventSchedule(config, content), state.round).supply : undefined
  const workforce = new Map<string, number>()
  for (const group of company?.workforce ?? []) workforce.set(group.role, (workforce.get(group.role) ?? 0) + group.headcount)
  // Tech commands replay in draft order on a copy of the slice, spending the same reserved cash as POs: no double-spend.
  let tech = state.techState?.companies.find(row => row.companyId === companyId)
  // Rerolls draw from the match seed, so tech needs the config (every engine caller passes it).
  const techCtx = state.techState && content.tech && config ? { seed: config.seed, content: content.tech, durationWeeks: state.techState.durationWeeks } : undefined

  for (const command of commands) {
    let reason = ''
    if (!CommandSchema.safeParse(command).success) reason = 'Lệnh không hợp lệ'
    else if (state.phase !== 'PREPARE') reason = 'Không trong giai đoạn chuẩn bị'
    else if (!company) reason = 'Không tìm thấy công ty'
    else if (isTechCommand(command)) {
      if (!tech || !techCtx) reason = 'Trận này chưa mở cửa hàng công nghệ'
      else {
        // Paying arrears also settles payables availableCash already reserved; release that reservation first.
        const reserved = command.type === 'PAY_TECH_ARREARS'
          ? tech.products.find(row => row.productId === command.productId)?.arrears.reduce((sum, row) => sum + row.outstandingVnd, 0) ?? 0 : 0
        const start = (cash > 0n ? Number(cash) : 0) + reserved
        try {
          const step = applyTechCommand(techCtx, tech, command, start)
          cash += BigInt(reserved) + BigInt(step.cashVnd - start)
          tech = step.company
        } catch (error) {
          reason = `Lệnh công nghệ bị từ chối: ${error instanceof Error ? error.message : String(error)}`
        }
      }
    } else {
      if ('skuId' in command) {
        const sku = content.skus.find(item => item.id === command.skuId)
        if (!sku || sku.categoryId !== company.categoryId) reason = 'SKU không thuộc ngành công ty'
      }
      if (!reason && command.type === 'SET_PRICE' && !FREE_FEATURES.includes('dms.sku_price')) reason = 'Cần DMS 1★ để đặt giá riêng từng SKU'
      if (!reason && command.type === 'SET_WAGE' && !FREE_FEATURES.includes('hrms.wage')) reason = 'Cần HRMS 1★ để đổi lương'
      if (!reason && command.type === 'SET_REPLENISHMENT' && !FREE_FEATURES.includes('erp.auto_po')) reason = 'Cần ERP 3★ để tự nhập theo min/target'
      if (!reason && command.type === 'SET_GT_DELIVERY_LIMIT') {
        const cluster = content.clusters.find(item => item.id === command.clusterId)
        if (!cluster || cluster.regionId !== company.regionId || !content.outlets.some(outlet => outlet.clusterId === cluster.id && company.partnerOutletIds.includes(outlet.id))) {
          reason = 'Cụm không có điểm đối tác'
        } else {
          const requested = state.gtOrders.filter(order => order.companyId === companyId && order.clusterId === cluster.id && order.skuId === command.skuId && company.partnerOutletIds.includes(order.outletId))
            .reduce((sum, order) => sum + BigInt(order.remainingQty), 0n)
          if (BigInt(command.maxPacksPerDay) > requested) reason = `Cụm đối tác chỉ đề nghị mua tối đa ${requested} gói`
        }
      }
      if (!reason && command.type === 'EXPAND_OUTLETS') {
        const region = content.regions.find(item => item.id === command.regionId)
        if (command.regionId !== company.regionId && !FREE_FEATURES.includes('dms.region_expand')) reason = 'Cần DMS 1★ để mở vùng khác'
        else if (!region || !region.open) reason = 'Địa bàn không hợp lệ'
        else reason = 'Chưa có chi phí mở điểm bán'
      }
      if (!reason && command.type === 'PLACE_PO') {
        const offer = content.suppliers.find(item => item.id === command.supplierId)?.offers.find(item => item.skuId === command.skuId)
        if (!offer) reason = 'Nhà cung cấp không bán SKU này'
        else if (command.qty < offer.moq) reason = 'Chưa đạt số lượng tối thiểu'
        else if (config?.stateRules === 'v2' && BigInt(command.qty) * BigInt(content.skus.find(sku => sku.id === command.skuId)!.pack.capacityUnits) > BigInt(company.warehouseCapacityUnits)) reason = 'Số lượng đơn hàng vượt tổng sức chứa kho'
        else {
          const categoryId = content.skus.find(sku => sku.id === command.skuId)!.categoryId
          const costBps = supply?.get(`${company.regionId}:${categoryId}`)?.supplierCostBps ?? 10000
          const unitCost = BigInt(offer.unitCostVnd) * BigInt(costBps) / 10000n
          const cost = BigInt(command.qty) * unitCost
          if (cost > BigInt(Number.MAX_SAFE_INTEGER)) reason = 'Giá trị đơn hàng quá lớn'
          else if (cost > cash) reason = `Không đủ tiền: thiếu ${cost - (cash > 0n ? cash : 0n)} VND sau khi giữ lại lương, công nợ đến hạn và đơn đã đặt`
          else cash -= cost
        }
      }
      if (!reason && (command.type === 'HIRE' || command.type === 'LAYOFF' || command.type === 'SET_WAGE')) {
        if (!content.roles.some(item => item.role === command.role)) reason = 'Vai trò không hợp lệ'
        else if (command.type !== 'SET_WAGE') {
          const count = (workforce.get(command.role) ?? 0) + (command.type === 'HIRE' ? command.count : -command.count)
          if (count < 0 || count > 10_000) reason = 'Số nhân viên không hợp lệ'
          else workforce.set(command.role, count)
        }
      }
    }
    if (reason) rejected.push({ command, reason })
    else accepted.push({ companyId, command })
  }
  return { accepted, rejected }
}
