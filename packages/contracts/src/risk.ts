import { z } from 'zod'
import { CompanyIdSchema, IdSchema, RegionIdSchema } from './ids.ts'
import { BpsSchema, MoneyVndSchema, QtySchema, mulDivFloor } from './money.ts'

const Round = z.number().int().min(1).max(52)
const RoundBoundary = z.number().int().min(0).max(56)
// Claims incurred on the last simulation day may settle after the match ends.
const Day = z.number().int().min(0).max(378)
const IncidentDay = Day.max(363)
const DefenseFamily = z.enum(['Anti-DDoS', 'WAF', 'EDR', 'Backup/DR', 'NGFW', 'SOC/SIEM', 'Cloud'])
const Exposure = z.enum(['digital_order_channel', 'd2c_web', 'vendor_app', 'business_endpoints', 'business_network'])
const Band = z.enum(['thin', 'medium', 'thick'])
const RiskLevel = z.enum(['low', 'medium', 'high'])
const Threat = z.enum(['channel_jam', 'web_break', 'malware', 'data_lock', 'network_incident'])
export const RiskCardIdSchema = z.enum(['channel_jam', 'web_break', 'malware', 'data_lock'])
export const RiskHazardIdSchema = z.enum(['storm_flood', 'warehouse_flood', 'power_outage', 'datacenter_outage'])

export const RiskCounterSchema = z.strictObject({
  family: DefenseFamily,
  stage: z.enum(['prevention', 'impact', 'recovery']),
}).refine(counter => ({
  'Anti-DDoS': ['impact'], WAF: ['prevention'], EDR: ['prevention'],
  'Backup/DR': ['impact', 'recovery'], NGFW: ['prevention'],
  'SOC/SIEM': ['recovery'], Cloud: ['impact', 'recovery'],
})[counter.family].includes(counter.stage), { message: 'Counter must use its typed defense stage' })

// D10/B-8 tunes card damage through the recovery fee; stored incidents stay bounded by the engine's direct-loss cap.
const CardFee = z.number().int().min(1_000_000).max(100_000_000)
const CardBase = {
  name: z.string().trim().min(1).max(120),
  counters: z.array(RiskCounterSchema).min(1).max(5),
}
export const RiskCardContentSchema = z.discriminatedUnion('id', [
  z.strictObject({ ...CardBase, id: z.literal('channel_jam'), needs: z.literal('digital_order_channel'), costVnd: z.literal(6_000_000), recoveryFeeVnd: CardFee, days: z.literal(2), throughputCutBps: z.literal(6000) }),
  z.strictObject({ ...CardBase, id: z.literal('web_break'), needs: z.literal('d2c_web'), costVnd: z.literal(6_000_000), recoveryFeeVnd: CardFee, days: z.literal(2), stopsNewOrders: z.literal(true) }),
  z.strictObject({ ...CardBase, id: z.literal('malware'), needs: z.literal('any'), costVnd: z.literal(8_000_000), recoveryFeeVnd: CardFee, days: z.literal(3), capacityCutBps: z.literal(5000) }),
  z.strictObject({ ...CardBase, id: z.literal('data_lock'), needs: z.literal('vendor_app'), costVnd: z.literal(12_000_000), recoveryFeeVnd: CardFee, days: z.literal(3), manualMode: z.literal(true), disablesAutomation: z.literal(true) }),
]).superRefine((card, ctx) => {
  const allowed = {
    channel_jam: ['Anti-DDoS:impact', 'Cloud:impact', 'Cloud:recovery'],
    web_break: ['WAF:prevention', 'SOC/SIEM:recovery'],
    malware: ['EDR:prevention', 'SOC/SIEM:recovery', 'Backup/DR:impact'],
    data_lock: ['EDR:prevention', 'Backup/DR:impact', 'Backup/DR:recovery', 'SOC/SIEM:recovery'],
  }[card.id]
  const keys = card.counters.map(counter => `${counter.family}:${counter.stage}`)
  if (new Set(keys).size !== keys.length || keys.some(key => !allowed.includes(key))) {
    ctx.addIssue({ code: 'custom', message: 'Duplicate or wrong-threat counter', path: ['counters'] })
  }
})

