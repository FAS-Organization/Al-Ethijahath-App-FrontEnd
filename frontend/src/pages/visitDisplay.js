// Attendance affects the customer view only. Completion still requires the normal workflow.
export function displayStatus(visit) {
  if (['planned', 'confirmed', 'in_progress'].includes(visit.status)) {
    if (visit.has_ended) return 'ended'
    if (visit.has_arrived) return 'in_progress'
  }
  return visit.status
}

export function isFutureVisit(visit, now) {
  return ['planned', 'confirmed'].includes(displayStatus(visit)) && Date.parse(visit.scheduled_start) > now
}

export function isUpcomingOrActive(visit, now) {
  const status = displayStatus(visit)
  return status === 'in_progress' ||
    (['planned', 'confirmed'].includes(status) && Date.parse(visit.scheduled_end) >= now)
}

export function coverageVisit(appointments, coverageId, now) {
  const visits = appointments.filter(a => a.amc_coverage_id === coverageId && a.purpose === 'maintenance')
  return visits.find(a => displayStatus(a) === 'in_progress') ||
    visits.filter(a => isFutureVisit(a, now))
      .sort((a, b) => Date.parse(a.scheduled_start) - Date.parse(b.scheduled_start))[0]
}
