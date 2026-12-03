import { expect, onTestFailed } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { loadContent } from '@tc/content'
import { MatchConfigSchema, MatchStateSchema } from '@tc/contracts'
import type { MatchState } from '@tc/contracts'
import type { Db } from '../src/db.ts'

const slices = ['techState', 'channelsState', 'riskState', 'sectorState', 'financeState', 'marketMemory', 'researchState', 'dmsState', 'erpState', 'hrmsState'] as const
const sliceJson = (state: MatchState) => slices.map(key => JSON.stringify(state[key]))

function midSeasonState(initial: MatchState): MatchState {
  const companyId = initial.companies[0]!.id
  const content = loadContent('an-phu-beta')
  const skuId = 'C07-01', categoryId = 'C07', cohortId = content.cohorts[0]!.id
  const expansion = content.operations!.dms!.expansionTerms.find(row => row.regionId === 'industrial')!
  const exclusive = content.operations!.dms!.exclusiveTerms.find(row => row.skuId === skuId && row.id === `exclusive_industrial_${skuId}`)!
  const expert = content.operations!.hrms!.advancedContent.expertProfiles.find(row => row.role === 'sales')!
  const training = content.operations!.hrms!.advancedContent.trainingPrograms.find(row => row.role === 'sales')!
  return MatchStateSchema.parse({
    ...initial, round: 26, phase: 'REPORT', phaseDeadline: null, version: 26,
    // HRMS allocations span two regions, so the company must operate both (a residential partner outlet).
    companies: initial.companies.map((company, index) => index ? company : { ...company, partnerOutletIds: [...new Set([...company.partnerOutletIds, 'res_mkt_01', exclusive.outletId])].sort() }),
    techState: { profile: 'BETA', durationWeeks: 52, companies: [{
      companyId, capacityLevel: 2, capacityUpgradeWeek: 5, everOwnedActiveFamilies: ['dms'],
      products: [{ productId: 'misa_dms', familyId: 'dms', vendorId: 'misa', stars: 2,
        purchasePaymentsVnd: [1_000_000, 2_000_000], equipped: true, lastUpkeepWeek: 26,
        suspendedFromWeek: 27, arrears: [{ payableId: 'tech-arrear', week: 26, outstandingVnd: 123_456 }] }],
      shop: { week: 27, rerollsUsed: 0, lockedForWeek: 28, focusProductId: 'misa_dms', focusMisses: 2,
        offers: [
          { offerId: 'saved-offer-1', slot: 1, generatedWeek: 27, refreshIndex: 0,
            status: 'AVAILABLE', productId: 'misa_dms', targetStars: 3, priceVnd: 3_000_000 },
          ...[2, 3, 4, 5].map(slot => ({ offerId: `saved-offer-${slot}`, slot, generatedWeek: 27,
            refreshIndex: 0, status: 'EMPTY', reason: 'NO_ELIGIBLE_PRODUCT' })),
        ] },
    }] },
    channelsState: { companies: [{ companyId,
      retailSites: [{ siteId: 'saved-site', companyId, status: 'CLOSED', signedWeek: 24, activationWeek: 25,
        closedWeek: 26, openingCostVnd: 1_000_000, weeklyRentVnd: 100_000, weeklyFixedCashCostVnd: 150_000 }],
      ownedShelfLots: [{ id: 'saved-shelf-lot', skuId, owner: { kind: 'COMPANY', companyId },
        location: { kind: 'OWNED_SHELF', companyId, siteId: 'saved-site' }, supplierCompanyId: null,
        qty: 7, unitCostVnd: 11_111, costRemainderVnd: 3, receivedDay: 175, expiryDay: 240 }],
      // Closed channel retains its unsettled order without an unresolved marketplace fixed fee.
      onlineChannels: [{ companyId, kind: 'MARKETPLACE', status: 'CLOSED', openedWeek: 24,
        activationWeek: 24, closedWeek: 26 }],
      channelMix: [{ skuId, gtBps: 5000, ownedStoreBps: 2500, marketplaceBps: 2500, d2cBps: 0 }],
      onlinePrices: [{ skuId, kind: 'MARKETPLACE', priceVnd: 20_000 }],
      onlineOrders: [{ id: 'saved-online-order', companyId, kind: 'MARKETPLACE', payment: 'PLATFORM',
        status: 'DELIVERED', cohortId, demandOriginId: 'saved-demand',
        lines: [{ skuId, qty: 2, unitPriceVnd: 20_000 }],
        allocations: [{ lotId: 'saved-dispatched-lot', skuId, qty: 2 }],
        placedDay: 179, dispatchedDay: 180, deliveredDay: 181, refusedDay: null, returnedDay: null,
        grossVnd: 40_000, recognizedRevenueVnd: 40_000,
        fees: { platformVnd: 2000, paymentVnd: 0, packingVnd: 1000, sellerShippingVnd: 3000,
          returnHandlingVnd: 0, marketingVnd: 500 },
        settlement: { dueDay: 188, amountVnd: 38_000, outstandingVnd: 38_000 } }],
    }] },
    riskState: {
      settings: { disruptionEnabled: true, cyberEnabled: true, hazardsEnabled: true, peace: false },
      seasonWindows: content.riskSetup!.seasonWindows, cardResolutions: [],
      hazardSchedule: [{ id: 'saved-flood', hazardId: 'warehouse_flood', startsDay: 181, durationDays: 1,
        scope: { kind: 'WAREHOUSE', companyId, warehouseId: `warehouse_${companyId}`, regionId: 'industrial' } }],
      // Every seat has a risk row, as setup creates; only the player's row carries saved history.
      companies: initial.companies.map(company => company.id !== companyId ? { companyId: company.id, lastCardRound: null, shieldThroughRound: 0,
        lastMajorIncidentRound: null, counterWindow: { resolveRound: 27, equipmentThroughRound: 26, counters: [] }, incidents: [],
        insurance: { enabled: false, coveredRound: null, averageInventoryCostVnd: 0, premiumVnd: 0, claims: [] } } : { companyId, lastCardRound: null, shieldThroughRound: 0, lastMajorIncidentRound: 26,
        counterWindow: { resolveRound: 27, equipmentThroughRound: 26, counters: [] },
        incidents: [{ id: 'saved-flood-incident', source: { kind: 'HAZARD', hazardId: 'warehouse_flood', eventId: 'saved-flood' },
          scope: { kind: 'WAREHOUSE', companyId, warehouseId: `warehouse_${companyId}`, regionId: 'industrial' },
          startedDay: 181, endsDayExclusive: 182, affectedWeeklyVolumePacks: 0, lostVolumePacks: 0,
          lostStockPacks: 1, exposedStockCostVnd: 100_000, lostStockCostVnd: 10_000,
          recoveryFeeVnd: 0, directLossCapVnd: 10_000 }],
        insurance: { enabled: true, coveredRound: 26, averageInventoryCostVnd: 100_000, premiumVnd: 300,
          claims: [{ id: 'saved-claim', eventId: 'saved-flood', peril: 'warehouse_flood', incurredDay: 181,
            dueDay: 195, coveredLostCostVnd: 10_000, payoutVnd: 8000, paidDay: null }] },
      }),
    },
    financeState: { companies: [{ companyId,
      creditLimits: { receivableLimitVnd: 12_345_678, payableLimitVnd: 23_456_789 },
      loans: [{ id: 'saved-loan', companyId, lenderId: 'saved-lender', principalVnd: 10_000_000,
        outstandingPrincipalVnd: 9_000_001, outstandingInterestVnd: 12_345, rateBpsPerPeriod: 123,
        periodDays: 7, openedDay: 168, dueDay: 196, lastAccruedDay: 182, interestRemainder: 69_999 }],
      supplierCredits: [{ purchaseOrderId: 'saved-credit-po', paymentTermDays: 14 }],
    }] },
    dmsState: { companies: [{ companyId,
      salesAssignments: [{ regionId: 'industrial', headcount: 3 }],
      discounts: [{ outletId: exclusive.outletId, skuId, discountBps: 123 }],
      expansions: [{ ...expansion, outletIds: [...expansion.outletIds].sort(), committedDay: 182,
        readyDay: 182 + expansion.leadTimeDays, completedDay: null }],
      regionPrices: [{ regionId: 'industrial', skuId, priceVnd: 21_000 }], targetSegment: 'BALANCED',
      creditPolicies: [{ outletId: exclusive.outletId, creditLimitVnd: 123_456 }],
      campaigns: [{ id: 'saved-campaign', txId: 'saved-campaign-tx', kind: 'MARKETING', regionId: 'industrial',
        skuId, segment: null, costVnd: 12_345, dailyProspects: 5, durationDays: 14, committedDay: 175, endDay: 189 }],
      segmentPrices: [{ regionId: 'industrial', skuId, segment: 'PREMIUM', priceVnd: 22_000 }],
      competitorRules: [{ regionId: 'industrial', skuId, enabled: true, priceBps: 9900,
        minPriceVnd: 15_000, maxPriceVnd: 25_000, rivalCompanyId: initial.companies[1]!.id }],
      autoPrices: [{ regionId: 'industrial', skuId, enabled: true, priceBps: 10_100, minPriceVnd: 15_000, maxPriceVnd: 25_000 }],
      autoExpand: { enabled: true, regionIds: ['industrial'], budgetVnd: 1_000_000 },
      exclusives: [{ ...exclusive, companyId, committedDay: 175, endDay: 175 + exclusive.durationDays }],
    }] },
    erpState: { companies: [{ companyId,
      budget: { companyId, departments: [{ departmentId: 'sales', limitVnd: 1_000_000, reservedVnd: 123_456 }] },
      policies: {
        autoPo: { enabled: true, supplierId: 'saved-supplier', paymentTermDays: 14, minQty: 3, targetQty: 17, maxSpendVnd: 123_456 },
        investmentPlan: { enabled: true, maxSpendVnd: 2_000_000,
          schedule: [{ assetId: 'saved-asset-next', offerId: 'saved-asset-offer', txId: 'saved-asset-tx', day: 189 }] },
        cashFloor: { enabled: true, minimumVnd: 3_000_000 },
        autoBudget: { enabled: true, shares: [{ departmentId: 'sales', shareBps: 10_000 }] },
      },
      assets: [{ id: 'saved-asset', companyId, offerId: 'saved-asset-offer', purchasedDay: 175,
        costVnd: 1_000_000, warehouseCapacityUnits: 1234 }],
    }] },
    hrmsState: { companies: [{ companyId,
      groups: [{ role: 'sales', headcount: 2, weeklyWageVnd: expert.weeklyWageVnd, effectiveDay: 175, regionId: 'industrial',
        payrollFromDay: 168, expertProfileId: expert.id, capacityBonusBps: expert.capacityBonusBps,
        training: { startDay: 180, endDay: 180 + training.durationDays, capacityBonusBps: training.capacityBonusBps } }],
      wagePolicies: [{ regionId: 'industrial', role: 'sales', weeklyVnd: 345_678 }],
      advanced: {
        policies: [{ kind: 'KPI', regionId: 'industrial', role: 'sales', ruleId: 'kpi_sales', effectiveDay: 175 }],
        churnRemainders: [{ regionId: 'industrial', role: 'sales', remainder: 1234 }], lastSettledWeek: 26,
      },
      leadership: {
        budgets: [{ effectiveDay: 175, weeklyVnd: 1_000_000 }],
        autoHire: [{ regionId: 'industrial', role: 'sales', effectiveDay: 175,
          policy: { targetHeadcount: 5, maxHiresPerWeek: 1, executiveTitle: 'CCO' } }],
        allocations: [{ role: 'sales', effectiveDay: 175, policy: { targets: [
          { regionId: 'industrial', targetHeadcount: 3 }, { regionId: 'residential', targetHeadcount: 2 },
        ], maxTransfersPerWeek: 1, executiveTitle: 'CCO' } }],
        delegations: [{ title: 'CCO', effectiveDay: 175, scope: {
          regionIds: ['industrial', 'residential'], roles: ['sales'], actions: ['HIRE', 'TRANSFER_STAFF'], maxWeeklySpendVnd: 1_000_000,
        } }], lastAutomatedWeek: 26,
      },
    }] },
    marketMemory: {
      pantry: [{ id: 'saved-pantry', cohortId, skuId, qty: 3, receivedDay: 180, expiryDay: 240 }],
      futureDemandDebits: [{ cohortId, categoryId, day: 185, units: 2 }],
      deferredNeeds: [{ id: 'saved-need', cohortId, categoryId, comparisonGroupId: 'saved-group',
        units: 1, budgetVnd: 25_000, createdDay: 181, expiryDay: 188 }],
      loyalty: [{ kind: 'OUTLET', cohortId, outletId: exclusive.outletId, affinityBps: 4321 },
        { kind: 'BRAND', cohortId, brandId: 'saved-brand', affinityBps: 1234 }],
    },
    researchState: { matchId: initial.matchId, throughRound: 26, companies: [{ companyId, throughRound: 26,
      history: [{ companyId, round: 26, sectors: [{ categoryId, packsSold: 17, revenueVnd: 340_000,
        contributionVnd: -12_345 }], cashVnd: 123_456_789, inventoryCostVnd: 78_901,
        receivablesVnd: 38_000, payablesVnd: 12_345, wagesVnd: 250_000, profitVnd: -34_567 }],
    }] },
  })
}