export const RiskHazardContentSchema = z.discriminatedUnion('id', [
  z.strictObject({ id: z.literal('storm_flood'), name: z.string().min(1).max(120), scope: z.enum(['REGION', 'ROUTE']), days: z.tuple([z.literal(2), z.literal(4)]), routeCapacityCutBps: z.literal(5000) }),
  z.strictObject({ id: z.literal('warehouse_flood'), name: z.string().min(1).max(120), scope: z.literal('WAREHOUSE'), inventoryLossCapBps: z.literal(1500) }),
  z.strictObject({ id: z.literal('power_outage'), name: z.string().min(1).max(120), scope: z.literal('REGION'), days: z.tuple([z.literal(1), z.literal(2)]), affectsStorage: z.tuple([z.literal('chilled'), z.literal('frozen')]) }),
  z.strictObject({ id: z.literal('datacenter_outage'), name: z.string().min(1).max(120), scope: z.literal('COMPANY'), days: z.tuple([z.literal(1), z.literal(3)]), needs: z.literal('vendor_app'), orderCapacityCutBps: z.literal(4000), manualMode: z.literal(true), disablesAutomation: z.literal(true), stopsNewD2cOrders: z.literal(true) }),
])

export const RiskContentSchema = z.strictObject({
  cards: z.array(RiskCardContentSchema).length(4),
  disruption: z.strictObject({
    enabledFromRound: z.literal(8), baseSuccessBps: z.literal(7000), attackerCooldownRounds: z.literal(3),
    attackerSpendCapBpsOfOpeningCash: z.literal(1000), targetShieldRounds: z.literal(2),
    maxImpactIncidentsPerTargetPerRound: z.literal(1), impactCapBpsOfAffectedWeeklyVolume: z.literal(2500),
    trace: z.strictObject({ baseBps: z.literal(1000), socBpsByStar: z.tuple([z.literal(3000), z.literal(5000), z.literal(7000)]), fineMultiplier: z.literal(3), trustPenaltyRounds: z.literal(2) }),
  }),
  cyber: z.strictObject({
    totalWeeklyBaseHazardBps: z.literal(15), exposureMultiplierBps: z.tuple([z.literal(5000), z.literal(20000)]),
    earlyProtectionRounds: z.literal(3), majorIncidentCooldownRounds: z.literal(4), weeklyCapacityLossCapBps: z.literal(3000),
    directLossCapBpsOfPositiveEquity: z.literal(500), directLossCapBpsOfOpeningCash: z.literal(3000),
  }),
  hazards: z.strictObject({
    events: z.array(RiskHazardContentSchema).length(4), seasonWindowRounds: z.literal(6), seasonEveryRounds: z.literal(26),
    warningLeadRounds: z.literal(1), warningHitBps: z.literal(7000), earlyProtectionRounds: z.literal(3),
    majorEventCooldownRounds: z.literal(4), directLossCapBpsOfPositiveEquity: z.literal(1000),
  }),
  insurance: z.strictObject({ weeklyPremiumBpsOfAverageInventory: z.literal(30), payoutBpsOfLostCost: z.literal(8000), payoutDelayDays: z.literal(14) }),
}).superRefine((content, ctx) => {
  if (new Set(content.cards.map(card => card.id)).size !== 4) ctx.addIssue({ code: 'custom', message: 'All four distinct cards are required', path: ['cards'] })
  if (new Set(content.hazards.events.map(event => event.id)).size !== 4) ctx.addIssue({ code: 'custom', message: 'All four distinct hazards are required', path: ['hazards', 'events'] })
})

