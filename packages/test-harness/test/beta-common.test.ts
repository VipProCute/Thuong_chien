import { describe, expect, it } from 'vitest'
import { loadContent } from '@tc/content'
import { ContentSchema } from '@tc/contracts'
import { betaContent, matchConfig } from '../src/match.ts'
import { experimentContent } from '../src/experiments/beta-common.ts'

const base = loadContent('an-phu-beta')

describe('T396 Beta event content', () => {
  it('ERROR beta-events-default seed=1 week=0: preserves the legacy off content byte for byte', () => {
    const { risk: _risk, riskSetup: _riskSetup, ...baseline } = base
    const legacy = ContentSchema.parse(betaContent({ ...baseline, seasons: [], events: [], scenarioStarts: [] }))
    expect(JSON.stringify(experimentContent(base))).toBe(JSON.stringify(legacy))
    expect(JSON.stringify(experimentContent(base, 'off'))).toBe(JSON.stringify(legacy))
    expect(matchConfig(1, experimentContent(base), undefined, undefined, 'off')).not.toHaveProperty('startWeekOfYear')
  })

  it('ERROR beta-risks-content seed=1 week=0: retains risk terms and enables default settings without scaling prices or fees', () => {
    const saved = structuredClone(base), content = experimentContent(base, 'on', 'on')
    expect(content.risk).toEqual(base.risk)
    expect(content.riskSetup).toEqual({ ...base.riskSetup,
      settings: { disruptionEnabled: true, cyberEnabled: true, hazardsEnabled: true, peace: false } })
    expect(content.tech).toEqual(base.tech)
    expect(content.npcCardTuning).toEqual(base.npcCardTuning)
    expect(content.seasons).toEqual(base.seasons)
    expect(content.events).toEqual(base.events)
    expect(content.scenarioStarts).toEqual(base.scenarioStarts)
    expect(base).toEqual(saved)
    expect(() => experimentContent(base, 'off', 'on')).toThrow('Risks on requires events on')
    expect(() => experimentContent({ ...base, risk: undefined, riskSetup: undefined }, 'on', 'on')).toThrow('Beta risk content/setup required')
    expect(() => experimentContent(base, 'on', 'invalid' as never)).toThrow()
  })

  it('ERROR beta-events-content seed=1 week=0: keeps seasons, events and starts without re-enabling risk or mutating content', () => {
    const saved = structuredClone(base), content = experimentContent(base, 'on')
    expect(base.seasons!.length).toBeGreaterThan(0)
    expect(base.events!.length).toBeGreaterThan(0)
    expect(base.scenarioStarts!.length).toBeGreaterThan(0)
    expect(content).toEqual(ContentSchema.parse(betaContent({ ...base, risk: undefined, riskSetup: undefined })))
    expect(content.risk).toBeUndefined()
    expect(content.riskSetup).toBeUndefined()
    expect(content.seasons).toEqual(base.seasons)
    expect(content.events).toEqual(base.events)
    expect(content.scenarioStarts).toEqual(base.scenarioStarts)
    expect(base).toEqual(saved)
  })
})
