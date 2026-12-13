const { spawnSync } = require('node:child_process')
const { existsSync } = require('node:fs')
const features = ['FR-04', 'FR-07', 'FR-16']
const browsers = ['chromium', 'firefox', 'webkit']
const [scope, engine, ...extra] = process.argv.slice(2)
if (!['smoke', 'all', ...features].includes(scope) ||
    (engine && !browsers.includes(engine)) || extra.length)
  throw Error('Expected smoke|all|FR-04|FR-07|FR-16 [chromium|firefox|webkit]')

const selected = scope === 'all' ? features : [scope]
for (const feature of selected) {
  if (!existsSync('tests/' + feature))
    throw Error('Missing tests/' + feature + ' – use npm run smoke for infrastructure checks')
}
for (const feature of selected) {
  for (const browser of engine ? [engine] : browsers) {
    const result = spawnSync(process.execPath, [
      require.resolve('@playwright/test/cli'), 'test', '--project', browser
    ], {
      stdio: 'inherit',
      env: { ...process.env, HW_FEATURE: feature, HW_BROWSER: browser }
    })
    if (result.error) throw result.error
    if (result.status !== 0) process.exitCode = 1
  }
}