export const RiskSettingsSchema = z.strictObject({
  disruptionEnabled: z.boolean(), cyberEnabled: z.boolean(), hazardsEnabled: z.boolean(), peace: z.boolean(),
})
export const RiskScopeSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('REGION'), regionId: RegionIdSchema }),
  z.strictObject({ kind: z.literal('ROUTE'), regionId: RegionIdSchema, routeId: IdSchema }),
  z.strictObject({ kind: z.literal('WAREHOUSE'), regionId: RegionIdSchema, companyId: CompanyIdSchema, warehouseId: IdSchema }),
  z.strictObject({ kind: z.literal('COMPANY'), companyId: CompanyIdSchema }),
])

export const RiskCounterWindowSchema = z.strictObject({
  resolveRound: Round, equipmentThroughRound: RoundBoundary.max(51),
  counters: z.array(z.strictObject({ family: DefenseFamily, star: z.number().int().min(1).max(3) })).max(7),
}).superRefine((window, ctx) => {
  if (window.equipmentThroughRound !== window.resolveRound - 1) ctx.addIssue({ code: 'custom', message: 'Only equipment effective before the attacked week counters it' })
  if (new Set(window.counters.map(counter => counter.family)).size !== window.counters.length) ctx.addIssue({ code: 'custom', message: 'Only one equipped counter per family' })
})

export const RiskInsuranceClaimSchema = z.strictObject({
  id: IdSchema, eventId: IdSchema, peril: z.enum(['warehouse_flood', 'power_outage']),
  incurredDay: IncidentDay, dueDay: Day, coveredLostCostVnd: MoneyVndSchema.positive(), payoutVnd: MoneyVndSchema,
  paidDay: Day.nullable(),
}).superRefine((claim, ctx) => {
  if (ctx.issues.length) return
  if (claim.dueDay !== claim.incurredDay + 14) ctx.addIssue({ code: 'custom', message: 'Claims settle after exactly 14 game days', path: ['dueDay'] })
  if (claim.payoutVnd !== mulDivFloor(claim.coveredLostCostVnd, 8000, 10000)) ctx.addIssue({ code: 'custom', message: 'Only 80% of capped lost inventory cost is insured', path: ['payoutVnd'] })
  if (claim.paidDay !== null && claim.paidDay < claim.dueDay) ctx.addIssue({ code: 'custom', message: 'Claim cannot be paid early', path: ['paidDay'] })
})
export const RiskInsuranceStateSchema = z.strictObject({
  enabled: z.boolean(), coveredRound: Round.nullable(), averageInventoryCostVnd: MoneyVndSchema,
  premiumVnd: MoneyVndSchema, claims: z.array(RiskInsuranceClaimSchema).max(52),
}).superRefine((insurance, ctx) => {
  if (ctx.issues.length) return
  const premium = insurance.coveredRound === null ? 0 : mulDivFloor(insurance.averageInventoryCostVnd, 30, 10000)
  if (insurance.premiumVnd !== premium) ctx.addIssue({ code: 'custom', message: 'Premium is 0.3% of weekly average inventory cost', path: ['premiumVnd'] })
  if (new Set(insurance.claims.map(claim => claim.id)).size !== insurance.claims.length
    || new Set(insurance.claims.map(claim => claim.eventId)).size !== insurance.claims.length) {
    ctx.addIssue({ code: 'custom', message: 'Only one aggregate claim per company/event', path: ['claims'] })
  }
})

