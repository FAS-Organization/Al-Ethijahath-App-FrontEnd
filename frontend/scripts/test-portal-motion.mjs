import { readdir, readFile } from 'node:fs/promises'
import { test } from 'node:test'
import assert from 'node:assert/strict'

test('portal source does not disable animations based on OS motion settings', async () => {
  const src = new URL('../src/', import.meta.url)
  const files = await readdir(src, { recursive: true })
  for (const file of files.filter(name => /\.(css|jsx?|tsx?)$/.test(name))) {
    const content = await readFile(new URL(file.replaceAll('\\', '/'), src), 'utf8')
    assert.doesNotMatch(content, /prefers-reduced-motion|reduced.?motion|motion-reduce/i, file)
  }
})

test('dashboard charts and tooltip explicitly animate instead of using Recharts auto mode', async () => {
  const dashboard = await readFile(new URL('../src/pages/DashboardPage.jsx', import.meta.url), 'utf8')
  for (const component of ['Area', 'Pie', 'Tooltip']) {
    // JSX props may span lines and include expressions. Match the explicit
    // motion setting before the end of the opening (self-closing) tag.
    assert.match(dashboard, new RegExp('<' + component + '\\b(?:(?!/>)[\\s\\S])*?isAnimationActive=\\{true\\}'))
  }
})
