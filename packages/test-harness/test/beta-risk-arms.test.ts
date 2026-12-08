import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { appendFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { loadContent } from '@tc/content'
import * as core from '@tc/sim-core'
import { applyRiskArm, createExperiment, createRiskJournal, mergeRiskShards, riskArmNames, riskArmPolicy, riskContent,
  runRiskExperiment, summarizeRisk, type RiskJournalSpec, type RiskRow } from '../src/experiments/beta-risk.ts'
import { BETA_PRESET, matchConfig } from '../src/match.ts'

const base = riskContent(loadContent('an-phu-beta'))
const directories: string[] = []
afterEach(async () => {
  vi.restoreAllMocks()
  await Promise.all(directories.splice(0).map(directory => rm(directory, { recursive: true, force: true })))
})
const row = (overrides: Partial<RiskRow> = {}): RiskRow => ({ arm: 'base', seed: 1, week: 1, companyId: 'player', profile: 'PLAYER', regionId: 'industrial', categoryId: 'C07',
  publicRank: 1, overlappingNpcs: 3, npcAttackWeeks: 0, targets: 0, succeeded: 0, failed: 0, refunded: 0,
  expectedTargets: 0, npcCardsSubmitted: 0, informativeTrials: 0, informativeHumanNpcTrials: 0, finalRank: '',
  hazardOpportunities: 0, declaredHazards: 0, scheduledHazards: 0, hazards: 0, earlyProtectedExpected: 0,
  earlyProtectionSkips: 0, alreadyResolvedSkips: 0, cooldownSkips: 0, activeIncidentSkips: 0, noVendorAppSkips: 0,
  hazardDiagnosticErrors: 0, cooldownViolations: 0, unrealizedHazards: 0, earlyViolations: 0, majorEvents: 0,
  majorGaps: '', spacingViolations: 0, stateHash: 'fixture', finalScoreBps: '', purchaseStatus: 'NOT_REQUESTED', requestedStars: 0, achievedStars: 0,
  defensePurchaseVnd: 0, techFeesVnd: 0, operatingProfitVnd: 0, directRiskLossVnd: 0, lostVolumePacks: 0, openingCashVnd: 0,
  maxHazardLossPct: '', hazardCashDenominatorMissing: 0, hazardInsolvencyTransitions: 0, insolvent: 0,
  insurancePremiumVnd: 0, insurancePayoutVnd: 0, insuranceClaimsVnd: 0, insuranceEnabled: 0, insuranceCovered: 0, ...overrides })
const spec: RiskJournalSpec = { version: 1, weeks: 26, weeksExecuted: 1, seats: 4, arms: ['base', 'cards-off'],
  contentSha256: createHash('sha256').update(JSON.stringify(base)).digest('hex'), gitCommit: 'test', contractsVersion: 'test' }
const matchRows = (arm: RiskRow['arm'], seed: number) => ['player', 'cost_leader', 'coverage_builder', 'digital_optimizer'].map((companyId, index) =>
  row({ arm, seed, companyId, profile: ['PLAYER', 'COST_LEADER', 'COVERAGE_BUILDER', 'DIGITAL_OPTIMIZER'][index] }))
async function directory() {
  const path = await mkdtemp(join(tmpdir(), 'tc-beta-risk-'))
  directories.push(path)
  return path
}

it('ERROR beta-risk-arms-content seed=1 week=0: each content treatment changes only its declared fields', () => {
  const saved = structuredClone(base)
  for (const name of riskArmNames) {
    const actual = applyRiskArm(base, name), expected = structuredClone(base)
    if (name === 'cards-off') expected.riskSetup!.settings.disruptionEnabled = false
    if (name === 'hazards-off') expected.riskSetup!.settings.hazardsEnabled = false
    if (name === 'defense-hidden') expected.npcCardTuning!.defenseBandThresholds = { mediumMinScore: 1000, thickMinScore: 1001 }
    if (name === 'security-price-half' || name === 'security-price-one-half') {
      for (const family of expected.tech!.families.filter(row => ['anti_ddos', 'waf', 'edr', 'backup_dr', 'ngfw', 'soc_siem'].includes(row.id))) {
        family.basePriceVnd *= name === 'security-price-half' ? 0.5 : 1.5
      }
    }
    if (name === 'aggression-low' || name === 'aggression-high') {
      for (const profile of Object.keys(expected.npcCardTuning!.costThresholdBps) as (keyof NonNullable<typeof expected.npcCardTuning>['costThresholdBps'])[]) {
        const threshold = expected.npcCardTuning!.costThresholdBps[profile]
        if (threshold !== null) expected.npcCardTuning!.costThresholdBps[profile] = name === 'aggression-low' ? Math.max(threshold, 80_000) : Math.min(threshold, 5_000)
      }
    }
    expect(actual, name).toEqual(expected)
    expect(actual.risk, name).toEqual(base.risk)
  }
  expect(base).toEqual(saved)
  expect(createExperiment().arms).toBeUndefined()
  expect(createExperiment({ arms: ['defense-1'] }).arms).toEqual(['defense-1'])
  expect(() => createExperiment({ arms: [] })).toThrow()
  expect(() => createExperiment({ arms: ['base', 'base'] })).toThrow()
  expect(() => createExperiment({ arms: ['invented'] as never })).toThrow()
  expect(() => createExperiment({ arms: ['base'], cards: 'off' })).toThrow()
  const disabled = structuredClone(base)
  disabled.npcCardTuning!.costThresholdBps.BALANCED = null
  expect(applyRiskArm(disabled, 'aggression-high').npcCardTuning!.costThresholdBps.BALANCED).toBeNull()
  expect(() => applyRiskArm({ ...base, npcCardTuning: undefined }, 'base')).toThrow('require')
})

function policyFixture() {
  const config = matchConfig(17, base, BETA_PRESET.model, 'utility-v3', 'off', BETA_PRESET.capacityRule, BETA_PRESET.priceMath, BETA_PRESET.stateRules, 26)
  const players = [{ id: 'player', name: 'Player', profile: 'PLAYER' as const }, { id: 'npc', name: 'NPC', profile: 'COST_LEADER' as const }]
  const state = core.startMatch(core.createInitialState(config, base, players), players.map(player => ({ companyId: player.id, regionId: 'industrial', categoryId: 'C07' })), base, 30_000)
  state.round = 1; state.phase = 'PREPARE'
  return { config, state }
}

it('ERROR beta-risk-arms-purchase seed=17 week=1: exact legal offer purchases reserve cash and forbidden/unavailable/unaffordable builds stay explicit', () => {
  const { config, state } = policyFixture(), saved = structuredClone(state)
  const tech = state.techState!.companies.find(row => row.companyId === 'player')!
  const product = base.tech!.products.find(row => row.enabled && row.familyId === 'edr')!
  const price = base.tech!.families.find(row => row.id === 'edr')!.basePriceVnd
  tech.shop.offers[1] = { ...tech.shop.offers[1], status: 'AVAILABLE', productId: product.id, priceVnd: price, targetStars: 1 }
  const result = riskArmPolicy('defense-1', state, base, config)
  expect(result).toMatchObject({ requestedStars: 1, purchaseStatus: 'BOUGHT' })
  expect(result.commands.filter(row => row.type === 'BUY_OFFER')).toHaveLength(1)
  expect(core.validateCommands(state, 'player', result.commands, base, config).rejected).toEqual([])
  expect(tech.products).toEqual(saved.techState!.companies.find(row => row.companyId === 'player')!.products)
  state.companies.find(row => row.id === 'player')!.cash = price - 1
  expect(riskArmPolicy('defense-1', state, base, config).purchaseStatus).toBe('UNAFFORDABLE')
  const forbidden = riskArmPolicy('dr-3', saved, base, config)
  expect(forbidden).toMatchObject({ requestedStars: 3, purchaseStatus: 'WEEK_GATE' })
  expect(forbidden.commands.some(row => row.type === 'BUY_OFFER')).toBe(false)
  for (const name of ['base', 'dr-0', 'insurance-off', 'insurance-on'] as const) {
    const policy = riskArmPolicy(name, saved, base, config)
    expect(policy.commands.some(row => row.type === 'BUY_OFFER' || row.type === 'BUY_DIRECT_ACTIVE')).toBe(false)
    expect(policy.commands.filter(row => row.type === 'SET_INVENTORY_INSURANCE')).toEqual(name.startsWith('insurance-')
      ? [{ type: 'SET_INVENTORY_INSURANCE', enabled: name === 'insurance-on' }] : [])
  }
  tech.shop.offers = tech.shop.offers.map(offer => ({ offerId: offer.offerId, slot: offer.slot, generatedWeek: offer.generatedWeek,
    refreshIndex: offer.refreshIndex, status: 'EMPTY', reason: 'NO_ELIGIBLE_PRODUCT' }))
  expect(riskArmPolicy('defense-1', state, base, config).purchaseStatus).toBe('UNAVAILABLE')
})

it('ERROR beta-risk-arms-dr2 seed=17 week=1: sequential duplicate offers buy exactly two stars, never a partial build', () => {
  const { config, state } = policyFixture(), tech = state.techState!.companies.find(row => row.companyId === 'player')!
  const product = base.tech!.products.find(row => row.enabled && row.familyId === 'backup_dr')!
  const price = base.tech!.families.find(row => row.id === 'backup_dr')!.basePriceVnd
  for (const index of [1, 2]) tech.shop.offers[index] = { ...tech.shop.offers[index], status: 'AVAILABLE', productId: product.id, priceVnd: price, targetStars: 1 }
  const policy = riskArmPolicy('dr-2', state, base, config)
  expect(policy.purchaseStatus).toBe('BOUGHT')
  expect(policy.commands.filter(row => row.type === 'BUY_OFFER')).toHaveLength(2)
  expect(core.validateCommands(state, 'player', policy.commands, base, config).rejected).toEqual([])
  const removed = tech.shop.offers[2]
  tech.shop.offers[2] = { offerId: removed.offerId, slot: removed.slot, generatedWeek: removed.generatedWeek,
    refreshIndex: removed.refreshIndex, status: 'EMPTY', reason: 'NO_ELIGIBLE_PRODUCT' }
  const partial = riskArmPolicy('dr-2', state, base, config)
  expect(partial.purchaseStatus).toBe('UNAVAILABLE')
  expect(partial.commands.some(row => row.type === 'BUY_OFFER')).toBe(false)
})

it('ERROR beta-risk-arms-real seed=17 week=1: selected arms execute real player commands and export recoverable economics', async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(core, 'roundCommands').mockImplementation((state, config, content, commands) =>
    core.validateCommands(state, 'player', commands as Parameters<typeof core.validateCommands>[2], content, config).accepted)
  const selected = ['base', 'insurance-on', 'defense-visible', 'dr-3'] as const
  const path = await directory(), journal = await createRiskJournal(path, { ...spec, arms: [...selected] })
  const result = runRiskExperiment({ seedFrom: 17, arms: [...selected] }, loadContent('an-phu-beta'),
    { gitCommit: 'test', contractsVersion: 'test', startedAt: 'test' }, { testWeeks: 1, onMatch: rows => journal.append(rows) })
  journal.close()
  expect(result.manifest.arms).toEqual([...selected])
  expect(result.rows).toHaveLength(selected.length * 4)
  expect(result.rows.every(row => typeof row.operatingProfitVnd === 'number')).toBe(true)
  expect(result.rows.find(row => row.arm === 'dr-3' && row.profile === 'PLAYER')!.purchaseStatus).toBe('WEEK_GATE')
  expect((await mergeRiskShards([path])).rows).toEqual(result.rows)
}, 30_000)