const IncidentSource = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('CYBER'), threat: Threat }),
  z.strictObject({ kind: z.literal('CARD'), cardId: RiskCardIdSchema, playId: IdSchema }),
  z.strictObject({ kind: z.literal('HAZARD'), hazardId: RiskHazardIdSchema, eventId: IdSchema }),
])
export const RiskIncidentSchema = z.strictObject({
  id: IdSchema, source: IncidentSource, scope: RiskScopeSchema,
  startedDay: IncidentDay, endsDayExclusive: Day.max(364),
  affectedWeeklyVolumePacks: QtySchema, lostVolumePacks: QtySchema,
  lostStockPacks: QtySchema, exposedStockCostVnd: MoneyVndSchema, lostStockCostVnd: MoneyVndSchema,
  recoveryFeeVnd: MoneyVndSchema, directLossCapVnd: MoneyVndSchema,
}).superRefine((incident, ctx) => {
  if (ctx.issues.length) return
  if (incident.endsDayExclusive <= incident.startedDay) ctx.addIssue({ code: 'custom', message: 'Incident end must follow its start' })
  const quietDays = incident.source.kind === 'CARD' ? 49 : 21
  if (incident.startedDay < quietDays) ctx.addIssue({ code: 'custom', message: 'Incident starts before its unlock/protection window ends' })
  const capBps = incident.source.kind === 'CARD' ? 2500 : incident.source.kind === 'CYBER' ? 3000 : 10000
  if (BigInt(incident.lostVolumePacks) * 10000n > BigInt(incident.affectedWeeklyVolumePacks) * BigInt(capBps)) {
    ctx.addIssue({ code: 'custom', message: 'Affected-week volume cap exceeded', path: ['lostVolumePacks'] })
  }
  if (incident.lostStockCostVnd > incident.exposedStockCostVnd
    || BigInt(incident.lostStockCostVnd) + BigInt(incident.recoveryFeeVnd) > BigInt(incident.directLossCapVnd)) {
    ctx.addIssue({ code: 'custom', message: 'Direct loss exceeds exposed stock or financial cap' })
  }
  if (incident.source.kind === 'HAZARD') {
    const kind = incident.scope.kind
    const valid = { storm_flood: kind === 'REGION' || kind === 'ROUTE', warehouse_flood: kind === 'WAREHOUSE', power_outage: kind === 'REGION', datacenter_outage: kind === 'COMPANY' }[incident.source.hazardId]
    if (!valid) ctx.addIssue({ code: 'custom', message: 'Hazard scope does not match its peril', path: ['scope'] })
    if (incident.source.hazardId === 'warehouse_flood'
      && BigInt(incident.lostStockCostVnd) * 10000n > BigInt(incident.exposedStockCostVnd) * 1500n) {
      ctx.addIssue({ code: 'custom', message: 'Flooded stock loss exceeds 15%', path: ['lostStockCostVnd'] })
    }
  } else if (incident.scope.kind !== 'COMPANY') ctx.addIssue({ code: 'custom', message: 'Cyber and card incidents are company-scoped', path: ['scope'] })
})

export const RiskCardResolutionSchema = z.strictObject({
  id: IdSchema, round: Round.min(8), attackerCompanyId: CompanyIdSchema, targetCompanyId: CompanyIdSchema,
  cardId: RiskCardIdSchema, outcome: z.enum(['SUCCEEDED', 'FAILED', 'REFUNDED']),
  chargedVnd: MoneyVndSchema, refundedVnd: MoneyVndSchema, traced: z.boolean(),
}).superRefine((play, ctx) => {
  const cost = { channel_jam: 6_000_000, web_break: 6_000_000, malware: 8_000_000, data_lock: 12_000_000 }[play.cardId]
  if (play.attackerCompanyId === play.targetCompanyId) ctx.addIssue({ code: 'custom', message: 'Cannot target self' })
  if (play.chargedVnd !== cost || play.refundedVnd !== (play.outcome === 'REFUNDED' ? cost : 0)
    || (play.outcome === 'REFUNDED' && play.traced)) ctx.addIssue({ code: 'custom', message: 'Invalid charge, refund or trace' })
})

