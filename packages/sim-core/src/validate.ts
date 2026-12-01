import {
  ChannelCommandSchemas, CommandSchema, CompanyChannelStateSchema, CompanyFinanceStateSchema, CompanySchema, FinanceContentSchema,
  IdSchema, MoneyVndSchema, QtySchema, RoundSchema, type Command, type Company, type CompanyFinanceState, type Content,
  type ChannelCommand, type CompanyChannelState, type FinanceCommand, type LedgerEntry, type MatchConfig, type MatchState, type PurchaseOrder, type ValidateCommands,
} from '@tc/contracts'
import { eventSchedule, modifiersFor } from './events/index.ts'
import { applyTechCommand, isTechCommand, techEffects } from './tech/lifecycle.ts'
import { accrueErpLoanInterest, borrowErpLoan, planErpPurchases, repayErpLoan, setErpCreditLimits } from './tech/erp.ts'
import { applyDmsCommands } from './tech/dms.ts'
import { activateOnlineChannels, closeOnlineChannel, openOnlineChannel } from './channels/online.ts'
import { activateSites, closeSite, resolveSiteOpenings } from './channels/sites.ts'

export function siteOpeningGate(content: Content, company: Company, channels: CompanyChannelState, siteId: string,
  week: number, activeStars: { DMS: number | null; ERP: number | null; TMS: number | null }, cashVnd: bigint) {
  const site = content.channels?.retailSites.find(row => row.id === siteId)
  if (site?.staffRequired === undefined) throw new Error('Site staffing requirements are not defined in content')
  const committed = channels.retailSites.filter(row => row.status !== 'CLOSED').reduce((sum, row) => {
    const required = content.channels!.retailSites.find(site => site.id === row.siteId)?.staffRequired
    if (required === undefined) throw new Error('Signed site staffing requirements are not defined in content')
    return QtySchema.parse(sum + required)
  }, 0)
  const sales = company.workforce.filter(row => row.role === 'sales' && row.effectiveDay <= (week - 1) * 7 + 1)
    .reduce((sum, row) => QtySchema.parse(sum + row.headcount), 0)
  return { companyId: company.id, activeStars, cashVnd: MoneyVndSchema.parse(Number(cashVnd > 0n ? cashVnd : 0n)),
    staffAvailable: Math.max(0, sales - committed), staffRequired: site.staffRequired,
    requiredHandling: content.categories.filter(row => row.id === company.categoryId).map(row => row.storage) }
}

export const isFinanceCommand = (command: Command): command is FinanceCommand =>
  command.type === 'BORROW_LOAN' || command.type === 'REPAY_LOAN' || command.type === 'SET_CREDIT_LIMITS' || command.type === 'PLACE_CREDIT_PO'
const channelTypes = new Set<string>(ChannelCommandSchemas.map(schema => schema.shape.type.value))
export const isChannelCommand = (command: Command): command is ChannelCommand => channelTypes.has(command.type)

