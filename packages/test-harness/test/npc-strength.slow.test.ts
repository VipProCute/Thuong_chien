import { expect, it } from 'vitest'
import { loadContent } from '@tc/content'
import { energy, evaluateStrength } from '../src/experiments/npc-strength.ts'

it.skip('NPC strength gate (enable only when all T80 targets pass)', () => {
  const result = evaluateStrength(loadContent('an-phu-m1'), Array.from({ length: 20 }, (_, i) => i + 1))
  for (const [i, check] of result.checks.entries()) {
    expect(check, `ERROR npc-strength.${i + 1} seed=1..20 week=1..12\n${result.text}`).toBe(true)
  }
  expect(energy(result.result), 'ERROR npc-distinctness seed=1..20 week=1..12').toBe(0)
}, 7_200_000)
