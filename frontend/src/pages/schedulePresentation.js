const DEFAULT_ZONE = 'Asia/Riyadh'
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/

export function dateTimeLabel(start, end, timeZone = DEFAULT_ZONE) {
  const a = new Date(start)
  const b = new Date(end)
  if (!start || Number.isNaN(a.getTime())) return 'Not recorded'
  const date = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone,
  })
  const time = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit', minute: '2-digit', hour12: false, timeZone,
  })
  const first = `${date.format(a)}, ${time.format(a)}`
  if (!end || Number.isNaN(b.getTime())) return first
  return date.format(a) === date.format(b)
    ? `${first}–${time.format(b)}`
    : `${first} – ${date.format(b)}, ${time.format(b)}`
}

// Preserve the existing Services-card style, adding the end day only when
// it differs from the start day.
export function serviceVisitLabel(start, end, timeZone = DEFAULT_ZONE) {
  const a = new Date(start)
  const b = new Date(end)
  if (!start || !end || Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) {
    return 'Time not recorded'
  }
  const day = new Intl.DateTimeFormat('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', timeZone,
  })
  const year = new Intl.DateTimeFormat('en-GB', { year: 'numeric', timeZone })
  const time = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit', minute: '2-digit', hour12: true, timeZone,
  })
  const differentYear = year.format(a) !== year.format(b)
  const firstDay = differentYear ? `${day.format(a)} ${year.format(a)}` : day.format(a)
  const lastDay = differentYear ? `${day.format(b)} ${year.format(b)}` : day.format(b)
  return `${firstDay}, ${time.format(a)} to ${firstDay === lastDay ? '' : `${lastDay}, `}${time.format(b)}`
}

export function zoneLabel(zone = DEFAULT_ZONE) {
  return zone === DEFAULT_ZONE ? 'Saudi time' : zone.replaceAll('_', ' ')
}

export function appointmentDueDate(appointment) {
  return appointment.is_amc && appointment.purpose === 'maintenance'
    ? appointment.amc_due_date : null
}

export function sumAmounts(rows, field) {
  const totals = new Map()
  for (const row of rows) {
    const currency = row.currency || 'SAR'
    const value = Number(row[field])
    totals.set(currency, (totals.get(currency) || 0) + value)
  }
  return Array.from(totals, ([currency, value]) =>
    new Intl.NumberFormat('en-GB', { style: 'currency', currency }).format(value)
  ).join(' + ') || '—'
}

export function quotationSummary(rows) {
  // Older versions remain visible in the monthly decision/history counts,
  // but must not contribute to active approved or pending amounts.
  const unique = [...new Map(rows.map(row => [row.id, row])).values()]
  const current = unique.filter(row => row.is_current !== false)
  const approved = current.filter(row => row.status === 'approved')
  const pending = current.filter(row => row.status === 'pending')
  return {
    count: unique.length,
    approved: approved.length,
    pending: pending.length,
    rejected: unique.filter(row => row.status === 'rejected').length,
    approvedAmount: sumAmounts(approved, 'amount'),
    pendingAmount: sumAmounts(pending, 'amount'),
  }
}

export function tomorrow(date) {
  if (!DATE_ONLY.test(date)) return ''
  const next = new Date(`${date}T00:00:00Z`)
  next.setUTCDate(next.getUTCDate() + 1)
  return next.toISOString().slice(0, 10)
}