/** Shared draft transition; site bids project a win to reserve cash and staff until the lock's contest. */
export function applyChannelCommand(input: {
  channels?: CompanyChannelState; company: Company; command: ChannelCommand; content: Content; week: number;
  activeStars: { DMS: number | null; CRM: number | null; ERP: number | null; TMS: number | null }; cashVnd: bigint
  sitesState?: MatchState['channelsState']; seed?: number
}): { channels: CompanyChannelState; entries: LedgerEntry[]; cashDeltaVnd: number } {
  const command = CommandSchema.parse(input.command)
  if (!isChannelCommand(command) || !input.content.channels || !input.channels) throw new Error('Channels are not enabled')
  let channels = CompanyChannelStateSchema.parse(input.channels)
  if (channels.companyId !== input.company.id) throw new Error('Channel state belongs to another company')
  let entries: LedgerEntry[] = []
  switch (command.type) {
    case 'OPEN_RETAIL_SITE': {
      const gate = siteOpeningGate(input.content, input.company, channels, command.siteId, input.week,
        { DMS: input.activeStars.DMS, ERP: input.activeStars.ERP, TMS: input.activeStars.TMS }, input.cashVnd)
      const opened = resolveSiteOpenings({ seed: input.seed ?? 0, week: input.week, rules: input.content.channels.openingRules,
        sites: input.content.channels.retailSites, openRegionIds: input.content.regions.filter(row => row.open).map(row => row.id),
        state: { companies: [...(input.sitesState?.companies ?? []).filter(row => row.companyId !== channels.companyId), channels] },
        companies: [gate], bids: [{ companyId: channels.companyId, siteId: command.siteId, maxWeeklyRentVnd: command.maxWeeklyRentVnd }] })
      if (!opened.signed.length) throw new Error(`Site opening rejected: ${opened.rejected[0]?.reason}`)
      channels = opened.state.companies.find(row => row.companyId === channels.companyId)!
      entries = opened.entries; break
    }
    case 'CLOSE_RETAIL_SITE': {
      const closed = closeSite({ companies: [channels] }, input.company.id, command.siteId, input.week)
      channels = closed.state.companies[0]!; entries = closed.entries; break
    }
    case 'OPEN_ONLINE_CHANNEL': {
      const opened = openOnlineChannel({ channels, channelContent: input.content.channels.onlineChannels,
        kind: command.kind, week: input.week, activeStars: { DMS: input.activeStars.DMS, CRM: input.activeStars.CRM },
        cashVnd: Number(input.cashVnd > 0n ? input.cashVnd : 0n) })
      if (!opened.ok) throw new Error(`Online opening rejected: ${opened.reason}`)
      channels = opened.channels; entries = opened.entries; break
    }
    case 'CLOSE_ONLINE_CHANNEL': channels = closeOnlineChannel(channels, command.kind, input.week); break
    case 'SET_CHANNEL_MIX': {
      if (!input.content.skus.some(sku => sku.id === command.skuId && sku.categoryId === input.company.categoryId)) throw new Error('SKU does not belong to the company sector')
      for (const kind of ['MARKETPLACE', 'D2C'] as const) {
        if (!(kind === 'MARKETPLACE' ? command.marketplaceBps : command.d2cBps)) continue
        const terms = input.content.channels.onlineChannels.find(row => row.kind === kind)!
        if (terms.weeklyFixedVnd === null || Object.values(terms.fulfilment).some(value => value === null)) {
          throw new Error('Online fulfilment content is unresolved')
        }
      }
      const { type: _type, ...mix } = command
      channels = { ...channels, channelMix: [...channels.channelMix.filter(row => row.skuId !== mix.skuId), mix] }; break
    }
    case 'SET_ONLINE_PRICE': {
      if (!input.content.skus.some(sku => sku.id === command.skuId && sku.categoryId === input.company.categoryId)
        || !input.content.channels.onlineSkuEligibility.some(row => row.skuId === command.skuId && row.onlineAllowed)) throw new Error('Online-ineligible SKU')
      if (!channels.onlineChannels.some(row => row.kind === command.kind && row.status !== 'CLOSED')) throw new Error('Online channel is not open')
      const { type: _type, ...price } = command
      channels = { ...channels, onlinePrices: [...channels.onlinePrices.filter(row => row.skuId !== price.skuId || row.kind !== price.kind), price] }; break
    }
  }
  const cashDeltaVnd = entries.flatMap(entry => entry.lines).filter(line => line.account === 'cash').reduce((sum, line) => sum + line.debit - line.credit, 0)
  return { channels: CompanyChannelStateSchema.parse(channels), entries, cashDeltaVnd }
}
const legacyTypes = new Set<string>(CommandSchema.options.slice(0, 9).map(schema => schema.shape.type.value))

