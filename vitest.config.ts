import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'domain', include: ['tests/election.test.ts'] } },
      { test: { name: 'tooling', include: ['tests/vite.test.ts'] } },
      { test: { name: 'rules', include: ['tests/rules.test.ts'], testTimeout: 20000, hookTimeout: 30000, fileParallelism: false } },
    ],
  },
})