it('ERROR beta-risk-partial-merge seed=1 week=1: flushed match records survive truncation and merge disjoint shards without averaging summaries', async () => {
  const first = await directory(), second = await directory()
  const a = await createRiskJournal(first, spec), b = await createRiskJournal(second, spec)
  a.append(matchRows('base', 1)); a.append(matchRows('cards-off', 1))
  expect((await readFile(join(first, 'rows.partial.jsonl'), 'utf8')).split('\n')).toHaveLength(3)
  a.close()
  b.append(matchRows('base', 2)); b.append(matchRows('cards-off', 2)); b.close()
  const rows = [1, 2].flatMap(seed => [matchRows('base', seed), matchRows('cards-off', seed)]).flat()
  const merged = await mergeRiskShards([first, second])
  expect(merged.rows).toEqual(rows)
  expect(merged.summary).toEqual(summarizeRisk(rows, 26, 1))
  expect(merged.ignoredTails).toEqual([])
  const unmatched = summarizeRisk([...matchRows('base', 1), ...matchRows('cards-off', 1), ...matchRows('base', 2)], 26, 1)
  expect(unmatched.cards.profileShift.pairedSeeds).toBe(1)
  expect(unmatched.b8!.profileWins.find(row => row.arm === 'cards-off')!.pairedSeeds).toBe(1)
  await appendFile(join(second, 'rows.partial.jsonl'), '[{"arm":"base"')
  expect(await mergeRiskShards([first, second])).toMatchObject({ rows, ignoredTails: [second] })
  expect((await mergeRiskShards([first, first])).rows).toHaveLength(8)
  await expect(createRiskJournal(first, spec)).rejects.toThrow()
  await writeFile(join(second, 'recovery.json'), JSON.stringify({ ...spec, weeks: 52 }))
  await expect(mergeRiskShards([first, second])).rejects.toThrow('Incompatible')
})

