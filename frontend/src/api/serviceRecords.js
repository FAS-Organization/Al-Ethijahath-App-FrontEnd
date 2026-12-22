import { useEffect, useState } from 'react'
import { portalRequest } from './portalAuth'

const requests = '/customer/service-requests/'

async function loadRecords(section) {
  if (section === 'request') {
    return { jobs: [], request_options: await portalRequest(requests) }
  }
  const [services, other] = await Promise.all([
    portalRequest('/customer/services/'),
    portalRequest(section === 'equipment' ? '/customer/equipment/' : requests),
  ])
  if (section === 'services') return { ...services, request_options: other }

  // Match on JobEquipment.id, since one machine can have several visits and jobs.
  const details = new Map()
  for (const job of services.jobs) {
    for (const machine of job.machines) {
      details.set(machine.id, {
        job: { id: job.id, job_type: job.job_type, site_address_snapshot: job.site_address_snapshot },
        suffix: machine.suffix,
        reference: machine.reference,
        equipment_snapshot: machine.equipment,
        appointments: machine.next_appointment ? [machine.next_appointment] : [],
        customer_documents: machine.documents,
      })
    }
  }
  return {
    equipment: other.equipment.map(item => ({
      ...item,
      current_site: item.current_site ?? { id: 'unassigned', name: 'No current site', region: { name: '' } },
      service_records: item.service_records.map(record => ({ ...record, ...details.get(record.id) })),
    })),
  }
}

export function useServiceRecords(section) {
  const [result, setResult] = useState({ loading: true })
  const [version, setVersion] = useState(0)
  useEffect(() => {
    let active = true
    loadRecords(section).then(data => {
      if (active) setResult({ data })
    }).catch(error => {
      if (active) setResult({ error: error.message })
    })
    return () => { active = false }
  }, [section, version])
  function refresh() {
    setResult({ loading: true })
    setVersion(previous => previous + 1)
  }
  return { ...result, refresh }
}

export function submitServiceRequest({ site_id, equipment_ids, reviewed_requests = [], description, preferred_date, photo }) {
  const body = new FormData()
  body.set('site_id', site_id)
  for (const id of equipment_ids) body.append('equipment_ids', id)
  for (const id of reviewed_requests) body.append('reviewed_requests', id)
  body.set('description', description)
  if (preferred_date) body.set('preferred_date', preferred_date)
  if (photo) body.set('photo', photo)
  return portalRequest(requests, { body })
}