/** One lock command; cashVnd is the shared draft counter after reservations, never the company's ledger cash. */
export function applyFinanceCommand(input: {
  state: Pick<MatchState, 'purchaseOrders' | 'payables'>; company: Company; finance?: CompanyFinanceState;
  command: FinanceCommand; content: Content; activeErpStars: 1 | 2 | 3 | null;
  week: number; day: number; id: string; cashVnd: bigint; supplierCostBps?: number; supplierLeadTimeBps?: number; enforceWarehouseCapacity?: boolean
}): { company: Company; finance: CompanyFinanceState; purchaseOrders: PurchaseOrder[]; entries: LedgerEntry[]; reservedPurchaseCashVnd: number } {
  const command = CommandSchema.parse(input.command)
  if (!isFinanceCommand(command)) throw new Error('Expected finance command')
  const company = CompanySchema.parse(input.company)
  const finance = CompanyFinanceStateSchema.parse(input.finance ?? {
    companyId: company.id, creditLimits: null, loans: [], supplierCredits: [],
  })
  if (finance.companyId !== company.id) throw new Error('Finance state belongs to another company')
  const id = IdSchema.parse(input.id)
  const context = { week: RoundSchema.parse(input.week), day: QtySchema.min(1).max(7).parse(input.day), txId: id }
  const today = (input.week - 1) * 7 + input.day
  let nextCompany = company
  let nextFinance = finance
  let purchaseOrders = input.state.purchaseOrders
  let entries: LedgerEntry[] = []
  let reservedPurchaseCashVnd = 0
  if (command.type === 'REPAY_LOAN') {
    const loan = finance.loans.find(row => row.id === command.loanId)
    if (!loan) throw new Error('Unknown or foreign ERP loan')
    const amount = BigInt(command.principalVnd) + BigInt(command.interestVnd)
    if (amount > input.cashVnd) throw new Error('Insufficient reserved cash for ERP repayment')
    const accrued = accrueErpLoanInterest({ ...context, txId: `${id}_interest`, loan, throughDay: today })
    const paid = repayErpLoan({ ...context, company, loan: accrued.loan,
      principalVnd: command.principalVnd, interestVnd: command.interestVnd })
    nextCompany = paid.company
    nextFinance = { ...finance, loans: finance.loans.map(row => row.id === loan.id ? paid.loan : row) }
    entries = [...accrued.entries, ...paid.entries]
  } else {
    if (!input.content.finance) throw new Error('Finance content is not enabled')
    const content = FinanceContentSchema.parse(input.content.finance)
    if (command.type === 'SET_CREDIT_LIMITS') {
      nextFinance = { ...finance, creditLimits: setErpCreditLimits({ activeErpStars: input.activeErpStars,
        limits: { receivableLimitVnd: command.receivableLimitVnd, payableLimitVnd: command.payableLimitVnd } }) }
    } else if (command.type === 'BORROW_LOAN') {
      const offer = content.loanOffers.find(row => row.id === command.offerId)
      if (!offer) throw new Error('Unknown ERP loan offer')
      const borrowed = borrowErpLoan({ ...context, company, activeErpStars: input.activeErpStars, loans: finance.loans,
        maxOutstandingPrincipalVnd: offer.maxPrincipalVnd,
        terms: { id, lenderId: offer.lenderId, principalVnd: command.principalVnd, rateBpsPerPeriod: offer.rateBpsPerPeriod,
          periodDays: offer.periodDays, openedDay: today, dueDay: today + offer.termDays } })
      nextCompany = borrowed.company
      nextFinance = { ...finance, loans: borrowed.loans }
      entries = borrowed.entries
    } else {
      const sku = input.content.skus.find(row => row.id === command.skuId && row.categoryId === company.categoryId)
      if (!sku) throw new Error('SKU does not belong to the company sector')
      const term = content.supplierCreditTerms.find(row => row.supplierId === command.supplierId)
      if (!term || command.paymentTermDays > term.maxPaymentTermDays) throw new Error('Unsupported supplier credit term')
      if (!finance.creditLimits) throw new Error('Set ERP credit limits before purchasing on credit')
      if (purchaseOrders.some(row => row.id === id)) throw new Error('Duplicate ERP purchase order id')
      if (input.enforceWarehouseCapacity && BigInt(command.qty) * BigInt(sku.pack.capacityUnits) > BigInt(company.warehouseCapacityUnits)) {
        throw new Error('ERP purchase exceeds total warehouse capacity')
      }
      const costBps = QtySchema.parse(input.supplierCostBps ?? 10_000)
      const supplier = input.content.suppliers.find(row => row.id === command.supplierId)
      if (!supplier) throw new Error('Unknown ERP supplier')
      const leadTimeBps = QtySchema.parse(input.supplierLeadTimeBps ?? 10_000)
      const suppliers = [{ ...supplier, offers: supplier.offers.map(row => row.skuId !== command.skuId ? row : ({ ...row,
        unitCostVnd: MoneyVndSchema.parse(Number(BigInt(row.unitCostVnd) * BigInt(costBps) / 10_000n)),
        leadTimeDays: leadTimeBps === 10_000 ? row.leadTimeDays : Math.max(1, Number((BigInt(row.leadTimeDays) * BigInt(leadTimeBps) + 9999n) / 10_000n)),
      })) }]
      const pendingCreditVnd = MoneyVndSchema.parse(Number(purchaseOrders.filter(row => row.companyId === company.id && row.payableId === null
        && finance.supplierCredits.some(credit => credit.purchaseOrderId === row.id))
        .reduce((sum, row) => sum + BigInt(row.qty) * BigInt(row.unitCostVnd), 0n)))
      const planned = planErpPurchases({ companyId: company.id, activeErpStars: input.activeErpStars, skuId: command.skuId,
        placedDay: today, suppliers, limits: finance.creditLimits, payables: input.state.payables, pendingCreditVnd,
        allocations: [{ id, supplierId: command.supplierId, qty: command.qty, paymentTermDays: command.paymentTermDays }] })
      reservedPurchaseCashVnd = planned.commitments[0]!.purchaseOrder.etaDay + command.paymentTermDays <= input.week * 7 ? planned.totalCostVnd : 0
      purchaseOrders = [...purchaseOrders, ...planned.commitments.map(row => row.purchaseOrder)]
      nextFinance = { ...finance, supplierCredits: [...finance.supplierCredits, ...planned.supplierCredits] }
    }
  }
  return { company: CompanySchema.parse(nextCompany), finance: CompanyFinanceStateSchema.parse(nextFinance), purchaseOrders, entries, reservedPurchaseCashVnd }
}

