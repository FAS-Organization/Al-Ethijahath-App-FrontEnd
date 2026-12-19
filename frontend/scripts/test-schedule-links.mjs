import { test } from 'node:test'
import assert from 'node:assert/strict'
import { scheduleLink } from '../src/pages/scheduleLink.js'

const visits = [{id: 7}, {id: 20}]
const requests = [{id: 12, appointment_id: 20}, {id: 14, appointment_id: 20}]
const link = search => scheduleLink(search, visits, requests)
test('an appointment link opens its exact visit', () => {
  assert.equal(link('?appointment=20').tab, 'schedule')
  assert.equal(link('?appointment=20').target.id, 20)
  assert.equal(link('?reschedule=7').target.id, 7)
})
test('a request link selects the specific request, even when multiple belong to one visit', () => {
  assert.equal(link('?request=12').tab, 'requests')
  assert.equal(link('?request=12').requestId, '12')
  assert.equal(link('?request=14').requestId, '14')
})
test('unavailable or unauthorized IDs have a safe fallback and helpful message', () => {
  assert.equal(link('?appointment=999').tab, 'schedule')
  assert.equal(link('?appointment=999').target, undefined)
  assert.match(link('?appointment=999').message, /no longer available/)
  assert.equal(link('?request=999').requestId, null)
  assert.match(link('?request=999').message, /no longer available/)
})
test('explicit tabs work and the ordinary route still opens contracts', () => {
  for (const tab of ['schedule', 'requests', 'monthly']) assert.equal(link('?tab=' + tab).tab, tab)
  assert.equal(link('').tab, 'contracts')
})