it('ERROR beta-risk-summarize-cli seed=1 week=1: directory positionals merge without running a simulation', async () => {
  const path = await directory(), journal = await createRiskJournal(path, { ...spec, arms: ['off'] })
  journal.append(matchRows('off', 1)); journal.close()
  const result = spawnSync(process.execPath, [fileURLToPath(new URL('../src/experiment-cli.ts', import.meta.url)), 'beta-risk', '--summarize', path, path],
    { encoding: 'utf8', timeout: 30_000 })
  expect(result.status, result.stderr).toBe(0)
  expect(JSON.parse(result.stdout)).toMatchObject({ recoveredMatches: 1, seeds: 1, arms: ['off'], ignoredTruncatedTails: [] })
  expect(result.stdout).not.toContain('completed')
  expect(() => summarizeRisk(matchRows('off', 1), 26, 1)).not.toThrow()
  expect(summarizeRisk(matchRows('off', 1), 26, 1)).not.toHaveProperty('b8')
})

it('ERROR beta-risk-partial-invalid seed=1 week=1: rejects malformed complete records, conflicting duplicates and invalid match shapes', async () => {
  const path = await directory(), journal = await createRiskJournal(path, spec)
  expect(() => journal.append(matchRows('base', 1).slice(1))).toThrow('Invalid completed match')
  expect(() => journal.append(matchRows('base', 1).map(row => ({ ...row, targets: -1 })))).toThrow()
  journal.append(matchRows('base', 1))
  journal.close()
  await appendFile(join(path, 'rows.partial.jsonl'), JSON.stringify(matchRows('base', 1).map(row => ({ ...row, stateHash: 'different' }))) + '\n')
  await expect(mergeRiskShards([path])).rejects.toThrow('Conflicting duplicate')
  await writeFile(join(path, 'rows.partial.jsonl'), '{bad json}\n')
  await expect(mergeRiskShards([path])).rejects.toThrow()
})

