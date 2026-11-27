import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { expect, it } from 'vitest'

// Node runs our .ts files directly and does not map a .js import onto the .ts file, so such an import crashes the server at start.
const roots = ['packages/contracts', 'packages/sim-core', 'packages/content', 'packages/ui', 'packages/test-harness', 'server', 'apps/web']
const walk = (dir: string): string[] => readdirSync(dir).flatMap(name => {
  const path = join(dir, name)
  if (name === 'node_modules' || name === 'dist') return []
  return statSync(path).isDirectory() ? walk(path) : /\.tsx?$/.test(name) ? [path] : []
})

it('relative imports name a source file that exists', () => {
  const root = join(import.meta.dirname, '..', '..')
  const bad = roots.flatMap(r => walk(join(root, r))).flatMap(file =>
    [...readFileSync(file, 'utf8').matchAll(/(?:from|import\(|mock\()\s*['"](\.\.?\/[^'"]+)['"]/g)]
      .map(m => m[1]).filter(spec => !/\.(ts|tsx|css|png|svg|json)$/.test(spec) || !existsSync(resolve(dirname(file), spec)))
      .map(spec => `${file}: ${spec}`))
  expect(bad).toEqual([])
})