export const RiskCompanyStateSchema = z.strictObject({
  companyId: CompanyIdSchema, lastCardRound: Round.min(8).nullable(), shieldThroughRound: RoundBoundary.max(54),
  lastMajorIncidentRound: Round.min(4).nullable(), counterWindow: RiskCounterWindowSchema,
  incidents: z.array(RiskIncidentSchema).max(52), insurance: RiskInsuranceStateSchema,
}).superRefine((company, ctx) => {
  if (new Set(company.incidents.map(incident => incident.id)).size !== company.incidents.length) ctx.addIssue({ code: 'custom', message: 'Duplicate incident id' })
  const majorRounds: number[] = []
  const activeThrough = new Map<string, number>()
  for (const incident of [...company.incidents].sort((a, b) => a.startedDay - b.startedDay)) {
    if ('companyId' in incident.scope && incident.scope.companyId !== company.companyId) ctx.addIssue({ code: 'custom', message: 'Incident scope must belong to company' })
    const source = incident.source
    const threat = source.kind === 'HAZARD' ? source.hazardId : source.kind === 'CARD' ? source.cardId : source.threat
    if ((activeThrough.get(threat) ?? 0) > incident.startedDay) ctx.addIssue({ code: 'custom', message: 'Only one active incident per company/threat' })
    activeThrough.set(threat, incident.endsDayExclusive)
    if (source.kind !== 'CARD' && (incident.lostVolumePacks > 0 || incident.lostStockCostVnd > 0 || incident.recoveryFeeVnd > 0)) {
      const round = Math.floor(incident.startedDay / 7) + 1
      if (majorRounds.some(previous => round - previous < 4)) ctx.addIssue({ code: 'custom', message: 'Damaging background events share four-round spacing' })
      majorRounds.push(round)
    }
  }
  for (const claim of company.insurance.claims) {
    const incident = company.incidents.find(row => row.source.kind === 'HAZARD' && row.source.eventId === claim.eventId)
    if (!incident || incident.source.kind !== 'HAZARD' || incident.source.hazardId !== claim.peril
      || incident.lostStockCostVnd !== claim.coveredLostCostVnd
      || claim.incurredDay < incident.startedDay || claim.incurredDay >= incident.endsDayExclusive) {
      ctx.addIssue({ code: 'custom', message: 'Claim must match an actual capped inventory loss', path: ['insurance', 'claims'] })
    }
  }
})

export const RiskHazardScheduleSchema = z.strictObject({
  id: IdSchema, hazardId: RiskHazardIdSchema, scope: RiskScopeSchema, startsDay: IncidentDay.min(21), durationDays: z.number().int().min(1).max(4),
}).superRefine((event, ctx) => {
  const kind = event.scope.kind
  const valid = {
    storm_flood: (kind === 'REGION' || kind === 'ROUTE') && event.durationDays >= 2,
    warehouse_flood: kind === 'WAREHOUSE' && event.durationDays === 1,
    power_outage: kind === 'REGION' && event.durationDays <= 2,
    datacenter_outage: kind === 'COMPANY' && event.durationDays <= 3,
  }[event.hazardId]
  if (!valid || event.startsDay + event.durationDays > 364) ctx.addIssue({ code: 'custom', message: 'Invalid hazard scope or duration' })
})
export const RiskSeasonWindowSchema = z.strictObject({ startRound: Round, endRound: Round })
  .refine(window => window.endRound === window.startRound + 5
    && Math.floor((window.startRound - 1) / 26) === Math.floor((window.endRound - 1) / 26), { message: 'Season is six weeks within one 26-week block' })
