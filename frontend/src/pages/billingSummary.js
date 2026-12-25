// The billing API returns published, unsettled charges only. A charge linked
// to an issued invoice no longer appears in pendingServiceCharges.
export function expectedChargeTotals(invoices, pendingCharges) {
  const sum = (rows, minor) => {
    const totals = new Map()
    for (const row of rows) {
      totals.set(row.currency, (totals.get(row.currency) ?? 0) + minor(row))
    }
    return Array.from(totals, ([currency, minor]) => ({ currency, minor }))
      .filter(row => row.minor > 0)
      .sort((a, b) => a.currency.localeCompare(b.currency))
  }
  const outstanding = sum(
    invoices.filter(row => row.status === 'issued' && row.payment_status !== 'paid'),
    row => Math.round(Number(row.balance_due || 0) * 100),
  )
  const pending = sum(pendingCharges, row => Number(row.balanceMinor || 0))
  const expected = sum([...outstanding, ...pending], row => row.minor)
  return { outstanding, pending, expected }
}
