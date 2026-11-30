import { defineConfig } from 'vitest/config'

// Server tests run real 12-week engines; 5 s is too tight when the CPU is shared with other jobs.
export default defineConfig({ test: { testTimeout: 20_000 } })