export const RiskMatchStateSchema = z.strictObject({
  settings: RiskSettingsSchema, companies: z.array(RiskCompanyStateSchema).min(1).max(8),
  seasonWindows: z.array(RiskSeasonWindowSchema).max(2),
  hazardSchedule: z.array(RiskHazardScheduleSchema).max(52),
  cardResolutions: z.array(RiskCardResolutionSchema).max(360),
}).superRefine((state, ctx) => {
  const companies = new Set(state.companies.map(company => company.companyId))
  if (companies.size !== state.companies.length) ctx.addIssue({ code: 'custom', message: 'Duplicate company' })
  for (const key of ['hazardSchedule', 'cardResolutions'] as const) {
    if (new Set(state[key].map(row => row.id)).size !== state[key].length) ctx.addIssue({ code: 'custom', message: 'Duplicate event/play id', path: [key] })
  }
  const blocks = new Set<number>()
  for (const window of state.seasonWindows) {
    const block = Math.floor((window.startRound - 1) / 26)
    if (window.endRound !== window.startRound + 5 || Math.floor((window.endRound - 1) / 26) !== block || blocks.has(block)) ctx.addIssue({ code: 'custom', message: 'One six-week season per 26-week block' })
    blocks.add(block)
  }
  for (const event of state.hazardSchedule) {
    if ('companyId' in event.scope && !companies.has(event.scope.companyId)) ctx.addIssue({ code: 'custom', message: 'Unknown hazard company' })
  }
  const attempted = new Set<string>()
  const resolvedTargets = new Set<string>()
  const attackerRounds = new Map<string, number[]>()
  for (const play of state.cardResolutions) {
    if (!companies.has(play.attackerCompanyId) || !companies.has(play.targetCompanyId)) ctx.addIssue({ code: 'custom', message: 'Unknown card company' })
    const attemptKey = `${play.attackerCompanyId}:${play.round}`
    if (attempted.has(attemptKey)) ctx.addIssue({ code: 'custom', message: 'Only one card submitted per attacker/round' })
    attempted.add(attemptKey)
    if (play.outcome === 'REFUNDED') continue
    const targetKey = `${play.targetCompanyId}:${play.round}`
    if (resolvedTargets.has(targetKey)) ctx.addIssue({ code: 'custom', message: 'Excess targeting must be refunded before rolls' })
    resolvedTargets.add(targetKey)
    const rounds = attackerRounds.get(play.attackerCompanyId) ?? []
    if (rounds.some(round => Math.abs(round - play.round) < 3)) ctx.addIssue({ code: 'custom', message: 'Attacker cooldown is three rounds' })
    rounds.push(play.round)
    attackerRounds.set(play.attackerCompanyId, rounds)
    if (play.outcome === 'SUCCEEDED') {
      if (state.cardResolutions.some(other => other.id !== play.id && other.targetCompanyId === play.targetCompanyId
        && other.outcome !== 'REFUNDED' && other.round > play.round && other.round <= play.round + 2)) ctx.addIssue({ code: 'custom', message: 'Target is shielded for the next two rounds' })
    }
  }
})

export const RiskPublicTargetSchema = z.strictObject({
  companyId: CompanyIdSchema, defenseBand: Band, exposures: z.array(Exposure).max(5), insolvent: z.boolean(), shieldThroughRound: RoundBoundary.max(54),
}).refine(target => new Set(target.exposures).size === target.exposures.length, { message: 'Duplicate public exposure' })
export const RiskWarningSchema = z.strictObject({
  issuedRound: Round.min(3).max(51), forRound: Round.min(4), regionId: RegionIdSchema, band: RiskLevel,
}).refine(warning => warning.forRound === warning.issuedRound + 1, { message: 'Warnings cover only the next round' })
export const RiskEstimateSchema = z.strictObject({
  threat: Threat, exposed: z.boolean(), residualRiskBand: z.enum(['none', 'low', 'medium', 'high']),
  counterFamilies: z.array(DefenseFamily).max(7), lossPreventedVnd: MoneyVndSchema,
}).refine(estimate => new Set(estimate.counterFamilies).size === estimate.counterFamilies.length
  && estimate.exposed === (estimate.residualRiskBand !== 'none'), { message: 'Unique counters and exposure-matched risk band required' })
export const RiskTraceNoticeSchema = z.strictObject({
  round: Round.min(8), attackerCompanyId: CompanyIdSchema, cardId: RiskCardIdSchema,
})

