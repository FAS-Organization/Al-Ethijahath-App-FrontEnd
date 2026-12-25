import test from 'node:test'
import assert from 'node:assert/strict'
import { expectedChargeTotals } from '../src/pages/billingSummary.js'

test('expected charges distinguish payable invoices and pending charges, by currency', () => {
  const invoice = { status: 'issued', payment_status: 'partially_paid', currency: 'SAR', balance_due: '1000.00' }
  const charges = [{ currency: 'SAR', balanceMinor: 15000 }, { currency: 'AED', balanceMinor: 2000 }]
  const data = expectedChargeTotals([invoice, {...invoice, status: 'void'}, {...invoice, payment_status: 'paid'}], charges)
  assert.deepEqual(data.outstanding, [{currency: 'SAR', minor: 100000}])
  assert.deepEqual(data.pending, [{currency: 'AED', minor: 2000}, {currency: 'SAR', minor: 15000}])
  assert.deepEqual(data.expected, [{currency: 'AED', minor: 2000}, {currency: 'SAR', minor: 115000}])
})

test('no double counting when a published charge becomes an issued invoice', () => {
  const charge = { currency: 'SAR', balanceMinor: 15000 }
  const before = expectedChargeTotals([], [charge])
  const after = expectedChargeTotals([{currency:'SAR', status:'issued', payment_status:'unpaid', balance_due:'150.00'}], [])
  assert.deepEqual(before.expected, after.expected)
  assert.deepEqual(before.outstanding, [])
  assert.deepEqual(after.pending, [])
})
