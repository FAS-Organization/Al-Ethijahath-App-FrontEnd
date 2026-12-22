import { useEffect, useId, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams, useOutletContext } from 'react-router-dom'
import {
  ArrowRightIcon,
  CalendarBlankIcon,
  CameraIcon,
  CaretDownIcon,
  CheckCircleIcon,
  CheckIcon,
  ClockIcon,
  FileTextIcon,
  MagnifyingGlassIcon,
  MapPinIcon,
  PlusIcon,
  TrashIcon,
  UserIcon,
  WarningCircleIcon,
  WrenchIcon,
  XIcon,
} from '@phosphor-icons/react'

import DateRangeFilter from '../components/DateRangeFilter'
import useServiceFilterGlide from '../components/useServiceFilterGlide'
import { inDateRange } from '../utils/dateRange'
import { downloadServiceDocument } from '../api/portalAuth'
import { useServiceRecords, submitServiceRequest } from '../api/serviceRecords'
import { serviceDocumentLabel } from './serviceDocumentLabel'
import { serviceVisitLabel } from './schedulePresentation'
import './ServicesPage.css'

// =========================================================
// FRONTEND DATA CONTRACT
//
// data = {
//   company_name: string,
//   jobs: [
//     {
//       id,                       // ServiceJob id (the Job ID)
//       job_type,                 // 'amc' | 'service' | 'general'
//       status,                   // ServiceJob status
//       description,
//       requested_date,
//       site: { id, name, region: { id, name } },
//       site_address_snapshot,
//
//       machines: [               // JobEquipment
//         {
//           id, suffix, reference,
//           status,               // JobEquipment status
//           reported_issue, planned_work,
//           started_at, completed_at, estimated_completion,
//           technician_name,      // name only, never contact details
//           equipment: { id, equipment_type, brand, model_name,
//                        serial_number, customer_asset_number },
//
//           next_appointment: null | {
//             id, purpose, status, scheduled_start, scheduled_end,
//             can_reschedule,
//             reschedule: null | { status, proposed_date, alternative_date }
//           },
//
//           pending_actions: [    // things the CUSTOMER must decide
//             { id, type, label, detail }
//           ],
//           documents: [          // published customer documents only
//             { id, source_id, version, document_type, document_number, status }
//           ],
//           updates: [            // customer-visible ServiceUpdate rows,
//             { id, status, message, event_at }   // newest first
//           ],
//         }
//       ]
//     }
//   ]
// }
//
// The API must return only jobs of the signed-in company, and only
// updates and documents approved for customer visibility.
// This page expects the complete collection, not one API page.
// =========================================================


const JOB_TYPES = {
  amc: 'AMC',
  service: 'Service',
  general: 'General',
}

const JOB_STATUSES = {
  enquiry: 'Request received',
  open: 'Open',
  in_progress: 'In progress',
  completed: 'Work completed',
  closed: 'Closed',
  cancelled: 'Cancelled',
}

const MACHINE_STATUSES = {
  not_started: 'Not started',
  inspection: 'Inspection',
  awaiting_approval: 'Awaiting your approval',
  quotation: 'Quotation',
  quotation_approved: 'Quotation approved',
  scheduled: 'Scheduled',
  awaiting_parts: 'Awaiting parts',
  in_progress: 'In progress',
  on_hold: 'On hold',
  completed: 'Completed',
  cancelled: 'Cancelled',
}

const STEPS = [
  'Received',
  'Inspection',
  'Quotation',
  'Scheduled',
  'Repair',
  'Completed',
]

const STEP_INDEX = {
  not_started: 0,
  inspection: 1,
  awaiting_approval: 1,
  quotation: 2,
  quotation_approved: 3,
  scheduled: 3,
  awaiting_parts: 4,
  in_progress: 4,
  on_hold: 4,
  completed: 5,
}

const WAIT_NOTES = {
  awaiting_approval: 'Waiting for your approval before we continue.',
  awaiting_parts: 'Waiting for spare parts to arrive.',
  on_hold: 'This service is on hold. Our team will update you soon.',
}

const VISIT_PURPOSES = {
  inspection: 'Inspection visit',
  maintenance: 'Maintenance visit',
  repair: 'Repair visit',
}

const RESCHEDULE_NOTES = {
  pending: 'Reschedule requested. Waiting for our team to reply.',
  alternative: 'We suggested another date for this visit.',
}

const TABS = [
  { value: 'active', label: 'Active' },
  { value: 'completed', label: 'Completed' },
  { value: 'all', label: 'All jobs' },
]

const ACTIVE_JOB_STATUSES = ['enquiry', 'open', 'in_progress']

function formatDate(value, includeTime = false) {
  if (!value) return 'Not recorded'

  const parsed = new Date(value)

  if (Number.isNaN(parsed.getTime())) return 'Not recorded'

  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Riyadh',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(includeTime
      ? { hour: '2-digit', minute: '2-digit', hour12: true }
      : {}),
  }).format(parsed)
}

function formatVisit(appointment) {
  return serviceVisitLabel(appointment.scheduled_start, appointment.scheduled_end, appointment.timezone)
}