export const RiskOwnerProjectionSchema = RiskCompanyStateSchema.safeExtend({
  matchWeeks: z.union([z.literal(12), z.literal(26), z.literal(52)]),
  asOfRound: RoundBoundary.max(52), asOfDay: Day, settings: RiskSettingsSchema,
  targets: z.array(RiskPublicTargetSchema).max(7), estimates: z.array(RiskEstimateSchema).max(5),
  outgoingCards: z.array(RiskCardResolutionSchema).max(45), warnings: z.array(RiskWarningSchema).max(5),
  seasonWindows: z.array(RiskSeasonWindowSchema).max(2), traceNotices: z.array(RiskTraceNoticeSchema).max(120),
}).superRefine((view, ctx) => {
  if (view.asOfRound > view.matchWeeks || view.counterWindow.resolveRound !== Math.max(1, view.asOfRound)
    || view.asOfDay < Math.max(0, (view.asOfRound - 1) * 7)
    || view.asOfDay > (view.asOfRound === view.matchWeeks ? view.matchWeeks * 7 + 14 : view.asOfRound * 7)) {
    ctx.addIssue({ code: 'custom', message: 'Projection time, duration and counter window disagree' })
  }
  if (view.traceNotices.some(notice => notice.round > view.asOfRound)) ctx.addIssue({ code: 'custom', message: 'Future traces are not visible' })
  if (new Set(view.targets.map(target => target.companyId)).size !== view.targets.length
    || view.targets.some(target => target.companyId === view.companyId)) ctx.addIssue({ code: 'custom', message: 'Targets must be distinct rivals' })
  if (new Set(view.estimates.map(estimate => estimate.threat)).size !== view.estimates.length) ctx.addIssue({ code: 'custom', message: 'Duplicate risk estimate' })
  if ((view.lastCardRound !== null && view.lastCardRound > view.asOfRound)
    || (view.lastMajorIncidentRound !== null && view.lastMajorIncidentRound > view.asOfRound)
    || (view.insurance.coveredRound !== null && view.insurance.coveredRound > view.asOfRound)) ctx.addIssue({ code: 'custom', message: 'Future private state is not visible' })
  if (new Set(view.seasonWindows.map(window => Math.floor((window.startRound - 1) / 26))).size !== view.seasonWindows.length
    || view.seasonWindows.some(window => window.endRound > view.matchWeeks)) ctx.addIssue({ code: 'custom', message: 'Season windows must be distinct and within the match' })
  for (const incident of view.incidents) {
    if (incident.startedDay > view.asOfDay || ('companyId' in incident.scope && incident.scope.companyId !== view.companyId)) ctx.addIssue({ code: 'custom', message: 'Only own observed incidents are visible' })
  }
  for (const claim of view.insurance.claims) {
    if (claim.incurredDay > view.asOfDay || (claim.paidDay !== null && claim.paidDay > view.asOfDay)) ctx.addIssue({ code: 'custom', message: 'Future claim results are not visible' })
  }
  if (view.outgoingCards.some(play => play.attackerCompanyId !== view.companyId || play.round > view.asOfRound)) ctx.addIssue({ code: 'custom', message: 'Only own resolved outgoing cards are visible' })
  if (new Set(view.warnings.map(warning => warning.regionId)).size !== view.warnings.length
    || view.warnings.some(warning => warning.issuedRound !== view.asOfRound || warning.forRound > view.matchWeeks)) ctx.addIssue({ code: 'custom', message: 'Only distinct current next-round warnings within the match are visible' })
})