it('ERROR beta-risk-onmatch seed=17 week=1: persists completed matches before attempting the next match', async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(core, 'roundCommands').mockReturnValue([])
  const path = await directory(), journal = await createRiskJournal(path, { ...spec, arms: ['off'] })
  const resolve = core.resolveWeek
  let calls = 0
  vi.spyOn(core, 'resolveWeek').mockImplementation((...args) => {
    if (++calls === 2) throw new Error('killed second match')
    return resolve(...args)
  })
  expect(() => runRiskExperiment({ seedFrom: 17, seeds: 2, cards: 'off' }, loadContent('an-phu-beta'),
    { gitCommit: 'test', contractsVersion: 'test', startedAt: 'test' }, { testWeeks: 1, onMatch: rows => journal.append(rows) })).toThrow('killed second match')
  journal.close()
  const recovered = await mergeRiskShards([path])
  expect(recovered.rows).toHaveLength(4)
  expect(recovered.rows.every(row => row.seed === 17 && row.arm === 'off')).toBe(true)
})

const summaryRows = (seed: number, arm: RiskRow['arm'], score = 1000, purchased = true) => Array.from({ length: 26 }, (_, index) => row({ seed, arm, week: index + 1,
  insuranceEnabled: Number(arm === 'insurance-on'), insuranceCovered: Number(arm === 'insurance-on' && index > 0),
  finalRank: index === 25 ? 1 : '', finalScoreBps: index === 25 ? score : '', requestedStars: arm === 'defense-1' ? 1 : arm.startsWith('dr-') ? Number(arm.slice(-1)) : 0,
  achievedStars: arm === 'defense-1' ? 1 : arm === 'dr-1' ? 1 : 0,
  purchaseStatus: ['defense-1', 'dr-1'].includes(arm) ? purchased ? 'BOUGHT' : 'UNAFFORDABLE' : 'NOT_REQUESTED',
  defensePurchaseVnd: index === 0 && ['defense-1', 'dr-1'].includes(arm) ? 20 : 0,
  techFeesVnd: arm === 'defense-1' ? 1 : 0, operatingProfitVnd: arm === 'defense-1' ? 3 : 0, directRiskLossVnd: arm === 'base' ? 5 : 0,
  ...(index === 4 ? { hazards: 1, scheduledHazards: 1, maxHazardLossPct: 12, hazardCashDenominatorMissing: 0, hazardInsolvencyTransitions: 1 } : {}),
}))

