import { expect, it } from 'vitest'
import { loadContent } from '@tc/content'
import { MatchStateSchema, WeeklyReportSchema, fixtureMatchConfig } from '@tc/contracts'
import { resolveWeek } from '../src/round.ts'
import { createInitialState, startMatch } from '../src/setup.ts'

// Legacy M1 hashes stay fixed; current-Beta hashes track intentional content changes (T348), not ranking changes.
it.each(['an-phu-m1', 'an-phu-beta'])('ERROR scoring-v1-replay %s seed=316 week=12', version => {
  // Beta now ships scoringV2 (seat par); stripping it must give back the exact v1 replay.
  const { scoringV2: _v2, ...content } = loadContent(version)
  const config = { ...fixtureMatchConfig, contentVersion: content.contentVersion, seed: 316,
    marketModel: version === 'an-phu-m1' ? 'logit-v1' : 'logit-v3', stateRules: 'v2' as const }
  const companies = [{ id: 'a', name: 'A', profile: 'PLAYER' as const }, { id: 'b', name: 'B', profile: 'PLAYER' as const }]
  let state = startMatch(createInitialState(config, content, companies), companies.map(company => ({
    companyId: company.id, regionId: 'industrial', categoryId: 'C01',
  })), content, 30_000)
  const hashes: string[] = []
  let finalResult
  for (let round = 1; round <= 12; round++) {
    const input = { ...state, round, phase: 'PREPARE' as const, phaseDeadline: 30_000 }
    const result = resolveWeek(input, [], config, content)
    state = MatchStateSchema.parse(JSON.parse(JSON.stringify(result.state)))
    const report = WeeklyReportSchema.parse(JSON.parse(JSON.stringify(result.report)))
    hashes.push(result.stateHash)
    finalResult = report.finalResult
    expect(state.scoring?.weeks.every(week => week.companies.every(row => !('regionId' in row) && !('categoryId' in row))) ?? true).toBe(true)
  }
  // T388/T389 content
  expect({ hashes, finalResult }).toMatchSnapshot()
}, 60_000)