export const RiskCyberImpactSchema = z.strictObject({
  baseDays: z.number().int().min(1).max(28), affectedWeeklyVolumePacks: QtySchema,
  throughputCutBps: BpsSchema, dataLossVnd: MoneyVndSchema, recoveryFeeVnd: MoneyVndSchema,
})
export const RiskHazardImpactSchema = z.strictObject({
  eventId: IdSchema, companyId: CompanyIdSchema, affectedWeeklyVolumePacks: QtySchema,
  inventoryLossBps: BpsSchema, recoveryFeeVnd: MoneyVndSchema, storeHoursCutBps: BpsSchema,
})
export const RiskCloudCounterEffectSchema = z.strictObject({
  family: z.literal('Cloud'), stage: z.enum(['impact', 'recovery']), reductionBps: BpsSchema,
})
export const RiskHazardCandidateSchema = z.strictObject({ event: RiskHazardScheduleSchema, occurrenceBps: BpsSchema })
export const RiskRoundOperationsSchema = z.strictObject({
  warnings: z.array(RiskWarningSchema).max(260).optional(),
  inventoryAverages: z.array(z.strictObject({ companyId: CompanyIdSchema, round: Round, averageInventoryCostVnd: MoneyVndSchema })).max(416).optional(),
  cyber: z.strictObject({ exposureBps: QtySchema.max(100_000), impacts: z.partialRecord(Threat, RiskCyberImpactSchema) }).optional(),
  hazards: z.partialRecord(RiskHazardIdSchema, RiskHazardImpactSchema.omit({ eventId: true, companyId: true, affectedWeeklyVolumePacks: true })).optional(),
  cloudCounterEffects: z.array(RiskCloudCounterEffectSchema).max(2).optional(),
})
/** Scoped opportunities expand to actual seats/warehouses/routes; no player ids are baked into content. */
export const RiskScheduleRuleSchema = z.strictObject({
  id: IdSchema, hazardId: RiskHazardIdSchema, round: Round.min(4),
  durationDays: z.number().int().min(1).max(4), occurrenceBps: BpsSchema,
  scope: z.enum(['REGION', 'ROUTE', 'WAREHOUSE', 'COMPANY']), regionId: RegionIdSchema.optional(),
}).superRefine((rule, ctx) => {
  const valid = {
    storm_flood: (rule.scope === 'REGION' || rule.scope === 'ROUTE') && rule.durationDays >= 2,
    warehouse_flood: rule.scope === 'WAREHOUSE' && rule.durationDays === 1,
    power_outage: rule.scope === 'REGION' && rule.durationDays <= 2,
    datacenter_outage: rule.scope === 'COMPANY' && rule.durationDays <= 3,
  }[rule.hazardId]
  if (!valid || ((rule.scope === 'REGION' || rule.scope === 'ROUTE' || rule.scope === 'WAREHOUSE') && !rule.regionId)
    || (rule.scope === 'COMPANY' && rule.regionId)) ctx.addIssue({ code: 'custom', message: 'Invalid hazard rule scope or duration' })
})
export const RiskSetupSchema = z.strictObject({
  settings: RiskSettingsSchema,
  scheduleRules: z.array(RiskScheduleRuleSchema).max(52), seasonWindows: z.array(RiskSeasonWindowSchema).max(2),
  operations: RiskRoundOperationsSchema.omit({ inventoryAverages: true }),
  inventoryAverage: z.literal('opening_owned_stock'),
}).superRefine((setup, ctx) => {
  if (new Set(setup.scheduleRules.map(row => row.id)).size !== setup.scheduleRules.length) ctx.addIssue({ code: 'custom', message: 'Duplicate hazard rule' })
  if (new Set(setup.operations.cloudCounterEffects?.map(row => row.stage)).size !== (setup.operations.cloudCounterEffects?.length ?? 0)) {
    ctx.addIssue({ code: 'custom', message: 'Duplicate Cloud stage' })
  }
})

export const RiskCommandSchemas = [
  z.strictObject({ type: z.literal('PLAY_DISRUPTION_CARD'), cardId: RiskCardIdSchema, targetCompanyId: CompanyIdSchema }),
  z.strictObject({ type: z.literal('SET_INVENTORY_INSURANCE'), enabled: z.boolean() }),
] as const
export const RiskCommandSchema = z.discriminatedUnion('type', RiskCommandSchemas)

export type RiskContent = z.infer<typeof RiskContentSchema>
export type RiskSettings = z.infer<typeof RiskSettingsSchema>
export type RiskCompanyState = z.infer<typeof RiskCompanyStateSchema>
export type RiskMatchState = z.infer<typeof RiskMatchStateSchema>
export type RiskOwnerProjection = z.infer<typeof RiskOwnerProjectionSchema>
export type RiskCommand = z.infer<typeof RiskCommandSchema>