function machineTitle(equipment = {}) {
  const name = [equipment.brand, equipment.equipment_type]
    .filter(Boolean)
    .join(' ')

  return name || 'Equipment'
}

function needsAction(job) {
  return job.machines.some(machine => machine.pending_actions?.length)
}

function isActiveJob(job) {
  return ACTIVE_JOB_STATUSES.includes(job.status)
}

function lastActivity(job) {
  const stamps = job.machines
    .flatMap(machine => machine.updates || [])
    .map(update => new Date(update.event_at).getTime())
    .filter(Number.isFinite)

  if (stamps.length) return Math.max(...stamps)

  const requested = new Date(job.requested_date || job.created_at).getTime()

  return Number.isFinite(requested) ? requested : 0
}

function statusTone(status) {
  if (status === 'completed' || status === 'closed') return 'green'
  if (status === 'cancelled') return 'muted'

  return 'accent'
}

function Fact({ label, value }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {value === null || value === undefined || value === ''
          ? 'Not recorded'
          : value}
      </dd>
    </div>
  )
}

function ActionButton({ children, available, onClick, title }) {
  return (
    <button
      className="sv-action"
      type="button"
      disabled={!available}
      title={!available ? title || 'This is not connected yet.' : undefined}
      onClick={onClick}
    >
      {children}
      <ArrowRightIcon size={16} aria-hidden="true" />
    </button>
  )
}

function Progress({ status }) {
  const progressRef = useRef(null)

  useEffect(() => {
    const progress = progressRef.current
    if (!progress) return

    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting || entry.intersectionRatio < 0.25) return

      progress.dataset.inView = 'true'
      observer.disconnect()
    }, { threshold: 0.25 })

    observer.observe(progress)
    return () => observer.disconnect()
  }, [status])

  if (status === 'cancelled') {
    return <p className="sv-cancelled">This service was cancelled.</p>
  }

  const current = STEP_INDEX[status]

  if (current === undefined) return null

  const finished = status === 'completed'
  const delays = [0]
  for (let index = 1; index < STEPS.length; index++) {
    const quick = !finished && index < current
    const previousRing = quick ? 80 : 260
    const connector = quick ? 80 : 280
    delays.push(delays[index - 1] + previousRing + connector)
  }

  return (
    <ol key={status} ref={progressRef} className="sv-steps" aria-label="Service progress">
      {STEPS.map((label, index) => {
        const state =
          finished || index < current
            ? 'done'
            : index === current
              ? 'current'
              : 'todo'

        const lineDuration = !finished && index < current ? 80 : 280
        const ringDuration = !finished && index < current - 1 ? 80 : 260
        const ringDelay = delays[index]

        return (
          <li
            key={label}
            className={`sv-step sv-step--${state}`}
            style={{
              '--sv-step-delay': `${ringDelay}ms`,
              '--sv-step-line-duration': `${lineDuration}ms`,
              '--sv-step-ring-duration': `${ringDuration}ms`,
            }}
            aria-current={state === 'current' ? 'step' : undefined}
          >
            <span className="sv-step-dot" aria-hidden="true">
              {state !== 'todo' && (
                <svg className="sv-step-ring" viewBox="0 0 28 28">
                  <path d="M1 14a13 13 0 0 1 26 0" pathLength="100" />
                  <path d="M1 14a13 13 0 0 0 26 0" pathLength="100" />
                </svg>
              )}
              {state === 'done' ? <CheckIcon size={12} weight="bold" /> : index + 1}
            </span>
            <span className="sv-step-label">
              {label}
              <span className="sv-sr">
                {state === 'done'
                  ? ' (done)'
                  : state === 'current'
                    ? ' (current step)'
                    : ''}
              </span>
            </span>
          </li>
        )
      })}
    </ol>
  )
}

