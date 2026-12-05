import { createHash } from 'node:crypto'
import { expect, it } from 'vitest'
import { loadContent } from '@tc/content'
import { seatAvailable, type ValidatedCommand, type WeeklyReport } from '@tc/contracts'
import { createInitialState, startMatch } from '../src/setup.ts'
import { resolveWeek } from '../src/round.ts'
import { decideNpcCommands } from '../src/npc/index.ts'
import { createRng, seedFor } from '../src/rng/index.ts'
import { validateCommands } from '../src/validate.ts'
import { experimentContent } from '../../test-harness/src/experiments/beta-common.ts'
import { matchConfig } from '../../test-harness/src/match.ts'
import { service2Player } from '../../test-harness/src/service2-player.ts'

// Opt in with T343_C15=npc or service2; five disjoint lone seats share one match, never the normal small test run.
it.skipIf(!process.env.T343_C15).each([process.env.T343_C15 === 'service2' ? 'service2' : 'npc'])(
  'ERROR T343 lone C15 %s weekly diagnosis seed=1 week=1..52', mode => {
  const content = experimentContent(loadContent('an-phu-beta'))
  const config = matchConfig(1, content, 'logit-v3', 'utility-v3', 'off', 'neutral', 'integer', 'v2', 52)
  const regions = content.regions.filter(region => region.open && seatAvailable(content, region.id, 'C15'))
  const service = mode === 'service2'
  let state = createInitialState(config, content, regions.map(region => ({ id: region.id, name: region.id, profile: 'PLAYER' })))
  state = startMatch(state, regions.map(region => ({ companyId: region.id, regionId: region.id, categoryId: 'C15' })), content, 30_000)
  let reports: WeeklyReport[] = []
  const totals = regions.map(region => ({ region: region.id, revenue: 0, profit: 0, spoilage: 0, wages: 0, rent: 0,
    ordered: [0, 0, 0], sold: [0, 0, 0], prices: [] as number[], channels: 0, hires: 0 }))
  const weekly: unknown[] = []
  for (let week = 1; week <= 52; week++) {
    state = { ...state, round: week, phase: 'PREPARE', phaseDeadline: week * 30_000 }
    const commands: ValidatedCommand[] = state.companies.flatMap(company => {
      const own = { ...state, companies: state.companies.map(row => ({ ...row, profile: row.id === company.id ? 'PLAYER' as const : 'LEAN_OPERATOR' as const })) }
      const proposed = service ? [{ type: 'SET_PRICE_INDEX' as const, indexBps: 10000 },
        ...service2Player(own, content, reports.find(row => row.companyId === company.id), 14)]
        : decideNpcCommands(state, company.id, content, createRng(seedFor(1, `npc:${company.id}`, week)), 'utility-v3', config, 'LEAN_OPERATOR')
      const checked = validateCommands(state, company.id, proposed, content, config)
      expect(checked.rejected, `ERROR T343 commands seed=1 week=${week}`).toEqual([])
      return checked.accepted
    })
    const result = resolveWeek(state, commands, config, content)
    reports = result.reports ?? [result.report]
    for (const total of totals) {
      const company = result.state.companies.find(row => row.id === total.region)!
      const lines = result.ledger.filter(entry => entry.companyId === company.id).flatMap(entry => entry.lines)
      const net = (account: string) => lines.filter(line => line.account === account).reduce((sum, line) => sum + line.debit - line.credit, 0)
      const profit = -lines.filter(line => ['revenue', 'cogs', 'spoilage', 'wages', 'rent', 'logistics', 'hiring', 'severance', 'interest', 'channel_fees', 'tech_fees', 'insurance'].includes(line.account))
        .reduce((sum, line) => sum + line.debit - line.credit, 0)
      total.revenue -= net('revenue'); total.profit += profit; total.spoilage += net('spoilage')
      total.wages += net('wages'); total.rent += net('rent'); total.prices.push(company.policies.priceIndexBps)
      total.channels += (result.state.channelsState?.companies.find(row => row.companyId === company.id)?.onlineChannels.length ?? 0)
      total.hires += commands.filter(row => row.companyId === company.id && row.command.type === 'HIRE').length
      const ordered = content.skus.filter(sku => sku.categoryId === 'C15').map((sku, index) => {
        const qty = commands.filter(row => row.companyId === company.id && row.command.type === 'PLACE_PO' && row.command.skuId === sku.id)
          .reduce((sum, row) => sum + (row.command.type === 'PLACE_PO' ? row.command.qty : 0), 0)
        total.ordered[index]! += qty
        total.sold[index]! += result.state.recentSales.filter(row => row.supplierCompanyId === company.id && row.skuId === sku.id
          && row.day > (week - 1) * 7 && row.day <= week * 7).reduce((sum, row) => sum + row.qty, 0)
        return qty
      })
      weekly.push({ region: total.region, week, ordered, spoilage: net('spoilage'), profit, price: company.policies.priceIndexBps,
        staff: company.workforce.map(row => `${row.role}:${row.headcount}`).join(',') })
    }
    state = result.state
  }
  // Passing-test console buffers may be omitted by the reporter; diagnostics must survive successful assertions.
  process.stdout.write(`T343 C15 ${service ? 'service2' : 'utility-v3 LEAN_OPERATOR'} contentSha256 ${createHash('sha256').update(JSON.stringify(content)).digest('hex')}\nANNUAL ${JSON.stringify(totals)}\nWEEKLY ${JSON.stringify(weekly)}\n`)
  expect(state.round, 'ERROR T343 duration seed=1 week=52').toBe(52)
  for (const total of totals) expect(total.profit, `ERROR T343 C15 profit ${total.region} seed=1 week=52`).toBeGreaterThanOrEqual(0)
}, 1_200_000)
