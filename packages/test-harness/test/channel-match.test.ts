import { expect, it } from 'vitest'
import { loadContent } from '@tc/content'
import { validateCommands } from '@tc/sim-core'
import { channelPlayer } from '../src/channel-player.ts'
import { checkInvariants } from '../src/invariants.ts'
import { BETA_PRESET, matchConfig, playerCommands, runMatch } from '../src/match.ts'

it('ERROR channel-match seed=1 week=52: Beta channel policy passes every weekly invariant', () => {
  const content = loadContent('an-phu-beta'), seed = 1
  const config = matchConfig(seed, content, BETA_PRESET.model, BETA_PRESET.npc, BETA_PRESET.events,
    BETA_PRESET.capacityRule, BETA_PRESET.priceMath, BETA_PRESET.stateRules, BETA_PRESET.weeks)
  const rejected = new Set<string>()
  const result = runMatch({ seed, content, ...BETA_PRESET, player: { policy: (state, data, previous) => {
    const commands = channelPlayer(state, data, previous)
    for (const row of validateCommands(state, 'player', commands, data, config).rejected) {
      rejected.add(`${row.command.type}: ${row.reason}`)
    }
    return commands
  } } })
  expect(result.reports, 'ERROR channel-history seed=1 week=52').toHaveLength(52)
  expect(result.states.at(-1)!.phase, 'ERROR channel-finished seed=1 week=52').toBe('FINISHED')
  const accepted = result.commands.flat().filter(row => row.companyId === 'player'
    && ['OPEN_RETAIL_SITE', 'OPEN_ONLINE_CHANNEL', 'SET_CHANNEL_MIX'].includes(row.command.type))
  expect(accepted.length, `ERROR channel-accepted seed=1 week=52 rejections=${[...rejected].join('; ') || 'no channel commands attempted'}`).toBeGreaterThan(0)
  expect(checkInvariants(result), 'ERROR channel-invariants seed=1 week=1..52').toEqual([])
  console.log(`channel-match seed=1 weeks=52 accepted=${JSON.stringify([...new Set(accepted.map(row => row.command.type))])} rejections=${JSON.stringify([...rejected])}`)
}, 1_800_000)

it('ERROR channel-legacy seed=1 week=12: M1 keeps the baseline policy and invariant path', () => {
  const result = runMatch({ seed: 1, weeks: 12, content: loadContent('an-phu-m1'), player: { policy: (state, content, previous) => {
    const commands = channelPlayer(state, content, previous)
    expect(commands, `ERROR legacy-policy seed=1 week=${state.round}`).toEqual(playerCommands(state, content, previous))
    return commands
  } } })
  expect(result.states.every(state => state.channelsState === undefined), 'ERROR legacy-state seed=1 week=12').toBe(true)
  expect(checkInvariants(result), 'ERROR legacy-invariants seed=1 week=1..12').toEqual([])
}, 120_000)
