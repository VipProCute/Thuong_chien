import { configDefaults, defineConfig } from 'vitest/config'

const slow = process.argv.includes('**/*.slow.test.ts')

export default defineConfig({ test: {
  testTimeout: 60_000,
  include: slow ? ['**/*.slow.test.ts'] : configDefaults.include,
  exclude: slow ? configDefaults.exclude : [...configDefaults.exclude, '**/*.slow.test.ts'],
} })
