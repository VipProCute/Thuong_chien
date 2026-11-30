import { defineConfig } from 'vitest/config'

// Full 12-week matches: 5 s is too tight when test files share the CPU.
export default defineConfig({ test: { testTimeout: 20_000 } })