it('ERROR beta-risk-arms-summary seed=1 week=26: paired costs, Wilson profile shifts, score denominator and causal unknowns are explicit', () => {
  const rows = [1, 2].flatMap(seed => [...summaryRows(seed, 'base'), ...summaryRows(seed, 'cards-off'), ...summaryRows(seed, 'defense-1'),
    ...summaryRows(seed, 'insurance-on', 960), ...summaryRows(seed, 'dr-1')])
  const summary = summarizeRisk(rows, 26)
  expect(summary.b8?.defense[0]).toMatchObject({ pairedSeeds: 2, topTwoSeeds: 2, purchasedSeeds: 2, meanCostVnd: 46, meanAvoidedLossVnd: 78, netCI95: [32, 32], status: 'UNMEASURED' })
  const shift = summary.b8?.profileWins.find(row => row.arm === 'cards-off')!.perProfile[0]
  expect(shift).toMatchObject({ profile: 'PLAYER', shiftPp: 0, status: 'UNMEASURED', base: { appearances: 2, wins: 2 } })
  expect(shift!.base.ci95![0]).toBeLessThan(1)
  expect(shift!.shiftCI95Pp![0]).toBeLessThan(0)
  expect(summary.b9).toMatchObject({ status: 'UNMEASURED', maxSingleHazardLossPctOfWeekOpeningCash: 12, bankruptciesCausedByOneHazard: null })
  expect(summary.b9?.scoreComparisons[0]).toMatchObject({ pairedSeeds: 2, compliantSeeds: 2, gapPct: 4, ci95: [4, 4], status: 'UNMEASURED' })
  const missing = summarizeRisk(rows.filter(row => row.arm !== 'insurance-on'), 26)
  expect(missing.b9?.scoreComparisons[0]).toMatchObject({ pairedSeeds: 0, gapPct: null, status: 'UNMEASURED' })
  expect(summarizeRisk(rows.map(row => row.arm === 'dr-1' ? { ...row, finalScoreBps: 0 } : row), 26).b9?.scoreComparisons[0])
    .toMatchObject({ compliantSeeds: 0, gapPct: null, status: 'UNMEASURED' })
  expect(summarizeRisk(rows.map(row => row.arm === 'defense-1' ? { ...row, purchaseStatus: 'UNAFFORDABLE' } : row), 26).b8?.defense[0])
    .toMatchObject({ purchasedSeeds: 0, status: 'UNMEASURED' })
})

it('ERROR beta-risk-arms-gates seed=1 week=26: gate-sized fixtures exercise break-even and 5 percent PASS/FAIL without asserting causal safety', () => {
  const rows = Array.from({ length: 2000 }, (_, index) => ['base', 'defense-1', 'insurance-on', 'dr-1'].flatMap(arm => summaryRows(index + 1, arm as RiskRow['arm'], arm === 'insurance-on' ? 960 : 1000))).flat()
  const pass = summarizeRisk(rows, 26)
  expect(pass.b8?.defense[0].status).toBe('PASS')
  expect(pass.b9?.scoreComparisons[0].status).toBe('PASS')
  expect(pass.b9?.status).toBe('UNMEASURED')
  for (const row of rows) {
    if (row.arm === 'defense-1') row.operatingProfitVnd = 0
    if (row.arm === 'insurance-on' && row.week === 26) row.finalScoreBps = 900
  }
  const fail = summarizeRisk(rows, 26)
  expect(fail.b8?.defense[0].status).toBe('FAIL')
  expect(fail.b9?.scoreComparisons[0].status).toBe('FAIL')
}, 30_000)