export async function expectBetaStateSaveReload(api: FastifyInstance, db: Db,
  reopen: () => Promise<{ api: FastifyInstance; db: Db }>) {
  let seed = 0
  onTestFailed(({ task }) => { console.error(`ERROR ${task.name} seed=${seed} week=27`) })
  const created = await api.inject({ method: 'POST', url: '/api/matches', payload: {
    contentVersion: 'an-phu-beta', weeks: 52,
  } })
  expect(created.statusCode).toBe(200)
  const id = created.json().state.matchId as string
  const cookie = String(created.headers['set-cookie']).split(';')[0]!
  const started = await api.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers: { cookie },
    payload: { regionId: 'industrial', categoryId: 'C07' } })
  expect(started.statusCode).toBe(200)
  const saved = (await db.get<{ config_json: string; state_json: string }>(
    'SELECT config_json,state_json FROM matches WHERE id=?', id))!
  seed = MatchConfigSchema.parse(JSON.parse(saved.config_json)).seed
  // Seed a completed week directly so this regression never runs the market simulation.
  const state = midSeasonState(MatchStateSchema.parse(JSON.parse(saved.state_json)))
  for (const key of slices) expect(state[key]).toBeDefined()
  const expected = sliceJson(state)
  await db.run('UPDATE matches SET state_json=?,version=?,phase=?,round=?,deadline=? WHERE id=?',
    JSON.stringify(state), state.version, state.phase, state.round, state.phaseDeadline, id)
  const next = await api.inject({ method: 'POST', url: `/api/matches/${id}/next`, headers: { cookie } })
  expect(next.statusCode).toBe(200)
  expect(next.json().state).toMatchObject({ round: 27, phase: 'PREPARE' })
  const before = (await db.get<{ state_json: string }>('SELECT state_json FROM matches WHERE id=?', id))!.state_json
  expect(sliceJson(JSON.parse(before))).toEqual(expected)

  const reopened = await reopen()
  api = reopened.api; db = reopened.db
  const loaded = await api.inject({ method: 'GET', url: `/api/matches/${id}/state`, headers: { cookie } })
  expect(loaded.statusCode).toBe(200)
  expect(loaded.json()).toEqual(next.json())
  expect((await db.get<{ state_json: string }>('SELECT state_json FROM matches WHERE id=?', id))!.state_json).toBe(before)
  const draft = await api.inject({ method: 'PUT', url: `/api/matches/${id}/rounds/27/draft`, headers: { cookie },
    payload: { round: 27, expectedVersion: loaded.json().state.version, idempotencyKey: 'beta-reload', commands: [] } })
  expect(draft.statusCode).toBe(200)
  const after: MatchState = JSON.parse((await db.get<{ state_json: string }>(
    'SELECT state_json FROM matches WHERE id=?', id))!.state_json)
  MatchStateSchema.parse(after)
  expect(after.version).toBe(state.version + 2)
  expect(sliceJson(after)).toEqual(expected)
}