// GDD §3.1–3.3
const FREE_FEATURES: readonly string[] = ['dms.basic', 'erp.manual', 'hrms.manual']

// Cash a draft may spend = cash minus what this round already owes: due payables, POs arriving, wages (GDD §2.1, §4.4).
export const availableCash = (state: MatchState, company: Company, finance?: CompanyFinanceState): bigint => {
  const lastDay = state.round * 7
  return [
    ...state.payables.filter(p => p.companyId === company.id && p.dueDay <= lastDay).map(p => BigInt(p.outstandingVnd)),
    ...state.purchaseOrders.filter(p => {
      const term = finance?.companyId === company.id ? finance.supplierCredits.find(row => row.purchaseOrderId === p.id)?.paymentTermDays ?? 0 : 0
      return p.companyId === company.id && p.etaDay + term <= lastDay
    }).map(p => BigInt(p.qty) * BigInt(p.unitCostVnd)),
    ...company.workforce.filter(g => g.effectiveDay <= lastDay).map(g => BigInt(g.headcount) * BigInt(g.weeklyWageVnd)),
  ].reduce((cash, owed) => cash - owed, BigInt(company.cash))
}

// Legacy callers omit config; event-aware callers must supply it to reserve modified PO costs.
export const validateCommands = (state: MatchState, companyId: string, commands: Command[], content: Content, config?: MatchConfig): ReturnType<ValidateCommands> => {
  const accepted: ReturnType<ValidateCommands>['accepted'] = []
  const rejected: ReturnType<ValidateCommands>['rejected'] = []
  const company = state.companies.find(item => item.id === companyId)
  let cash = company ? availableCash(state, company, state.financeState?.companies.find(row => row.companyId === companyId)) : 0n
  const supply = config ? modifiersFor(config, content, eventSchedule(config, content), state.round).supply : undefined
  const workforce = new Map<string, number>()
  for (const group of company?.workforce ?? []) workforce.set(group.role, (workforce.get(group.role) ?? 0) + group.headcount)
  // Tech commands replay in draft order on a copy of the slice, spending the same reserved cash as POs: no double-spend.
  let tech = state.techState?.companies.find(row => row.companyId === companyId)
  // Rerolls draw from the match seed, so tech needs the config (every engine caller passes it).
  const savedChannels = state.channelsState?.companies.find(row => row.companyId === companyId)
  const activeChannels = savedChannels && state.round >= 1 ? activateOnlineChannels(activateSites({ companies: [savedChannels] }, state.round).companies[0]!, state.round) : savedChannels
  const techCtx = state.techState && content.tech && config && company ? {
    seed: config.seed, content: content.tech, durationWeeks: state.techState.durationWeeks,
    business: { company, content, channels: activeChannels },
    research: state.researchState && content.research ? { state: state.researchState, content: content.research } : undefined,
  } : undefined
  const effectiveProducts = tech && techCtx ? techEffects(techCtx, tech).activeProducts : []
  const activeErpStars = effectiveProducts.find(row => row.familyId === 'erp')?.stars ?? null
  const activeDmsStars = effectiveProducts.find(row => row.familyId === 'dms')?.stars ?? null
  let draftCompany = company
  let finance = state.financeState?.companies.find(row => row.companyId === companyId)
  let purchaseOrders = state.purchaseOrders
  let channels = activeChannels
  const activeCrmStars = effectiveProducts.find(row => row.familyId === 'crm')?.stars ?? null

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
          ? tech.products.find(row => row.productId === command.productId)?.arrears.reduce((sum, row) => sum + BigInt(row.outstandingVnd), 0n) ?? 0n : 0n
        const released = cash + reserved
        try {
          const start = MoneyVndSchema.parse(Number(released > 0n ? released : 0n))
          const step = applyTechCommand(techCtx, tech, command, start)
          const delta = step.cashVnd - start
          const nextCompany = CompanySchema.parse({ ...draftCompany!, cash: draftCompany!.cash + delta })
          cash += reserved + BigInt(delta)
          draftCompany = nextCompany
          tech = step.company
        } catch (error) {
          reason = `Lệnh công nghệ bị từ chối: ${error instanceof Error ? error.message : String(error)}`
        }
      }
    } else if (isFinanceCommand(command)) {
      try {
        const modifier = supply?.get(`${company.regionId}:${company.categoryId}`)
        const step = applyFinanceCommand({ state: { purchaseOrders, payables: state.payables }, company: draftCompany!, finance,
          command, content, activeErpStars, week: state.round, day: 1,
          id: `finance_${state.round}_${state.companies.indexOf(company)}_${accepted.length}`, cashVnd: cash,
          supplierCostBps: modifier?.supplierCostBps, supplierLeadTimeBps: modifier?.leadTimeBps,
          enforceWarehouseCapacity: config?.stateRules === 'v2' })
        cash += BigInt(step.company.cash) - BigInt(draftCompany!.cash) - BigInt(step.reservedPurchaseCashVnd)
        draftCompany = step.company
        finance = step.finance
        purchaseOrders = step.purchaseOrders
      } catch (error) {
        reason = `Lệnh tài chính bị từ chối: ${error instanceof Error ? error.message : String(error)}`
      }
    } else if (isChannelCommand(command)) {
      try {
        if (command.type === 'OPEN_RETAIL_SITE' && accepted.some(row => row.command.type === 'OPEN_RETAIL_SITE' && row.command.siteId === command.siteId)) {
          throw new Error('Duplicate site bid at this lock')
        }
        const step = applyChannelCommand({ channels, company: draftCompany!, command, content, week: state.round,
          activeStars: { DMS: activeDmsStars, CRM: activeCrmStars, ERP: activeErpStars,
            TMS: effectiveProducts.find(row => row.familyId === 'tms')?.stars ?? null }, cashVnd: cash,
          sitesState: state.channelsState, seed: config?.seed })
        const nextCompany = CompanySchema.parse({ ...draftCompany!, cash: draftCompany!.cash + step.cashDeltaVnd })
        channels = step.channels; cash += BigInt(step.cashDeltaVnd); draftCompany = nextCompany
      } catch (error) {
        reason = `Lệnh kênh bán bị từ chối: ${error instanceof Error ? error.message : String(error)}`
      }
    } else if (!legacyTypes.has(command.type)) {
      reason = 'Lệnh Beta chưa được tích hợp'
    } else {
      if ('skuId' in command) {
        const sku = content.skus.find(item => item.id === command.skuId)
        if (!sku || sku.categoryId !== company.categoryId) reason = 'SKU không thuộc ngành công ty'
      }
      if (!reason && command.type === 'SET_PRICE') {
        if (activeDmsStars === null) reason = 'Cần DMS 1★ để đặt giá riêng từng SKU'
        else {
          try {
            draftCompany = applyDmsCommands({ company: draftCompany!, content, activeDmsStars, day: (state.round - 1) * 7 + 1,
              dms: { companyId, salesAssignments: [], discounts: [], expansions: [] }, phase: state.phase,
              commands: [command], reservedCashVnd: 0, expansionTerms: [] }).company
          } catch (error) {
            reason = `Lệnh DMS bị từ chối: ${error instanceof Error ? error.message : String(error)}`
          }
        }
      }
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
          const committed = command.role === 'sales' ? channels?.retailSites.filter(row => row.status !== 'CLOSED')
            .reduce((sum, row) => sum + (content.channels?.retailSites.find(site => site.id === row.siteId)?.staffRequired ?? 0), 0) ?? 0 : 0
          if (count < 0 || count > 10_000) reason = 'Số nhân viên không hợp lệ'
          else if (command.type === 'LAYOFF' && count < committed) reason = 'Nhân viên đang được giữ cho cửa hàng'
          else {
            let remaining = command.count
            const nextWorkforce = command.type === 'HIRE' ? [...draftCompany!.workforce, { role: command.role, headcount: command.count,
              weeklyWageVnd: content.roles.find(row => row.role === command.role)!.baseWeeklyWageVnd, effectiveDay: (state.round - 1) * 7 + 8 }]
              : draftCompany!.workforce.map(row => {
                if (row.role !== command.role) return row
                const take = Math.min(remaining, row.headcount); remaining -= take
                return { ...row, headcount: row.headcount - take }
              })
            const active = nextWorkforce.filter(row => row.role === 'sales' && row.effectiveDay <= (state.round - 1) * 7 + 1)
              .reduce((sum, row) => sum + row.headcount, 0)
            if (committed > active) reason = 'Nhân viên đang được giữ cho cửa hàng'
            else { workforce.set(command.role, count); draftCompany = { ...draftCompany!, workforce: nextWorkforce } }
          }
        }
      }
    }
    if (reason) rejected.push({ command, reason })
    else accepted.push({ companyId, command })
  }
  return { accepted, rejected }
}
