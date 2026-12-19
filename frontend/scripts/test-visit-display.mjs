import test from 'node:test'
import assert from 'node:assert/strict'
import { coverageVisit, displayStatus, isFutureVisit, isUpcomingOrActive } from '../src/pages/visitDisplay.js'

const now = Date.parse('2026-12-20T08:00:00Z')
const visit = {
  purpose: 'maintenance', amc_coverage_id: 1, status: 'confirmed',
  scheduled_start: '2026-12-20T09:00:00Z', scheduled_end: '2026-12-20T10:00:00Z',
}

test('early arrival stays visible and active without counting as a future visit', () => {
  const active = { ...visit, has_arrived: true }
  assert.equal(isFutureVisit(visit, now), true)
  assert.equal(isFutureVisit(active, now), false)
  assert.equal(displayStatus(active), 'in_progress')
  assert.equal(isUpcomingOrActive(active, now + 3 * 3600000), true)
  assert.equal(coverageVisit([visit, active], 1, now), active)
  assert.equal(coverageVisit([active], 2, now), undefined)
})

test('departure moves a visit to history without deciding completion', () => {
  const ended = { ...visit, has_arrived: true, has_ended: true }
  assert.equal(displayStatus(ended), 'ended')
  assert.equal(isUpcomingOrActive(ended, now), false)
  assert.equal(coverageVisit([ended, visit], 1, now), visit)
  for (const status of ['cancelled', 'completed', 'missed']) {
    assert.equal(displayStatus({ ...ended, status }), status)
  }
})
