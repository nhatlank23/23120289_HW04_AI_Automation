import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'

if (existsSync('.env')) process.loadEnvFile('.env')
const feature = process.env.HW_FEATURE ?? 'smoke'
const browser = process.env.HW_BROWSER ?? 'combined'
// Workers must share the reporter timestamp, including replacement workers after failures.
const started = process.env.HW_RUN_STARTED ?? new Date().toISOString()
process.env.HW_RUN_STARTED = started
const run = [feature, browser, started.replace(/:/g, '-')].join('/')

export default defineConfig({
  testDir: './tests/' + feature,
  outputDir: 'test-results/' + run,
  workers: 1,
  fullyParallel: false,
  retries: 0,
  forbidOnly: true,
  metadata: { adminURL: process.env.ADMIN_URL ?? 'http://localhost:5174' },
  use: {
    baseURL: process.env.WEB_URL ?? 'http://localhost:5173',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
  reporter: [
    ['list'],
    ['html', {
      open: 'never',
      outputFolder: 'reports/' + run,
      title: 'Run by: 23120289 | ' + started + ' | ' + feature + ' | ' + browser,
    }],
  ],
})
