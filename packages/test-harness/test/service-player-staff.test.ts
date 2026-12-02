import { describe, expect, it } from 'vitest'
import { loadContent } from '@tc/content'
import { createInitialState, setupPicks, startMatch, validateCommands } from '@tc/sim-core'
import { applyHrmsDraft, settleHrmsWeek } from '../../sim-core/src/tech/hrms.ts'
import { experimentContent } from '../src/experiments/beta-common.ts'
import { BETA_PRESET, matchConfig } from '../src/match.ts'
import { servicePlayer } from '../src/service-player.ts'

function fixture(week = 50, delay = 7) {
  const content = experimentContent(loadContent('an-phu-beta'))
  const config = matchConfig(1, content, BETA_PRESET.model, BETA_PRESET.npc, 'off', 'neutral', 'integer', 'v2', 52)
  const initial = createInitialState(config, content, [{ id: 'player', name: 'Player', profile: 'PLAYER' }])
  const state = startMatch(initial, setupPicks(initial, config, content, { regionId: 'industrial', categoryId: 'C01' }), content, 30_000)
  state.round = week
  const player = state.companies[0]
  const hrms = state.hrmsState!.companies[0]
  hrms.advanced = { policies: [], lastSettledWeek: week - 1, churnRemainders: [
    { regionId: 'industrial', role: 'warehouse', remainder: (week - 1) * 200 },
  ] }
  const staffing = content.operations!.hrms!
  staffing.staffingRules.find(row => row.role === 'warehouse')!.hireDelayDays = delay
  const context = () => ({ company: player, state: hrms, regions: content.regions, roles: content.roles,
    operatingRegionIds: ['industrial' as const], activeHrmsStars: null, ...staffing,
    regionLimits: staffing.regionLimits.filter(row => row.regionId === 'industrial') })
  return { content, config, state, player, hrms, staffing, context }
}

describe('T260b servicePlayer staffing', () => {
  it.each([[49, 7, 0], [50, 7, 1], [49, 14, 1]] as const)(
    'ERROR service-churn-lead seed=1 week=%i delay=%i: anticipates visible churn only within the hiring lead', (week, delay, count) => {
      const { state, content, config } = fixture(week, delay)
      const commands = servicePlayer(state, content, undefined, 14)
      expect(commands.filter(command => command.type === 'HIRE')).toEqual(count ? [{ type: 'HIRE', role: 'warehouse', count }] : [])
      expect(validateCommands(state, 'player', commands, content, config).rejected).toEqual([])
    })

  it('ERROR service-churn-activation seed=1 week=50: replacement is pending before churn and active on W51 day one', () => {
    const { state, content, player, hrms, context } = fixture()
    const commands = servicePlayer(state, content, undefined, 14).filter(command => command.type === 'HIRE')
    const hired = applyHrmsDraft({ ...context(), round: 50, phase: 'PREPARE', commands, reservedCashVnd: 0 })
    Object.assign(hrms, hired.state)
    player.cash = hired.cashVnd
    const settled = settleHrmsWeek({ ...context(), week: 50, reservedCashVnd: 0, observations: [] })
    expect(settled.departures).toEqual([{ regionId: 'industrial', role: 'warehouse', count: 1 }])
    expect(settled.state.groups.filter(group => group.role === 'warehouse' && group.effectiveDay <= 351)
      .reduce((sum, group) => sum + group.headcount, 0)).toBe(content.startingWorkforce.warehouse)
    Object.assign(hrms, settled.state)
    player.workforce = hrms.groups.map(({ role, headcount, weeklyWageVnd, effectiveDay }) => ({ role, headcount, weeklyWageVnd, effectiveDay }))
    state.round = 51
    expect(servicePlayer(state, content, undefined, 14).filter(command => command.type === 'HIRE')).toEqual([])
  })

  it('ERROR service-staff-deficit seed=1 week=2: repairs every role, counts pending hires, and ignores rival HRMS', () => {
    const { state, content, config, player, hrms } = fixture(2)
    hrms.groups.forEach(group => { group.headcount-- })
    hrms.groups = hrms.groups.filter(group => group.headcount > 0)
    player.workforce = hrms.groups.map(({ role, headcount, weeklyWageVnd, effectiveDay }) => ({ role, headcount, weeklyWageVnd, effectiveDay }))
    const commands = servicePlayer(state, content, undefined, 14)
    expect(commands.filter(command => command.type === 'HIRE')).toEqual(content.roles.map(row => ({ type: 'HIRE', role: row.role, count: 1 })))
    expect(validateCommands(state, player.id, commands, content, config).rejected).toEqual([])
    hrms.groups.push({ role: 'warehouse', headcount: 1, weeklyWageVnd: 1, effectiveDay: 15, payrollFromDay: 15, regionId: 'industrial' })
    player.workforce = hrms.groups.map(({ role, headcount, weeklyWageVnd, effectiveDay }) => ({ role, headcount, weeklyWageVnd, effectiveDay }))
    state.hrmsState!.companies.push({ companyId: 'rival', groups: [], wagePolicies: [] })
    Object.defineProperty(state.hrmsState!.companies[1], 'groups', { get: () => { throw new Error('ERROR service-rival-hrms seed=1 week=2') } })
    expect(servicePlayer(state, content, undefined, 14).filter(command => command.type === 'HIRE' && command.role === 'warehouse')).toEqual([])
  })

  it('ERROR service-staff-budget seed=1 week=50: reserves hiring fees and two new payrolls before POs, respects region limits', () => {
    const { state, content, config, player, hrms, staffing } = fixture()
    const reserve = 2 * player.workforce.reduce((sum, group) => sum + group.headcount * group.weeklyWageVnd, 0)
    const rule = staffing.staffingRules.find(row => row.role === 'warehouse')!
    const wage = content.roles.find(row => row.role === 'warehouse')!.baseWeeklyWageVnd
    hrms.wagePolicies = [{ regionId: 'industrial', role: 'warehouse', weeklyVnd: wage + 1 }]
    const perHead = rule.hireCostPerHeadVnd + 2 * (wage + 1)
    player.cash = reserve + perHead - 1
    expect(servicePlayer(state, content, undefined, 14).some(command => command.type === 'HIRE')).toBe(false)
    player.cash++
    const commands = servicePlayer(state, content, undefined, 14)
    expect(commands).toEqual([{ type: 'HIRE', role: 'warehouse', count: 1 }])
    expect(validateCommands(state, player.id, commands, content, config).rejected).toEqual([])
    player.cash = 500_000_000
    staffing.regionLimits.find(row => row.regionId === 'industrial' && row.role === 'warehouse')!.maxHeadcount = 2
    expect(servicePlayer(state, content, undefined, 14).some(command => command.type === 'HIRE')).toBe(false)
    expect(servicePlayer(state, content, undefined, 0)).toEqual([])
  })
})
