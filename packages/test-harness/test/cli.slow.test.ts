import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

it('ERROR cli seed=1 week=1: runs directly under Node and prints week lines plus OK', () => {
  const cli = fileURLToPath(new URL('../src/cli.ts', import.meta.url))
  const result = spawnSync(process.execPath, [cli, '--seed', '1', '--weeks', '1'], { encoding: 'utf8' })
  expect(result.stderr).toBe('')
  expect(result.status).toBe(0)
  expect(result.stdout.trim().split('\n')).toEqual([expect.stringMatching(/^W01 cash=\d+ profit=-?\d+ share=(\d+|null)bps alerts=\d+\r?$/), 'OK'])
})
