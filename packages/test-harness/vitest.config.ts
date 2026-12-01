import { configDefaults, defineConfig } from 'vitest/config'

// The filter is a plain substring so it matches on every OS (a quoted glob found no files on Linux).
const slow = process.argv.includes('slow.test')

export default defineConfig({ test: {
  testTimeout: 60_000,
  include: slow ? ['**/*.slow.test.ts'] : configDefaults.include,
  exclude: slow ? configDefaults.exclude : [...configDefaults.exclude, '**/*.slow.test.ts'],
} })
