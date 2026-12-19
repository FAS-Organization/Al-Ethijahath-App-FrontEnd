// Resolve links against the already scoped schedule response.
export function scheduleLink(search, appointments, requests) {
  const params = new URLSearchParams(search)
  const target = appointments.find(a => a.id === Number(params.get('appointment') || params.get('reschedule')))
  const requestId = params.get('request')
  if (params.has('request')) {
    const request = requests.find(r => r.id === Number(requestId))
    return {
      target: null, tab: 'requests',
      requestId: request ? String(request.id) : null,
      message: request ? '' : 'This reschedule request is no longer available.',
    }
  }
  const visitLink = params.has('appointment') || params.has('reschedule')
  if (visitLink) {
    return { target, tab: 'schedule', requestId: null, message: target ? '' : 'This appointment is no longer available.' }
  }
  const tab = ['schedule', 'requests', 'monthly'].includes(params.get('tab')) ? params.get('tab') : 'contracts'
  return { target: null, tab, requestId: null, message: '' }
}