function PendingAction({ action, machine, onOpenApproval }) {
  return (
    <div className="sv-attention" role="group" aria-label="Action needed">
      <WarningCircleIcon size={22} aria-hidden="true" />

      <div>
        <strong>{action.label}</strong>
        {action.detail && <p>{action.detail}</p>}
      </div>

      {action.type === 'quotation' && onOpenApproval && (
        <button
          className="sv-action sv-action--solid"
          type="button"
          disabled={!onOpenApproval}
          title={
            !onOpenApproval
              ? 'Approvals are not connected yet.'
              : undefined
          }
          onClick={() => onOpenApproval?.(action, machine)}
        >
          Review
          <ArrowRightIcon size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}

function Visit({ machine, onRequestReschedule }) {
  const appointment = machine.next_appointment

  if (!appointment) return null

  const request = appointment.reschedule
  const open =
    request && ['pending', 'alternative'].includes(request.status)

  return (
    <div className="sv-visit">
      <span className="sv-visit-icon">
        <CalendarBlankIcon size={21} aria-hidden="true" />
      </span>

      <div className="sv-visit-text">
        <strong>
          {VISIT_PURPOSES[appointment.purpose] || 'Visit'} ·{' '}
          {appointment.status === 'confirmed' ? 'Confirmed' : 'Planned'}
        </strong>
        <p>{formatVisit(appointment)}</p>

        {open && (
          <p className="sv-visit-note">
            {RESCHEDULE_NOTES[request.status]}
            {request.status === 'pending' && request.proposed_date
              ? ` You asked for ${formatDate(request.proposed_date)}.`
              : ''}
            {request.status === 'alternative' && request.alternative_date
              ? ` Suggested date: ${formatDate(request.alternative_date)}.`
              : ''}
          </p>
        )}
      </div>

      {appointment.can_reschedule && !open && (
        <ActionButton
          available={Boolean(onRequestReschedule)}
          title="Rescheduling is not connected yet."
          onClick={() => onRequestReschedule?.(machine, appointment)}
        >
          Request reschedule
        </ActionButton>
      )}
    </div>
  )
}

function Machine({
  machine,
  onRequestReschedule,
  onOpenDocument,
  onOpenApproval,
}) {
  const [showTimeline, setShowTimeline] = useState(false)
  const timelineId = useId()

  const equipment = machine.equipment || {}
  const updates = machine.updates || []
  const latest = updates[0]
  const documents = machine.documents || []
  const actions = machine.pending_actions || []
  const waitNote = WAIT_NOTES[machine.status]
  const completed = machine.status === 'completed'

  return (
    <section id={`service-machine-${machine.id}`} className="sv-machine" tabIndex={-1} aria-label={`${machineTitle(equipment)} · ${machine.reference || machine.id}`}>
      <div className="sv-machine-heading">
        <div className="sv-machine-title">
          <h3>
            {machineTitle(equipment)}
            {equipment.model_name ? ` ${equipment.model_name}` : ''}
          </h3>
          <p>
            <span>{machine.reference}</span>
            {equipment.customer_asset_number && (
              <span> · Asset {equipment.customer_asset_number}</span>
            )}
            {equipment.serial_number && (
              <span> · S/N {equipment.serial_number}</span>
            )}
          </p>
        </div>

        <span
          className={`sv-badge sv-badge--${statusTone(machine.status)}`}
        >
          {MACHINE_STATUSES[machine.status] || 'Status unavailable'}
        </span>
      </div>

      {actions.map(action => (
        <PendingAction
          key={action.id}
          action={action}
          machine={machine}
          onOpenApproval={onOpenApproval}
        />
      ))}

      <Progress status={machine.status} />

      {waitNote && !actions.length && (
        <p className="sv-wait">
          <ClockIcon size={16} aria-hidden="true" />
          {waitNote}
        </p>
      )}

      <dl className="sv-facts">
        <Fact label="Reported issue" value={machine.reported_issue} />
        <Fact label="Planned work" value={machine.planned_work} />
        <Fact label="Started" value={formatDate(machine.started_at)} />
        <Fact
          label={completed ? 'Completed' : 'Estimated completion'}
          value={formatDate(
            completed ? machine.completed_at : machine.estimated_completion
          )}
        />
      </dl>

      {machine.technician_name && (
        <p className="sv-technician">
          <UserIcon size={16} aria-hidden="true" />
          Technician: <strong>{machine.technician_name}</strong>
        </p>
      )}

      <Visit machine={machine} onRequestReschedule={onRequestReschedule} />

      {latest && (
        <div className="sv-latest">
          <span className="sv-latest-label">Latest update</span>
          <p>{latest.message || MACHINE_STATUSES[latest.status] || 'Status updated'}</p>
          <time dateTime={latest.event_at}>
            {formatDate(latest.event_at, true)}
          </time>
        </div>
      )}

      {updates.length > 1 && (
        <>
          <button
            className="sv-toggle"
            type="button"
            aria-expanded={showTimeline}
            aria-controls={timelineId}
            onClick={() => setShowTimeline(value => !value)}
          >
            {showTimeline
              ? 'Hide history'
              : `Show full history (${updates.length} updates)`}
            <CaretDownIcon size={16} aria-hidden="true" />
          </button>

          <ol
            className="sv-timeline"
            id={timelineId}
            hidden={!showTimeline}
          >
            {updates.map(update => (
              <li key={update.id}>
                <time dateTime={update.event_at}>
                  {formatDate(update.event_at, true)}
                </time>
                <strong>
                  {MACHINE_STATUSES[update.status] || 'Update'}
                </strong>
                <p>{update.message}</p>
              </li>
            ))}
          </ol>
        </>
      )}

      <div className="sv-record-actions">
        {documents.map(document => (
          <ActionButton
            key={document.id}
            available={
              document.file_url && Boolean(onOpenDocument)
            }
            title="This document is not connected yet."
            onClick={() => onOpenDocument?.(document)}
          >
            <FileTextIcon size={16} aria-hidden="true" />
            {serviceDocumentLabel(document)}
          </ActionButton>
        ))}
      </div>

      {!documents.length && (
        <p className="sv-note">No documents published for this service yet.</p>
      )}
    </section>
  )
}

function JobCard(props) {
  const { job } = props
  const action = needsAction(job)

  return (
    <article id={`service-job-${job.id}`} className="sv-card" tabIndex={-1} aria-label={`Job ${job.id}`}>
      <header className="sv-card-header">
        <div className="sv-card-title">
          <h2>Job {job.id}</h2>
          <p className="sv-card-meta">
            <span className="sv-card-meta-item">
              <MapPinIcon size={15} aria-hidden="true" />
              {job.site?.name}
              {job.site?.region ? ` · ${job.site.region.name}` : ''}
            </span>
            <span className="sv-card-meta-item">
              <CalendarBlankIcon size={15} aria-hidden="true" />
              Requested {formatDate(job.requested_date || job.created_at)}
            </span>
          </p>
        </div>

        <div className="sv-card-badges">
          <span className="sv-badge sv-badge--muted">
            {JOB_TYPES[job.job_type] || 'Job'}
          </span>

          {action && (
            <span className="sv-badge sv-badge--alert">Action needed</span>
          )}

          <span className={`sv-badge sv-badge--${statusTone(job.status)}`}>
            {JOB_STATUSES[job.status] || 'Status unavailable'}
          </span>
        </div>
      </header>

      <p className="sv-description">{job.description}</p>

      <div className="sv-machines">
        {job.machines.map(machine => (
          <Machine
            key={machine.id}
            machine={machine}
            onRequestReschedule={props.onRequestReschedule}
            onOpenDocument={props.onOpenDocument}
            onOpenApproval={props.onOpenApproval}
          />
        ))}
      </div>
    </article>
  )
}
function todayValue() {
  const now = new Date()
  const pad = number => String(number).padStart(2, '0')

  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

function RequestDialog({ options, initialMachine, onSubmit, onClose, allowPhoto = true, serviceOnly = false }) {
  const dialogRef = useRef(null)
  const existingReference = useRef('')
  const sites = options?.sites || []
  const allEquipment = options?.equipment || []

  const [siteId, setSiteId] = useState(
    initialMachine ? String(initialMachine.site_id) : sites.length === 1 ? String(sites[0].id) : ''
  )
  const [activeRequests, setActiveRequests] = useState(options?.active_requests || [])
  const [reviewed, setReviewed] = useState([])
  const [equipmentIds, setEquipmentIds] = useState(initialMachine ? [initialMachine.id] : [])
  const [description, setDescription] = useState('')
  const [date, setDate] = useState('')
  const [photo, setPhoto] = useState(null)
  const [errors, setErrors] = useState({})
  const [phase, setPhase] = useState('form')
  const [failure, setFailure] = useState('')

  const conflicts = activeRequests.filter(item => equipmentIds.includes(item.equipment))
  const needsReview = conflicts.some(item => !reviewed.includes(item.id))
  const sending = phase === 'sending'
  const siteEquipment = allEquipment.filter(
    item => String(item.site_id) === siteId
  )

  useEffect(() => {
    const dialog = dialogRef.current

    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  const invalidField = useRef(null)

  useEffect(() => {
    const field = invalidField.current
    invalidField.current = null
    if (field) dialogRef.current?.querySelector(`[data-field="${field}"]`)?.focus()
  }, [errors])

  function chooseSite(value) {
    setSiteId(value)
    setReviewed([])
    setEquipmentIds([])
    setErrors(old => ({ ...old, site: '', equipment: '' }))
  }

  function toggleEquipment(id) {
    setReviewed([])
    setEquipmentIds(old =>
      old.includes(id) ? old.filter(item => item !== id) : [...old, id]
    )
    setErrors(old => ({ ...old, equipment: '' }))
  }

  function choosePhoto(event) {
    const file = event.target.files?.[0]

    event.target.value = ''

    if (!file) return

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setPhoto(null)
      setErrors(old => ({ ...old, photo: 'Choose an image file (JPG, PNG or WebP).' }))
      return
    }

    if (file.size > 5 * 1024 * 1024) {
      setPhoto(null)
      setErrors(old => ({ ...old, photo: 'The photo must be 5 MB or smaller.' }))
      return
    }

    setPhoto(file)
    setErrors(old => ({ ...old, photo: '' }))
  }

  function closeDialog() {
    if (!sending) dialogRef.current?.close()
  }

  async function submit(event) {
    event.preventDefault()

    if (sending) return

    const next = {}

    if (!siteId) next.site = 'Select the site where the equipment is.'

    if (needsReview) next.equipment = 'Review the existing requests or deselect the equipment.'

    if (siteEquipment.length && !equipmentIds.length) {
      next.equipment = 'Select at least one machine.'
    }

    if (description.trim().length < 10) {
      next.description = 'Describe the problem in at least 10 characters.'
    }

    if (date && date < todayValue()) {
      next.date = 'Choose today or a later date.'
    }

    setErrors(next)
    setFailure('')

    const first = Object.keys(next)[0]

    if (first) {
      invalidField.current = first
      return
    }

    const payload = {
      site_id: Number(siteId),
      equipment_ids: equipmentIds,
      reviewed_requests: reviewed,
      description: description.trim(),
      preferred_date: date || null,
      photo,
    }

    setPhase('sending')

    try {
      await onSubmit(payload)
      setPhase('done')
    } catch (error) {
      if (error.status === 409 && Array.isArray(error.fields?.active_requests)) {
        setActiveRequests(old => [
          ...old.filter(item => !equipmentIds.includes(item.equipment)),
          ...error.fields.active_requests,
        ])
        setReviewed([])
        invalidField.current = 'equipment'
        setErrors({ equipment: error.message })
      }
      setFailure(
        error instanceof Error
          ? error.message
          : 'Could not send your request. Please try again.'
      )
      setPhase('form')
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="sv-dialog"
      aria-labelledby="sv-request-title"
      onClose={() => onClose(phase === 'done', existingReference.current)}
      onCancel={event => {
        if (sending) event.preventDefault()
      }}
      onClick={event => {
        if (event.target === event.currentTarget) closeDialog()
      }}
    >
      <div className="sv-dialog-header">
        <div>
          <h2 id="sv-request-title">Request a service</h2>
          <p>Tell us what is wrong and our team will take it from there.</p>
        </div>

        <button
          className="sv-close"
          type="button"
          aria-label="Close"
          disabled={sending}
          onClick={closeDialog}
        >
          <XIcon size={20} aria-hidden="true" />
        </button>
      </div>

      {phase === 'done' ? (
        <div className="sv-dialog-done" role="status">
          <CheckCircleIcon size={44} weight="fill" aria-hidden="true" />
          <h3>Request sent</h3>
          {!serviceOnly && (
            <p>We received your request. You can follow it here once it is accepted.</p>
          )}
          <button className="sv-primary" type="button" onClick={closeDialog}>
            Done
          </button>
        </div>
      ) : (
        <form noValidate onSubmit={submit} aria-busy={sending}>
          <div className="sv-dialog-scroll">
            <div className="sv-field">
              <label htmlFor="sv-site">Site</label>
              <select
                id="sv-site"
                data-field="site"
                value={siteId}
                disabled={sending}
                aria-invalid={Boolean(errors.site)}
                aria-describedby={errors.site ? 'sv-site-error' : undefined}
                onChange={event => chooseSite(event.target.value)}
              >
                <option value="">Select a site</option>
                {sites.map(item => (
                  <option key={item.id} value={String(item.id)}>
                    {item.name} · {item.region.name}
                  </option>
                ))}
              </select>
              {errors.site && <p id="sv-site-error" className="sv-error">{errors.site}</p>}
            </div>

            {siteId && (
              <fieldset className="sv-field sv-machines-field" aria-invalid={Boolean(errors.equipment)}>
                <legend>Which machines need service?</legend>

                {siteEquipment.length ? (
                  <div className="sv-checks">
                    {siteEquipment.map((item, index) => (
                      <label className="sv-check" key={item.id}>
                        <input
                          type="checkbox"
                          data-field={index === 0 ? 'equipment' : undefined}
                          aria-describedby={errors.equipment ? 'sv-equipment-error' : undefined}
                          checked={equipmentIds.includes(item.id)}
                          disabled={sending}
                          onChange={() => toggleEquipment(item.id)}
                        />
                        <span>
                          {item.label}
                          {item.asset && <small>Asset {item.asset}</small>}
                        </span>
                      </label>
                    ))}
                  </div>
                ) : (
                  <p className="sv-hint">
                    No equipment is recorded for this site yet. Describe the
                    machine below and our team will link it.
                  </p>
                )}

                {conflicts.length > 0 && (
                  <div role="region" aria-label="Active service requests" aria-live="polite">
                    <strong>This equipment already has active service work.</strong>
                    {conflicts.map(item => (
                      <p key={item.id}>
                        {siteEquipment.find(machine => machine.id === item.equipment)?.label}
                        {!serviceOnly && item.reference && (
                          <>
                            {' · Job '}{item.reference} · {item.status} · {formatDate(item.created)}
                            <br />{item.issue}{' '}
                            <a
                              href={'/services?service=' + encodeURIComponent(item.reference)}
                              onClick={event => {
                                if (sending) {
                                  event.preventDefault()
                                  return
                                }
                                if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
                                event.preventDefault()
                                existingReference.current = item.reference
                                closeDialog()
                              }}
                            >
                              View existing request
                            </a>
                          </>
                        )}
                      </p>
                    ))}
                    <label className="sv-check">
                      <input type="checkbox" checked={!needsReview} disabled={sending}
                        onChange={event => {
                          setReviewed(event.target.checked ? conflicts.map(item => item.id) : [])
                          setErrors(old => ({ ...old, equipment: '' }))
                        }} /> Report a different issue for the selected equipment
                    </label>
                  </div>
                )}
                {errors.equipment && (
                  <p id="sv-equipment-error" className="sv-error">{errors.equipment}</p>
                )}
              </fieldset>
            )}

            <div className="sv-field">
              <label htmlFor="sv-description">What is the problem?</label>
              <textarea
                id="sv-description"
                data-field="description"
                rows={4}
                maxLength={1000}
                value={description}
                disabled={sending}
                placeholder="For example: oil is leaking near the lifting assembly."
                aria-invalid={Boolean(errors.description)}
                aria-describedby={errors.description ? 'sv-description-error' : undefined}
                onChange={event => {
                  setDescription(event.target.value)
                  setErrors(old => ({ ...old, description: '' }))
                }}
              />
              {errors.description && (
                <p id="sv-description-error" className="sv-error">{errors.description}</p>
              )}
            </div>

            <div className="sv-field">
              <label htmlFor="sv-date">
                Preferred date <span>(optional)</span>
              </label>
              <input
                id="sv-date"
                data-field="date"
                type="date"
                min={todayValue()}
                value={date}
                disabled={sending}
                aria-invalid={Boolean(errors.date)}
                aria-describedby={errors.date ? 'sv-date-error' : undefined}
                onChange={event => {
                  setDate(event.target.value)
                  setErrors(old => ({ ...old, date: '' }))
                }}
              />
              <p className="sv-hint">
                We will confirm the final date after reviewing your request.
              </p>
              {errors.date && <p id="sv-date-error" className="sv-error">{errors.date}</p>}
            </div>
              
            {allowPhoto && (
              <div className="sv-field">
                <label htmlFor="sv-photo">
                  Photo <span>(optional)</span>
                </label>
                <div className="sv-upload" data-filled={Boolean(photo)}>
                  <label className="sv-upload-pick" htmlFor="sv-photo">
                    <CameraIcon size={20} aria-hidden="true" />
                    <span>{photo ? photo.name : 'Upload a photo of the problem'}</span>
                  </label>
                  <input
                    id="sv-photo"
                    data-field="photo"
                    className="sv-upload-input"
                    type="file"
                    accept="image/*"
                    disabled={sending}
                    aria-invalid={Boolean(errors.photo)}
                    aria-describedby={errors.photo ? 'sv-photo-error' : undefined}
                    onChange={choosePhoto}
                  />
                  {photo && (
                    <button
                      className="sv-upload-remove"
                      type="button"
                      aria-label="Remove photo"
                      disabled={sending}
                      onClick={() => setPhoto(null)}
                    >
                      <TrashIcon size={18} aria-hidden="true" />
                    </button>
                  )}
                </div>
                {errors.photo && <p id="sv-photo-error" className="sv-error" role="alert">{errors.photo}</p>}
              </div>
            )}

            {failure && (
              <p className="sv-error sv-error--box" role="alert">
                {failure}
              </p>
            )}
          </div>

          <div className="sv-dialog-footer">
            <button
              className="sv-secondary"
              type="button"
              disabled={sending}
              onClick={closeDialog}
            >
              Cancel
            </button>

            <button className="sv-primary" type="submit" disabled={sending}>
              {sending ? 'Sending…' : 'Send request'}
            </button>
          </div>
        </form>
      )}
    </dialog>
  )
}
export default function ServicesPage({ serviceOnly = false }) {
  const navigate = useNavigate()
  const records = useServiceRecords(serviceOnly ? 'request' : 'services')
  return <ServiceList {...records} serviceOnly={serviceOnly}
    onOpenApproval={serviceOnly ? undefined : action => navigate('/quotations?quotation=' + action.id)}
    onRequestReschedule={serviceOnly ? undefined : (_, visit) => navigate('/maintenance?reschedule=' + visit.id)}
    onRequestService={submitServiceRequest} onOpenDocument={downloadServiceDocument} />
}

function ServiceList({
  data, refresh,
  loading = false,
  error = '',
  onRequestService,
  onRequestReschedule,
  onOpenDocument,
  onOpenApproval,
  serviceOnly = false,
}) {
  const [searchParams, setSearchParams] = useSearchParams()
  const { key: locationKey } = useLocation()
  const initialServiceReference = searchParams.get('service') || ''

  const { theme = 'light' } = useOutletContext() ?? {}
  const [tab, setTab] = useState(
    initialServiceReference ? 'all' : 'active',
  )
  const [query, setQuery] = useState(initialServiceReference)
  const [site, setSite] = useState('all')
  const [type, setType] = useState('all')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const requestedId = searchParams.get('request')
  const [requestOpen, setRequestOpen] = useState(Boolean(requestedId))
  const [filterReference, setFilterReference] = useState(initialServiceReference)
  const lastScrolled = useRef(null)

  // A same-page link (or browser Back/Forward) can change the service
  // reference without remounting the list.
  if (filterReference !== initialServiceReference) {
    setFilterReference(initialServiceReference)
    setQuery(initialServiceReference)
    setTab(initialServiceReference ? 'all' : 'active')
    setSite('all')
    setType('all')
    setDateFrom('')
    setDateTo('')
  }

  const initialMachine = data?.request_options.equipment.find(item => String(item.id) === requestedId)

  const ready = !loading && !error && Boolean(data)
  const filterTabsRef = useServiceFilterGlide(tab, ready)
  const jobs = ready ? data.jobs : []

  const sites = Array.from(
    new Map(jobs.map(job => [String(job.site.id), job.site])).values()
  ).sort((a, b) => a.name.localeCompare(b.name))

  const counts = {
    active: jobs.filter(isActiveJob).length,
    action: jobs.filter(needsAction).length,
    completed: jobs.filter(
      job => job.status === 'completed' || job.status === 'closed'
    ).length,
    all: jobs.length,
  }

  const upcomingVisits = jobs
    .filter(isActiveJob)
    .flatMap(job => job.machines)
    .filter(machine => machine.next_appointment).length

  const visible = jobs
    .filter(job => {
      const matchesTab =
        tab === 'all' ||
        (tab === 'active' && isActiveJob(job)) ||
        (tab === 'action' && needsAction(job)) ||
        (tab === 'completed' &&
          (job.status === 'completed' || job.status === 'closed'))

      const searchText = [
        job.id,
        job.description,
        job.site.name,
        job.site.region?.name,
        ...job.machines.flatMap(machine => [
          machine.reference,
          machine.reported_issue,
          machine.equipment?.brand,
          machine.equipment?.equipment_type,
          machine.equipment?.model_name,
          machine.equipment?.serial_number,
          machine.equipment?.customer_asset_number,
        ]),
      ]
        .join(' ')
        .toLowerCase()

      return (
        matchesTab &&
        (initialServiceReference && query === initialServiceReference
          ? job.machines.some(machine => machine.reference === query) || String(job.id) === query
          : searchText.includes(query.trim().toLowerCase())) &&
        (site === 'all' || String(job.site.id) === site) &&
        (type === 'all' || job.job_type === type) &&
        inDateRange(job.requested_date || job.created_at, dateFrom, dateTo)
      )
    })
    .sort((a, b) => lastActivity(b) - lastActivity(a))

  const linkedJob = initialServiceReference && query === initialServiceReference
    ? visible.find(job => job.machines.some(machine => machine.reference === query) || String(job.id) === query)
    : null
  const linkedMachine = linkedJob?.machines.find(machine => machine.reference === query)
  const scrollTarget = linkedJob
    ? linkedMachine && linkedJob.machines.length > 1
      ? `service-machine-${linkedMachine.id}`
      : `service-job-${linkedJob.id}`
    : null

  useEffect(() => {
    if (lastScrolled.current !== locationKey) lastScrolled.current = null
    if (serviceOnly || requestOpen || !scrollTarget || lastScrolled.current === locationKey) return

    const frame = requestAnimationFrame(() => {
      const target = document.getElementById(scrollTarget)
      if (!target) return
      lastScrolled.current = locationKey
      target.focus({ preventScroll: true })
      target.scrollIntoView({
        block: 'start',
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      })
    })
    return () => cancelAnimationFrame(frame)
  }, [serviceOnly, requestOpen, scrollTarget, locationKey])

  function clearFilters() {
    setQuery('')
    setSite('all')
    setType('all')
    setDateFrom('')
    setDateTo('')
    setTab('active')
  }

  return (
    <div className="sv-page" data-theme={theme}>


      <div className="sv-main">
        <main
          className="sv-content"
          id="services-content"
          tabIndex={-1}
          aria-busy={loading}
        >
          <div className="sv-heading">
            <div>
              <h1>Every job, in one place.</h1>
              <p>
                Follow each service from first request to completion, see
                upcoming visits and act on anything waiting for you.
              </p>
            </div>

            <button
              className="sv-primary"
              type="button"
              disabled={!ready || !data.request_options.sites.length}
              onClick={() => setRequestOpen(true)}
            >
              <PlusIcon size={18} aria-hidden="true" />
              Request a service
            </button>
          </div>

          {ready && !data.request_options.sites.length && <p>No active site is available for service requests.</p>}
          {serviceOnly && error && <p role="alert">Could not load service options. Please refresh.</p>}
          {serviceOnly && (
            <p className="sv-demo-notice">Service access only · Request a service to continue.</p>
          )}

          <div
            className={serviceOnly ? 'sv-locked-content' : undefined}
            style={serviceOnly ? undefined : { display: 'contents' }}
            inert={serviceOnly}
          >
          {loading && (
            <div className="sv-message" role="status">
              Loading your service jobs…
            </div>
          )}

          {error && (
            <div className="sv-message" role="alert">
              Could not load your service jobs. Please refresh and try again.
            </div>
          )}

          {!loading && !error && !data && (
            <div className="sv-message">
              <WrenchIcon size={32} aria-hidden="true" />
              <h2>Service data is not connected yet</h2>
              <p>
                Your service jobs will appear here once the customer
                service API is connected.
              </p>
            </div>
          )}

          {ready && (
            <>
              <section className="sv-summary" aria-label="Service summary">
                {[
                  {
                    label: 'Active jobs',
                    value: counts.active,
                    icon: WrenchIcon,
                  },
                  {
                    label: 'Need your action',
                    value: counts.action,
                    icon: WarningCircleIcon,
                  },
                  {
                    label: 'Upcoming visits',
                    value: upcomingVisits,
                    icon: CalendarBlankIcon,
                  },
                  {
                    label: 'Completed',
                    value: counts.completed,
                    icon: CheckCircleIcon,
                  },
                ].map(({ label, value, icon: Icon }) => (
                   <div className="sv-summary-item" key={label}>
                    <span className="sv-summary-icon" aria-hidden="true">
                      <Icon size={23} />
                    </span>

                    <div className="sv-summary-copy">
                      <span>{label}</span>
                      <strong>{value}</strong>
                    </div>

                    <span className="sv-summary-corner" aria-hidden="true">
                      <Icon size={60} weight="thin" />
                    </span>
                  </div>
                ))}
              </section>

              {counts.action > 0 && tab !== 'action' && (
                <div className="sv-banner" role="status">
                  <WarningCircleIcon size={22} aria-hidden="true" />
                  <p>
                    {counts.action === 1
                      ? '1 job is waiting for your decision.'
                      : `${counts.action} jobs are waiting for your decision.`}
                  </p>
                  <button type="button" onClick={() => setTab('action')}>
                    Show them
                  </button>
                </div>
              )}

              <div ref={filterTabsRef} className="sv-tabs" role="group" aria-label="Job filter">
                {TABS.map(item => (
                  <button
                    key={item.value}
                    type="button"
                    className="sv-tab"
                    aria-pressed={tab === item.value}
                    onClick={() => setTab(item.value)}
                  >
                    <span className="sv-tab-label" data-label={item.label}>
                      <span>{item.label}</span>
                    </span>
                    <span className="sv-tab-count">{counts[item.value]}</span>
                  </button>
                ))}
              </div>

              <div className="sv-toolbar">
                <label className="sv-search">
                  <span className="sv-sr">Search service jobs</span>
                  <MagnifyingGlassIcon size={20} aria-hidden="true" />
                  <input
                    type="search"
                    placeholder="Search job number, equipment or issue"
                    value={query}
                    onChange={event => setQuery(event.target.value)}
                  />
                </label>

                <div className="sv-filters">
                  <label>
                    <span>Site</span>
                    <select
                      value={site}
                      onChange={event => setSite(event.target.value)}
                    >
                      <option value="all">All sites</option>
                      {sites.map(item => (
                        <option key={item.id} value={String(item.id)}>
                          {item.name} · {item.region.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label>
                    <span>Job type</span>
                    <select
                      value={type}
                      onChange={event => setType(event.target.value)}
                    >
                      <option value="all">All types</option>
                      {Object.entries(JOB_TYPES).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <details className="sv-date-filters">
                  <summary>
                    <CalendarBlankIcon size={15} aria-hidden="true" />
                    <span>Filter by date{(dateFrom || dateTo) && ' · Active'}</span>
                  </summary>

                  <div className="sv-date-filters-body">
                    <DateRangeFilter
                      label="Requested date"
                      from={dateFrom}
                      to={dateTo}
                      onChange={(from, to) => {
                        setDateFrom(from)
                        setDateTo(to)
                      }}
                    />
                  </div>
                </details>
              </div>

              <p className="sv-results" role="status" aria-live="polite">
                Showing {visible.length} of {jobs.length} jobs
              </p>

              {!jobs.length ? (
                <div className="sv-message">
                  <WrenchIcon size={32} aria-hidden="true" />
                  <h2>No service jobs yet</h2>
                  <p>
                    When you request a service or an AMC visit is planned,
                    it will appear here with live progress.
                  </p>
                  <a href="mailto:info@alethijahath.com">Contact support</a>
                </div>
              ) : !visible.length ? (
                <div className="sv-message">
                  <h2>No matching jobs</h2>
                  <p>Try a different search or change your filters.</p>
                  <button type="button" onClick={clearFilters}>
                    Clear filters
                  </button>
                </div>
              ) : (
                <div className="sv-list">
                  {visible.map(job => (
                    <JobCard
                      key={job.id}
                      job={job}
                      onRequestReschedule={onRequestReschedule}
                      onOpenDocument={onOpenDocument}
                      onOpenApproval={onOpenApproval}
                    />
                  ))}
                </div>
              )}
            </>
          )}

          </div>

          <div className="portal-page-footer-space" aria-hidden="true" />
        </main>
          {requestOpen && ready && (
          <RequestDialog
            options={data.request_options}
            serviceOnly={serviceOnly}
            initialMachine={initialMachine}
            onSubmit={onRequestService}
            onClose={(sent, reference) => {
              setRequestOpen(false)
              if (reference && !serviceOnly) {
                setTab('all')
                setQuery(reference)
                setSite('all')
                setType('all')
                setDateFrom('')
                setDateTo('')
                setSearchParams({ service: reference })
                return
              }
              if (requestedId || sent) setSearchParams({}, { replace: true })
              if (sent && !serviceOnly) {
                setTab('active')
                setQuery('')
                setSite('all')
                setType('all')
                setDateFrom('')
                setDateTo('')
                refresh()
              }
            }}
          />
          )}
      </div>
    </div>
  )
}
