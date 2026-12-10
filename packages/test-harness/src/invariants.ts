import { isDeepStrictEqual } from 'node:util'
import { AccountSchema, isBalanced, type MatchState, type WeeklyReport } from '@tc/contracts'
import { eventSchedule, makeResolveWeek, marketModels } from '@tc/sim-core'
import { pruneOnlineOrdersValidated } from '../../sim-core/src/channels/online.ts'
import { matchConfig, type MatchResult } from './match.ts'

export function checkInvariants(result: MatchResult): string[] {
  const errors: string[] = []
  const fail = (name: string, week: number, detail = '') => errors.push(`ERROR ${name} seed=${result.seed} week=${week}${detail ? ` ${detail}` : ''}`)
  for (const entry of result.ledger) if (!isBalanced(entry)) fail('ledger', entry.week, `tx=${entry.txId} company=${entry.companyId}`)
  const shelfPrices = new Map<string, number>()
  for (const [index, state] of result.states.entries()) {
    if (result.stateRules === 'v2' && index > 0) {
      if ([...state.receivables, ...state.payables].some(row => row.outstandingVnd === 0)) fail('settled-invoices', index)
      if (state.purchaseOrders.some(po => po.etaDay + 7 <= index * 7)) fail('stuck-po', index)
    }
    for (const value of Object.values(state.marketCarry ?? {})) if (!Number.isSafeInteger(value)) fail('market-carry', index)
    for (const channels of state.channelsState?.companies ?? []) for (const order of channels.onlineOrders) {
      if ((order.status === 'IN_TRANSIT' || (order.status === 'REFUSED' && order.returnedDay === null)) && order.transitLots === undefined) {
        fail('transit-stock', index, `company=${channels.companyId} order=${order.id} missing snapshots`)
      }
    }
    for (const lot of state.inventoryLots) if (lot.location.kind === 'SHELF') {
      const price = shelfPrices.get(lot.id)
      if (price !== undefined && lot.shelfPriceVnd !== price) fail('shelf-price', index, `lot=${lot.id}`)
      if (lot.shelfPriceVnd !== undefined) shelfPrices.set(lot.id, lot.shelfPriceVnd)
    }
    for (const company of state.companies) {
      if (!Number.isSafeInteger(company.cash) || company.cash < 0) fail('cash', index, `company=${company.id}`)
    }
    const shares = new Map<string, number>()
    for (const signal of state.publicSignals) {
      if (signal.categoryId === null || signal.regionId === null || signal.marketShareBps === null) continue
      if (!Number.isInteger(signal.marketShareBps) || signal.marketShareBps < 0) fail('market-share', index, `company=${signal.companyId}`)
      // Share is per category × region (GDD §4.2), so the sellers of one category in one region split ≤ 100%.
      const key = `${signal.categoryId}|${signal.regionId}`
      shares.set(key, (shares.get(key) ?? 0) + signal.marketShareBps)
    }
    for (const [key, bps] of shares) if (bps > 10_000) fail('market-share', index, `category|region=${key} bps=${bps}`)
  }
  if (result.states.length !== result.reports.length + 1 || result.commands.length !== result.reports.length || result.stateHashes.length !== result.reports.length) {
    fail('history', 0)
    return errors
  }
  const config = matchConfig(result.seed, result.content, result.model, result.npc, result.events, result.capacityRule, result.priceMath, result.stateRules ?? null, result.weeks)
  if (result.startWeekOfYear !== undefined) config.startWeekOfYear = result.startWeekOfYear
  const schedule = eventSchedule(config, result.content)
  const resolveWeek = makeResolveWeek(result.models ?? marketModels)
  const channelLots = (state: MatchState, companyId: string) => {
    const channels = state.channelsState?.companies.find(row => row.companyId === companyId)
    return [...channels?.ownedShelfLots ?? [], ...channels?.onlineOrders.filter(order =>
      order.status === 'IN_TRANSIT' || (order.status === 'REFUSED' && order.returnedDay === null))
      .flatMap(order => order.transitLots ?? []) ?? []]
  }
  const onHand = (state: MatchState, companyId: string, skuId: string) => [
    ...state.inventoryLots.filter(lot => lot.location.kind === 'WAREHOUSE' ? lot.location.companyId === companyId : lot.supplierCompanyId === companyId),
    ...channelLots(state, companyId),
  ].filter(lot => lot.skuId === skuId)
  for (let index = 0; index < result.reports.length; index++) {
    const week = index + 1, firstDay = index * 7 + 1, lastDay = firstDay + 6
    const start = result.states[index], end = result.states[index + 1]
    for (const company of start.companies) {
      const finalCash = end.companies.find(item => item.id === company.id)!.cash
      if (!Number.isSafeInteger(company.cash) || !Number.isSafeInteger(finalCash)) continue
      let cash = BigInt(company.cash)
      for (const entry of result.ledger.filter(entry => entry.week === week && entry.companyId === company.id && isBalanced(entry))) {
        for (const line of entry.lines.filter(line => line.account === 'cash')) cash += BigInt(line.debit) - BigInt(line.credit)
        if (cash < 0n || cash > BigInt(Number.MAX_SAFE_INTEGER)) fail('cash', week, `company=${company.id} tx=${entry.txId}`)
      }
      if (cash !== BigInt(finalCash)) fail('cash-ledger', week, `company=${company.id}`)
      if (result.stateRules === 'v2') {
        const balances = end.ledgerBalances.find(row => row.companyId === company.id)!.balances
        const openingBalances = start.ledgerBalances.find(row => row.companyId === company.id)!.balances
        const lines = result.ledger.filter(entry => entry.week === week && entry.companyId === company.id && isBalanced(entry)).flatMap(entry => entry.lines)
        for (const account of AccountSchema.options) {
          const expected = lines.filter(line => line.account === account)
            .reduce((sum, line) => sum + BigInt(line.debit) - BigInt(line.credit), BigInt(openingBalances[account] ?? 0))
          if (expected !== BigInt(balances[account] ?? 0)) fail('account-ledger', week, `company=${company.id} account=${account}`)
        }
        if (Object.values(balances).reduce((sum, value) => sum + BigInt(value ?? 0), 0n) !== 0n) fail('ledger-balances', week, `company=${company.id}`)
        if (balances.cash !== finalCash) fail('cash-ledger', week, `company=${company.id} balance`)
        const inventory = [...end.inventoryLots.filter(lot => lot.location.kind === 'WAREHOUSE' && lot.location.companyId === company.id), ...channelLots(end, company.id)]
          .reduce((sum, lot) => sum + BigInt(lot.qty) * BigInt(lot.unitCostVnd) + BigInt(lot.costRemainderVnd), 0n)
        if (inventory !== BigInt(balances.inventory)) fail('inventory-ledger', week, `company=${company.id}`)
        if (end.receivables.filter(row => row.companyId === company.id).reduce((sum, row) => sum + BigInt(row.outstandingVnd), 0n) !== BigInt(balances.receivable)) fail('receivable-ledger', week, `company=${company.id}`)
        if (end.payables.filter(row => row.companyId === company.id).reduce((sum, row) => sum + BigInt(row.outstandingVnd), 0n) !== -BigInt(balances.payable)) fail('payable-ledger', week, `company=${company.id}`)
      }
      const openingChannels = start.channelsState?.companies.find(row => row.companyId === company.id)
      const closingOrderIds = new Set(end.channelsState?.companies.find(row => row.companyId === company.id)?.onlineOrders.map(order => order.id))
      const missingOrders = openingChannels?.onlineOrders.filter(order => !closingOrderIds.has(order.id)) ?? []
      if (openingChannels && missingOrders.length) {
        // The engine prunes at week start only orders final by the end of last week, so a vanished order moved nothing this week.
        const retained = pruneOnlineOrdersValidated({ ...openingChannels, onlineOrders: missingOrders }, result.content.channels?.onlineChannels ?? [], week - 1)
        for (const order of retained.onlineOrders) fail('online-order', week, `company=${company.id} order=${order.id} missing live order`)
      }
      let report: WeeklyReport = result.reports[index]
      if (company.profile !== 'PLAYER') {
        // Reassign only the reporting seat; validated commands and all economics stay unchanged.
        const projected = { ...start, round: week, phase: 'PREPARE' as const, phaseDeadline: week * 30_000,
          companies: start.companies.map(item => ({ ...item, profile: item.id === company.id ? 'PLAYER' as const : item.profile === 'PLAYER' ? company.profile : item.profile })) }
        const resolved = resolveWeek(projected, result.commands[index], config, result.content)
        const restored = { ...resolved.state, companies: resolved.state.companies.map(item => ({ ...item, profile: end.companies.find(original => original.id === item.id)!.profile })) }
        if (!isDeepStrictEqual(restored, end)) fail('reporting-projection', week, `company=${company.id}`)
        report = resolved.report
      }
      for (const news of report.marketNews ?? []) {
        // Only calendar events can leak the future; own sector/risk status items are not in the schedule.
        if (news.kind === 'SEASON' || !schedule.some(event => event.eventId === news.id)) continue
        const visible = schedule.some(event => event.eventId === news.id && news.regionIds.includes(event.regionId)
          && news.categoryIds.every(id => event.categoryIds.includes(id)) && event.startRound <= report.round + 1
          && (news.kind === 'WARNING' ? event.warned && event.startRound === report.round + 1
            : event.phases.some(phase => phase.fromRound <= report.round + 1 && phase.toRound >= report.round)))
        if (!visible) fail('future-event', week, `company=${company.id} event=${news.id}`)
      }
      // shortcut: T352 process loss and theft have no quantity record; bound them from content bases until the report exposes them.
      const bases = result.content.techOperatingBases
      const handledBound = start.inventoryLots.filter(lot => lot.owner.kind === 'COMPANY' && lot.owner.companyId === company.id).reduce((sum, lot) => sum + lot.qty, 0)
        + start.purchaseOrders.filter(po => po.companyId === company.id).reduce((sum, po) => sum + po.qty, 0)
        + result.commands[index].reduce((sum, item) => sum + (item.companyId === company.id && item.command.type === 'PLACE_PO' ? item.command.qty : 0), 0)
      const maxTheft = bases ? Math.floor(handledBound * bases.weeklyWarehouseTheftBps / 10_000) : 0
      for (const sku of result.content.skus) {
        const openingLots = onHand(start, company.id, sku.id)
        const opening = openingLots.reduce((sum, lot) => sum + lot.qty, 0)
        const closing = onHand(end, company.id, sku.id).reduce((sum, lot) => sum + lot.qty, 0)
        const ordered = result.commands[index].reduce((sum, item) => sum + (item.companyId === company.id && item.command.type === 'PLACE_PO' && item.command.skuId === sku.id ? item.command.qty : 0), 0)
        const pending = (state: MatchState) => state.purchaseOrders.filter(po => po.companyId === company.id && po.skuId === sku.id && po.placedDay <= firstDay).reduce((sum, po) => sum + po.qty, 0)
        const received = pending(start) + ordered - pending(end)
        const sold = report.clusterSku.filter(row => row.skuId === sku.id).reduce((sum, row) => sum + row.shelfSold, 0)
        const knownExpired = openingLots.filter(lot => lot.expiryDay < firstDay).reduce((sum, lot) => sum + lot.qty, 0)
        const returns = end.channelsState?.companies.find(row => row.companyId === company.id)?.onlineOrders
          .filter(order => order.status === 'RETURNED' && order.returnedDay !== null && order.returnedDay >= firstDay && order.returnedDay <= lastDay) ?? []
        const returned = returns.flatMap(order => order.lines).filter(line => line.skuId === sku.id).reduce((sum, line) => sum + line.qty, 0)
        // shortcut: midweek expiry is bounded, not observed; upgrade when public quantity movements exist.
        const maxExpired = openingLots.filter(lot => lot.expiryDay < lastDay).reduce((sum, lot) => sum + lot.qty, 0)
          + (firstDay + sku.expiryDays < lastDay ? received : 0)
          + returns.flatMap(order => order.transitLots ?? []).filter(lot => lot.skuId === sku.id && lot.expiryDay < lastDay).reduce((sum, lot) => sum + lot.qty, 0)
        // shortcut: PO removals have no movement record; bound possible v2 cancellations until receipt/cancellation quantities are exposed.
        const maxCancelled = result.stateRules === 'v2' ? start.purchaseOrders.filter(po => po.companyId === company.id && po.skuId === sku.id
          && po.etaDay + 7 <= lastDay && !end.purchaseOrders.some(pending => pending.id === po.id)).reduce((sum, po) => sum + po.qty, 0) : 0
        const loss = opening + received + returned - sold - closing
        const maxProcessLoss = bases ? Math.floor(Math.max(received, 0) * bases.receivingProcessLossBps / 10_000) : 0
        if (received < 0 || loss < knownExpired || loss > maxExpired + maxCancelled + maxProcessLoss + maxTheft) {
          fail('inventory', week, `company=${company.id} sku=${sku.id} start=${opening} received=${received} sold=${sold} onHand=${closing} loss=${loss} expired=[${knownExpired},${maxExpired}]`)
        }
      }
    }
  }
  try {
    const replay = result.rerun()
    for (let index = 0; index < result.reports.length; index++) {
      if (replay.stateHashes[index] !== result.stateHashes[index]
        || !isDeepStrictEqual(replay.states[index + 1], result.states[index + 1])) fail('replay', index + 1)
    }
  } catch (error) {
    fail('replay', 0, error instanceof Error ? error.message : String(error))
  }
  return errors
}
