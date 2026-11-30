import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

const cli = fileURLToPath(new URL('../src/cli.ts', import.meta.url))
const run = (...args: string[]) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' })

it('ERROR cli-seeds seed=1 week=1: sweeps consecutive seeds', () => {
  const result = run('--seed', '1', '--weeks', '1', '--seeds', '2')
  expect(result.stderr).toBe('')
  expect(result.status).toBe(0)
  expect(result.stdout).toContain('seed=1 W01')
  expect(result.stdout).toContain('seed=2 W01')
  expect(result.stdout).toContain('OK seeds=2 weeks=1')
})

it.each([
  ['--seed', '-1'], ['--seed', '4294967296'], ['--seed', '1.5'], ['--weeks', '0'], ['--weeks', '13'],
  ['--seeds', '0'], ['--seeds', '1.5'], ['--seed', '4294967295', '--seeds', '2'], ['--unknown'], ['extra'],
])('rejects invalid arguments %j', (...args) => {
  const result = run(...args)
  expect(result.status).toBe(1)
  expect(result.stdout).not.toContain('OK')
  expect(result.stderr.length).toBeGreaterThan(0)
})
