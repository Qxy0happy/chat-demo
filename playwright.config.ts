import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/desktop',
  testMatch: '**/*.pw.test.mjs',
  fullyParallel: false,
  workers: 1,
  timeout: 120_000,
  reporter: [['list']],
  use: {
    browserName: 'chromium',
    headless: true,
    viewport: { width: 1600, height: 1000 },
  },
})
