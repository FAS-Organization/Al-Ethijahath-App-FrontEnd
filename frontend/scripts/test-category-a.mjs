import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dateTimeLabel, appointmentDueDate, quotationSummary, sumAmounts, tomorrow, serviceVisitLabel } from '../src/pages/schedulePresentation.js'
import { serviceDocumentLabel } from '../src/pages/serviceDocumentLabel.js'

test('same-day visits remain compact, while overnight visits show both dates in local time', () => {
  assert.equal(dateTimeLabel('2026-12-22T15:16:00Z', '2026-12-22T16:16:00Z'),
    '22 Dec 2026, 18:16–19:16')
  assert.equal(dateTimeLabel('2026-12-22T15:16:00Z', '2026-12-23T15:16:00Z'),
    '22 Dec 2026, 18:16 – 23 Dec 2026, 18:16')
  assert.equal(dateTimeLabel('2026-12-22T19:30:00Z', '2026-12-22T20:30:00Z', 'Asia/Dubai'),
    '22 Dec 2026, 23:30 – 23 Dec 2026, 00:30')
  assert.equal(tomorrow('2026-12-31'), '2027-01-01')
  assert.match(serviceVisitLabel('2026-12-22T19:30:00Z', '2026-12-22T20:30:00Z', 'Asia/Dubai'), /22 Dec.*23 Dec/)
  const sameDay = serviceVisitLabel('2026-12-22T15:16:00Z', '2026-12-22T16:16:00Z')
  assert.match(sameDay, /^Tue,? 22 Dec.*to.*$/)
  assert.equal(sameDay.match(/22 Dec/g).length, 1)
})

test('only AMC maintenance displays original due dates, not repair or inspection', () => {
  const item = { amc_due_date: '2027-01-01', is_amc: true, purpose: 'maintenance' }
  assert.equal(appointmentDueDate(item), '2027-01-01')
  assert.equal(appointmentDueDate({ ...item, is_amc: false }), null)
  assert.equal(appointmentDueDate({ ...item, purpose: 'repair' }), null)
  assert.equal(appointmentDueDate({ ...item, purpose: 'inspection' }), null)
})

test('monthly quotation amounts use current approved and pending versions only', () => {
  const rows = [
    { id: 1, status: 'rejected', amount: '800', currency: 'SAR', is_current: false },
    { id: 2, status: 'approved', amount: '791', currency: 'SAR', is_current: true },
    { id: 3, status: 'pending', amount: '883', currency: 'SAR', is_current: false },
    { id: 4, status: 'pending', amount: '50', currency: 'AED', is_current: true },
    { id: 5, status: 'expired', amount: '100', currency: 'SAR', is_current: true },
  ]
  const result = quotationSummary([...rows, rows[1]])
  assert.equal(result.count, 5)
  assert.equal(result.rejected, 1)
  assert.equal(result.approved, 1)
  assert.equal(result.pending, 1)
  assert.equal(result.approvedAmount, sumAmounts([rows[1]], 'amount'))
  assert.equal(result.pendingAmount, sumAmounts([rows[3]], 'amount'))
  assert.equal(quotationSummary([]).approvedAmount, '—')
})

test('quotation labels identify the precise version and real status', () => {
  assert.equal(serviceDocumentLabel({ document_number: 'q26', version: 1, status: 'rejected' }),
    'q26 · v1 · Rejected')
  assert.equal(serviceDocumentLabel({ document_number: 'q26', version: 2, status: 'approved' }),
    'q26 · v2 · Approved')
  assert.equal(serviceDocumentLabel({ document_type: 'inspection', version: 2, status: 'pending_approval' }),
    'Inspection report · v2 · Awaiting approval')
  assert.equal(serviceDocumentLabel({ document_number: 'q26' }), 'q26')
})
