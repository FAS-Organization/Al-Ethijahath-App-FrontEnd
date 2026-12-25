import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Link, useSearchParams, useOutletContext } from 'react-router-dom'
import {
  ArrowRightIcon,
  BellRingingIcon,
  BuildingsIcon,
  CheckCircleIcon,
  ChatTextIcon,
  EnvelopeSimpleIcon,
  EyeIcon,
  EyeSlashIcon,
  GlobeHemisphereWestIcon,
  IdentificationCardIcon,
  LockKeyIcon,
  LockSimpleIcon,
  MapPinIcon,
  PencilSimpleIcon,
  PhoneIcon,
  PlusIcon,
  ReceiptIcon,
  SignOutIcon,
  StorefrontIcon,
  TreeStructureIcon,
  TruckIcon,
  UserCircleIcon,
  UserIcon,
  WarehouseIcon,
  WarningCircleIcon,
  WhatsappLogoIcon,
  WrenchIcon,
  XIcon,
} from '@phosphor-icons/react'

import CompanyAvatar from '../components/CompanyAvatar'
import { portalRequest, changePassword, updateContactName, updateCompanyName } from '../api/portalAuth'
import './ServicesPage.css'
import './AccountPage.css'

const STATUSES = {
  active: { label: 'Active', tone: 'green' },
  pending_approval: { label: 'Pending approval', tone: 'accent' },
  suspended: { label: 'Suspended', tone: 'muted' },
}

const SITE_KINDS = {
  warehouse: { label: 'Warehouse', icon: WarehouseIcon },
  branch: { label: 'Branch office', icon: StorefrontIcon },
  sub_company: { label: 'Sub-company', icon: TreeStructureIcon },
  other: { label: 'Other site', icon: BuildingsIcon },
}

const SECTIONS = [
  { id: 'profile', label: 'Profile', icon: UserCircleIcon },
  { id: 'sites', label: 'Sites', icon: MapPinIcon },
  { id: 'notifications', label: 'Contact preferences', icon: BellRingingIcon },
  { id: 'sharing', label: 'Account sharing', icon: UserIcon },
  { id: 'security', label: 'Security', icon: LockKeyIcon },
]

const CHANNELS = [
  {
    key: 'email',
    label: 'Email',
    hint: 'Quotations, invoices and reminders by email.',
    icon: EnvelopeSimpleIcon,
  },
  {
    key: 'whatsapp',
    label: 'WhatsApp',
    hint: 'Save your WhatsApp preference.',
    icon: WhatsappLogoIcon,
  },
  {
    key: 'sms',
    label: 'SMS',
    hint: 'Save your SMS preference.',
    icon: ChatTextIcon,
  },
]

const TOPICS = [
  {
    key: 'quotations',
    label: 'Quotations and approvals',
    hint: 'When something is waiting for your decision.',
  },
  {
    key: 'visits',
    label: 'Visits and service updates',
    hint: 'Planned visits, reschedules and job progress.',
  },
  {
    key: 'payments',
    label: 'Invoices and payment reminders',
    hint: 'New invoices and overdue reminders.',
  },
]

function formatDate(value) {
  if (!value) return 'Not recorded'

  const parsed = new Date(value)

  if (Number.isNaN(parsed.getTime())) return 'Not recorded'

  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Riyadh',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(parsed)
}

// ---------- validation (each returns '' when the value is fine) ----------

const phoneError =
  'Enter a valid phone number, for example +966 50 000 0000.'

function checkPhone(value) {
  const digits = value.replace(/\D/g, '')

  return !/^\+?[\d\s\-()]+$/.test(value.trim()) ||
    digits.length < 7 ||
    digits.length > 15
    ? phoneError
    : ''
}

const validators = {
  name: value =>
    value.trim().length < 2 ? 'Enter the company name.' : '',
  billing_address: value =>
    value.trim().length < 5 ? 'Enter the full billing address.' : '',
  tax_number: value =>
    value.trim() && !/^[A-Za-z0-9-]{5,20}$/.test(value.trim())
      ? 'Use 5 to 20 letters, numbers or dashes.'
      : '',
  full_name: value =>
    value.trim().length < 2 ? 'Enter the contact name.' : '',
  phone: checkPhone,
  site_name: value =>
    value.trim().length < 2 ? 'Enter a name for this site.' : '',
  address: value =>
    value.trim().length < 5 ? 'Enter the site address.' : '',
  optional_phone: value => (value.trim() ? checkPhone(value) : ''),
}

// ---------- small shared pieces ----------

function useSaving() {
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')

  async function run(task) {
    if (busy) return false

    setBusy(true)
    setFailure('')

    try {
      await task()
      return true
    } catch (error) {
      setFailure(
        error instanceof Error && error.message
          ? error.message
          : 'Could not save. Please try again.'
      )
      return false
    } finally {
      setBusy(false)
    }
  }

  return { busy, failure, run, clear: () => setFailure('') }
}

function Field({ id, field, value, error, disabled, onChange }) {
  const messageId = `${id}-msg`

  const common = {
    id,
    name: field.name,
    value,
    disabled,
    'aria-invalid': Boolean(error),
    'aria-describedby': messageId,
    onChange: event => onChange(field.name, event.target.value),
  }

  return (
    <div className="ac-field">
      <label htmlFor={id}>
        {field.label}
        {field.optional && <span> (optional)</span>}
      </label>

      {field.multiline ? (
        <textarea rows={3} maxLength={300} {...common} />
      ) : (
        <input
          type={field.type || 'text'}
          maxLength={120}
          autoComplete="off"
          {...common}
        />
      )}

      <p
        id={messageId}
        className={error ? 'ac-error' : 'ac-hint'}
        role={error ? 'alert' : undefined}
      >
        {error || field.hint || ''}
      </p>
    </div>
  )
}

function Modal({
  title,
  intro,
  submitLabel,
  busy,
  failure,
  done,
  onSubmit,
  onClose,
  children,
}) {
  const dialogRef = useRef(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = dialogRef.current

    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  function close() {
    if (!busy) dialogRef.current?.close()
  }

  return (
    <dialog
      ref={dialogRef}
      className="sv-dialog ac-dialog"
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={event => {
        if (busy) event.preventDefault()
      }}
      onClick={event => {
        if (event.target === event.currentTarget) close()
      }}
    >
      <div className="sv-dialog-header">
        <div>
          <h2 id={titleId}>{title}</h2>
          {intro && <p>{intro}</p>}
        </div>

        <button
          className="sv-close"
          type="button"
          aria-label="Close"
          disabled={busy}
          onClick={close}
        >
          <XIcon size={20} aria-hidden="true" />
        </button>
      </div>

      {done ? (
        <div className="sv-dialog-done" role="status">
          <CheckCircleIcon size={44} weight="fill" aria-hidden="true" />
          <h3>{done.title}</h3>
          <p>{done.text}</p>
          <button className="sv-primary" type="button" onClick={close}>
            Done
          </button>
        </div>
      ) : (
        <form noValidate onSubmit={onSubmit} aria-busy={busy}>
          <div className="sv-dialog-scroll ac-dialog-scroll">
            {children}

            {failure && (
              <p className="ac-error ac-error--box" role="alert">
                {failure}
              </p>
            )}
          </div>

          <div className="sv-dialog-footer">
            <button
              className="sv-secondary"
              type="button"
              disabled={busy}
              onClick={close}
            >
              Cancel
            </button>

            <button className="sv-primary" type="submit" disabled={busy}>
              {busy ? 'Saving…' : submitLabel}
            </button>
          </div>
        </form>
      )}
    </dialog>
  )
}

// ---------- click-to-edit row (profile) ----------

function EditableRow({
  label,
  value,
  hint,
  type = 'text',
  multiline = false,
  optional = false,
  readOnly = false,
  validate,
  onSave,
}) {
  const id = useId()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const saving = useSaving()
  const inputRef = useRef(null)
  const editRef = useRef(null)
  const timer = useRef(0)

  useEffect(() => () => clearTimeout(timer.current), [])

  useEffect(() => {
    if (editing) inputRef.current?.focus()
  }, [editing])

  function start() {
    setDraft(value || '')
    setError('')
    saving.clear()
    setSaved(false)
    setEditing(true)
  }

  function stop() {
    setEditing(false)
    requestAnimationFrame(() => editRef.current?.focus())
  }

  async function submit(event) {
    event.preventDefault()

    const message = validate?.(draft) || ''

    if (message) {
      setError(message)
      inputRef.current?.focus()
      return
    }

    const ok = await saving.run(() => onSave(draft.trim()))

    if (ok) {
      setSaved(true)
      timer.current = setTimeout(() => setSaved(false), 3500)
      stop()
    }
  }

  const describedBy = `${id}-msg`

  return (
    <div className={`ac-row${editing ? ' is-editing' : ''}`}>
      <label className="ac-row-label" htmlFor={editing ? id : undefined}>
        {label}
        {optional && <span> (optional)</span>}
      </label>

      {editing ? (
        <form
          className="ac-row-form"
          noValidate
          aria-busy={saving.busy}
          onSubmit={submit}
          onKeyDown={event => {
            if (event.key === 'Escape' && !saving.busy) {
              event.stopPropagation()
              stop()
            }
          }}
        >
          {multiline ? (
            <textarea
              id={id}
              ref={inputRef}
              rows={3}
              maxLength={300}
              value={draft}
              disabled={saving.busy}
              aria-invalid={Boolean(error)}
              aria-describedby={describedBy}
              onChange={event => {
                setDraft(event.target.value)
                setError('')
              }}
            />
          ) : (
            <input
              id={id}
              ref={inputRef}
              type={type}
              maxLength={120}
              autoComplete="off"
              value={draft}
              disabled={saving.busy}
              aria-invalid={Boolean(error)}
              aria-describedby={describedBy}
              onChange={event => {
                setDraft(event.target.value)
                setError('')
              }}
            />
          )}

          <p
            id={describedBy}
            className={error || saving.failure ? 'ac-error' : 'ac-hint'}
            role={error || saving.failure ? 'alert' : undefined}
          >
            {error || saving.failure || hint || ''}
          </p>

          <div className="ac-row-actions">
            <button
              className="sv-primary ac-small"
              type="submit"
              disabled={saving.busy}
            >
              {saving.busy ? 'Saving…' : 'Save'}
            </button>

            <button
              className="sv-secondary ac-small"
              type="button"
              disabled={saving.busy}
              onClick={stop}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className="ac-row-value">
            <span>{value || 'Not recorded'}</span>

            {hint && readOnly && <small>{hint}</small>}

            <span className="ac-saved" role="status" aria-live="polite">
              {saved && (
                <>
                  <CheckCircleIcon size={15} weight="fill" aria-hidden="true" />
                  Saved
                </>
              )}
            </span>
          </div>

          {readOnly ? (
            <span className="ac-locked">
              <LockSimpleIcon size={15} aria-hidden="true" />
              Locked
            </span>
          ) : (
            <button
              ref={editRef}
              className="ac-edit"
              type="button"
              aria-label={`Edit ${label.toLowerCase()}`}
              onClick={start}
            >
              <PencilSimpleIcon size={16} aria-hidden="true" />
              Edit
            </button>
          )}
        </>
      )}
    </div>
  )
}

function PanelHead({ title, intro, children }) {
  return (
    <header className="ac-panel-head">
      <div>
        <h2>{title}</h2>
        <p>{intro}</p>
      </div>

      {children}
    </header>
  )
}

function ProfilePanel({ account, onSaveCompany, onSaveContact }) {
  const { company, contact, region } = account

  return (
    <>
      <PanelHead
        title="Profile"
        intro="Click Edit next to anything you want to change. Each change is saved on its own."
      />

      <section className="ac-group" aria-labelledby="ac-company-title">
        <h3 id="ac-company-title">
          <BuildingsIcon size={18} aria-hidden="true" />
          Company
        </h3>

        <EditableRow
          label="Company name"
          value={company.name}
          validate={validators.name}
          onSave={value => onSaveCompany({ name: value })}
        />

        <EditableRow
          label="Registration number"
          value={company.registration_number}
          optional
          validate={value => value.trim().length > 80 ? 'Use at most 80 characters.' : ''}
          onSave={registration_number => onSaveCompany({ registration_number })}
        />

        <EditableRow
          label="Billing address"
          value={company.billing_address}
          multiline
          hint="Printed on your invoices."
          validate={validators.billing_address}
          onSave={value => onSaveCompany({ billing_address: value })}
        />

        <EditableRow
          label="Tax / VAT number"
          value={company.tax_number}
          optional
          hint="Printed on your invoices when you add it."
          validate={validators.tax_number}
          onSave={value => onSaveCompany({ tax_number: value })}
        />

        <EditableRow
          label="Region"
          value={region ? [region.name, region.currency].join(' · ') : 'Unassigned'}
          readOnly
          hint="Contact our team to change your registered region."
        />
      </section>

      <section className="ac-group" aria-labelledby="ac-contact-title">
        <h3 id="ac-contact-title">
          <UserIcon size={18} aria-hidden="true" />
          Contact person
        </h3>

        <EditableRow
          label="Name"
          value={contact.full_name}
          validate={validators.full_name}
          onSave={value => onSaveContact({ full_name: value })}
        />

        <EditableRow
          label="Email"
          value={contact.email}
          readOnly
          hint="This is the email you sign in with. Contact support to change it."
        />

        <EditableRow
          label="Phone"
          value={contact.phone}
          type="tel"
          hint="Your main contact number."
          validate={validators.phone}
          onSave={value => onSaveContact({ phone: value })}
        />
      </section>
    </>
  )
}

// ---------- sites ----------

function SiteDialog({ site, onSave, onClose }) {
  const idBase = useId()
  const adding = !site
  const saving = useSaving()
  const [done, setDone] = useState(false)
  const [errors, setErrors] = useState({})
  const [values, setValues] = useState({
    name: site?.name || '',
    kind: site?.kind || 'warehouse',
    address: site?.address || '',
    contact_name: site?.contact_name || '',
    contact_phone: site?.contact_phone || '',
  })

  function change(name, value) {
    setValues(old => ({ ...old, [name]: value }))
    setErrors(old => ({ ...old, [name]: '' }))
  }

  async function submit(event) {
    event.preventDefault()

    const next = {}

    const checks = {
      name: validators.site_name(values.name),
      address: validators.address(values.address),
      contact_phone: validators.optional_phone(values.contact_phone),
    }

    Object.entries(checks).forEach(([key, message]) => {
      if (message) next[key] = message
    })

    setErrors(next)

    const first = ['name', 'address', 'contact_phone'].find(key => next[key])

    if (first) {
      document.getElementById(`${idBase}-${first}`)?.focus()
      return
    }

    const payload = {
      name: values.name.trim(),
      kind: values.kind,
      address: values.address.trim(),
      contact_name: values.contact_name.trim(),
      contact_phone: values.contact_phone.trim(),
    }

    const ok = await saving.run(() => onSave(payload, site?.id ?? null))

    if (ok) setDone(true)
  }

  return (
    <Modal
      title={adding ? 'Add a site' : 'Edit site'}
      intro={
        adding
          ? 'A site is one of your warehouses, branches or sub-companies.'
          : 'Update the details of this site.'
      }
      submitLabel={adding ? 'Add site' : 'Save site'}
      busy={saving.busy}
      failure={saving.failure}
      done={
        done
          ? {
              title: adding ? 'Site added' : 'Site updated',
              text: adding
                ? 'You can now request services for equipment at this site.'
                : 'Your changes are saved.',
            }
          : null
      }
      onSubmit={submit}
      onClose={onClose}
    >
      <Field
        id={`${idBase}-name`}
        field={{ name: 'name', label: 'Site name' }}
        value={values.name}
        error={errors.name}
        disabled={saving.busy}
        onChange={change}
      />

      <div className="ac-field">
        <label htmlFor={`${idBase}-kind`}>Type of site</label>

        <select
          id={`${idBase}-kind`}
          value={values.kind}
          disabled={saving.busy}
          aria-describedby={`${idBase}-kind-msg`}
          onChange={event => change('kind', event.target.value)}
        >
          {Object.entries(SITE_KINDS).map(([value, item]) => (
            <option key={value} value={value}>
              {item.label}
            </option>
          ))}
        </select>

        <p id={`${idBase}-kind-msg`} className="ac-hint">
          Helps our technicians know where they are going.
        </p>
      </div>

      <Field
        id={`${idBase}-address`}
        field={{ name: 'address', label: 'Site address', multiline: true }}
        value={values.address}
        error={errors.address}
        disabled={saving.busy}
        onChange={change}
      />

      <Field
        id={`${idBase}-contact_name`}
        field={{
          name: 'contact_name',
          label: 'Person on site',
          optional: true,
          hint: 'Who our technician should ask for.',
        }}
        value={values.contact_name}
        disabled={saving.busy}
        onChange={change}
      />

      <Field
        id={`${idBase}-contact_phone`}
        field={{
          name: 'contact_phone',
          label: 'Phone on site',
          type: 'tel',
          optional: true,
        }}
        value={values.contact_phone}
        error={errors.contact_phone}
        disabled={saving.busy}
        onChange={change}
      />
    </Modal>
  )
}

function SitesPanel({ sites, region, onAdd, onEdit }) {
  return (
    <>
      <PanelHead
        title="Sites"
        intro="Choose a site when requesting service. Contact us to change your registered region."
      >
        <span className="ac-region-pill">
          <GlobeHemisphereWestIcon size={15} aria-hidden="true" />
          {region?.name || 'No region assigned'}
        </span>
      </PanelHead>

      <ul className="ac-sites">
        {sites.map(site => {
          const kind = SITE_KINDS[site.kind] || SITE_KINDS.other
          const KindIcon = kind.icon

          return (
            <li className="ac-site" key={site.id}>
              <div className="ac-site-top">
                <span className="ac-site-icon">
                  <KindIcon size={24} aria-hidden="true" />
                </span>

                <span className="ac-kind">{kind.label}</span>

                <button
                  className="ac-icon-button"
                  type="button"
                  aria-label={`Edit ${site.name}`}
                  onClick={() => onEdit(site)}
                >
                  <PencilSimpleIcon size={18} aria-hidden="true" />
                </button>
              </div>

              <h3>{site.name}</h3>
              <p className="ac-site-address">
                <MapPinIcon size={15} aria-hidden="true" />
                {site.address || 'No address recorded'}
              </p>

              <p className="ac-site-person">
                <PhoneIcon size={15} aria-hidden="true" />
                {site.contact_name || site.contact_phone
                  ? [site.contact_name, site.contact_phone]
                      .filter(Boolean)
                      .join(' · ')
                  : 'No person on site added'}
              </p>

              <p className="ac-site-count">
                <TruckIcon size={15} aria-hidden="true" />
                {site.equipment_count === 1
                  ? '1 machine'
                  : `${site.equipment_count} machines`}
              </p>
            </li>
          )
        })}

        <li className="ac-site-add">
          <button type="button" disabled={!region} onClick={onAdd}>
            <span>
              <PlusIcon size={22} aria-hidden="true" />
            </span>
            <strong>Add a site</strong>
            <small>{region ? 'Another warehouse, branch or sub-company' : 'Contact support to assign a region first.'}</small>
          </button>
        </li>
      </ul>
    </>
  )
}

// ---------- notification preferences ----------

function Switch({ id, icon: Icon, label, hint, checked, onChange }) {
  return (
    <label className="ac-switch" htmlFor={id}>
      {Icon && (
        <span className="ac-switch-icon">
          <Icon size={20} aria-hidden="true" />
        </span>
      )}

      <span className="ac-switch-text">
        <strong>{label}</strong>
        <small>{hint}</small>
      </span>

      <input
        id={id}
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={event => onChange(event.target.checked)}
      />
      <span className="ac-switch-track" aria-hidden="true">
        <span />
      </span>
    </label>
  )
}

function Approvers({ people, onSave }) {
  const base = useId()
  const [draft, setDraft] = useState(null)
  const saving = useSaving()
  const toggle = useSaving()
  const fields = [
    { name: 'name', label: 'Approver name' },
    { name: 'email', label: 'Approver email', type: 'email' },
    { name: 'designation', label: 'Designation', optional: true },
  ]
  function edit(person) {
    saving.clear()
    toggle.clear()
    setDraft(person)
  }
  async function submit(event) {
    event.preventDefault()
    const { name, email, designation, id } = draft
    const ok = await saving.run(() => onSave(id, {
      name: name.trim(), email: email.trim(), designation: designation.trim(),
    }))
    if (ok) setDraft(null)
  }
  return (
    <section className="ac-group" aria-label="Authorized approvers">
      <PanelHead title="Authorized approvers"
        intro="These people can sign for your company. Adding an approver does not create a portal login.">
        <button type="button" className="sv-primary" disabled={toggle.busy}
          onClick={() => edit({ name: '', email: '', designation: '' })}>
          <PlusIcon size={16} aria-hidden="true" /> Add approver
        </button>
      </PanelHead>
      {people.length === 0 && <p className="ac-hint">No additional approvers.</p>}
      {people.length > 0 && (
        <fieldset className="ac-switches ac-sharing-users" disabled={toggle.busy}>
          <legend>Authorized signers</legend>
          {people.map(person => (
            <div key={person.id} className="ac-sharing-user">
              <Switch id={base + '-approver-' + person.id}
                label={person.name + ' · ' + person.email}
                hint={[person.designation, person.is_active ? 'Active' : 'Inactive'].filter(Boolean).join(' · ')}
                checked={person.is_active}
                onChange={is_active => toggle.run(() => onSave(person.id, { is_active }))} />
              <button className="ac-edit" type="button" aria-label={'Edit approver ' + person.email}
                onClick={() => edit(person)}>Edit</button>
            </div>
          ))}
        </fieldset>
      )}
      {toggle.failure && <p className="ac-error" role="alert">{toggle.failure}</p>}
      {draft && (
        <Modal title={draft.id ? 'Edit approver' : 'Add approver'} submitLabel="Save approver"
          busy={saving.busy} failure={saving.failure} onSubmit={submit} onClose={() => setDraft(null)}>
          {fields.map(field => (
            <Field key={field.name} id={base + '-' + field.name} field={field}
              value={draft[field.name]} disabled={saving.busy}
              onChange={(key, value) => { saving.clear(); setDraft({ ...draft, [key]: value }) }} />
          ))}
        </Modal>
      )}
    </section>
  )
}

function AccountSharingPanel({ users, onSaveUser, onToggleUser }) {
  const idBase = useId()
  const [adding, setAdding] = useState(false)
  const [closing, setClosing] = useState(false)
  const [editingEmail, setEditingEmail] = useState(null)
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  // Email verification states
  const [email, setEmail] = useState('')
  const [showOtp, setShowOtp] = useState(false)
  const [otp, setOtp] = useState('')
  const [otpStatus, setOtpStatus] = useState('idle')

  const [challenge, setChallenge] = useState('')
  const [busy, setBusy] = useState(false)
  const target = users.find(user => user.email === editingEmail)
  const addRef = useRef(null)
  const editorFormRef = useRef(null)

  const emailIsValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  const emailVerified = otpStatus === 'verified'

  function resetVerification() {
    setChallenge('')
    setShowOtp(false)
    setOtp('')
    setOtpStatus('idle')
  }

  function handleEmailChange(value) {
    setEmail(value)
    resetVerification()
    setError('')
  }

  async function startEmailVerification() {
    if (!emailIsValid || busy) return
    setBusy(true)
    setError('')
    try {
      const result = await portalRequest('/customer/service-access/challenges/', {
        body: { email: email.trim(), ...(target && { service_user_id: target.id }) },
      })
      setChallenge(result.challenge)
      setShowOtp(true)
      setOtp('')
      setOtpStatus('idle')
    } catch (problem) {
      setError(problem.message)
    } finally {
      setBusy(false)
    }
  }

  async function handleOtpChange(value) {
    if (busy) return
    const digits = value.replace(/\D/g, '').slice(0, 4)
    setOtp(digits)
    setError('')
    setOtpStatus('idle')
    if (digits.length !== 4 || !challenge) return
    setBusy(true)
    setOtpStatus('verifying')
    try {
      await portalRequest('/customer/service-access/challenges/' + challenge + '/verify/', {
        body: { code: digits },
      })
      setOtpStatus('verified')
    } catch (problem) {
      setOtpStatus('error')
      setOtp('')
      setError(problem.status === 404 ? 'Please request a fresh verification code.' : problem.message)
    } finally {
      setBusy(false)
    }
  }

  async function addUser(event) {
    event.preventDefault()
    if (busy) return
    if (!emailVerified) {
      setError('Please verify the email address before continuing.')
      return
    }

    const form = event.currentTarget
    const values = Object.fromEntries(new FormData(form))

    setError('')
    setNotice('')

    try {
      setBusy(true)
      await onSaveUser(target?.id, { email: email.trim(), password: values.password, challenge })
      closeEditor()
      setNotice(editingEmail ? 'Service login updated.' : 'Service login created.')

    } catch (problem) {
      if (problem.status === 404) resetVerification()
      setError(problem.status === 404 ? 'Please verify the email again.' : problem.message)
    } finally {
      setBusy(false)
    }
  }

  function openEditor(emailToEdit = null) {
    editorFormRef.current?.reset()
    setClosing(false)
    setEditingEmail(emailToEdit)
    setEmail(emailToEdit ?? '')
    setShowPassword(false)
    setError('')
    setNotice('')
    resetVerification()
    setAdding(true)
  }

  function closeEditor() {
    editorFormRef.current?.reset()
    resetVerification()
    setAdding(false)
    setClosing(true)
    setShowPassword(false)
    setError('')
    addRef.current?.focus()
  }

  function finishClosingEditor(event) {
    if (!closing || event.target !== event.currentTarget ||
        event.propertyName !== 'grid-template-rows') return

    setClosing(false)
    setEditingEmail(null)
    setEmail('')
    resetVerification()
  }

  async function toggleUser(user, enabled) {
    if (busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await onToggleUser(user.id, { is_enabled: enabled })
      setNotice(user.email + (enabled ? ' enabled.' : ' disabled.'))
    } catch (problem) {
      setError(problem.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PanelHead
        title="Account sharing"
        intro="Give someone a separate login to request service for your company."
      >
        {onSaveUser && (
          <button
            ref={addRef}
            className="sv-primary"
            type="button"
            aria-expanded={adding}
            disabled={busy || adding} onClick={() => openEditor()}
          >
            <PlusIcon size={16} aria-hidden="true" />
            Add service user
          </button>
        )}
      </PanelHead>

      <p className="ac-hint">
        Service users can submit requests only. They cannot access your invoices, documents or account settings.
      </p>

      <div
        className="ac-sharing-form"
        data-open={adding}
        inert={!adding}
        onTransitionEnd={finishClosingEditor}
      >
        <div className="ac-sharing-form-clip">
          {(adding || closing) && (
            <form
              ref={editorFormRef}
              key={editingEmail ?? 'new'}
              className="ac-sharing-fields"
              onSubmit={addUser}
            >
          {/* Email field */}
          <div className="ac-field">
            <label htmlFor={`${idBase}-email`}>Login email</label>

            <div className="ac-sharing-email-row">
              <input
                id={`${idBase}-email`}
                name="email"
                type="email"
                autoComplete="off"
                value={email} readOnly={busy}
                onChange={event => handleEmailChange(event.target.value)}
                required
              />

              {emailIsValid && !emailVerified && (
                <button
                  className="sv-secondary ac-verify-button"
                  type="button"
                  onClick={startEmailVerification}
                  disabled={busy}
                >
                  {showOtp ? 'Resend code' : 'Verify email'}
                </button>
              )}

              {emailVerified && (
                <span className="ac-email-verified">
                  <CheckCircleIcon size={17} weight="fill" />
                  Verified
                </span>
              )}
            </div>

            <div
              className="ac-otp-reveal"
              data-open={showOtp && !emailVerified}
              inert={!showOtp || emailVerified}
            >
              <div className="ac-otp-clip">
                <div className="ac-field ac-otp-field">
                  <label htmlFor={`${idBase}-otp`}>Verification code</label>

                  <div className="ac-otp-row">
                    <input
                      id={`${idBase}-otp`}
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={4}
                      placeholder="0000"
                      value={otp}
                      readOnly={busy}
                      onChange={event => handleOtpChange(event.target.value)}
                      aria-invalid={otpStatus === 'error'}
                      aria-describedby={`${idBase}-otp-hint`}
                    />

                    <span className="ac-otp-loading" role="status">
                      {otpStatus === 'verifying' && (
                        <>
                          <span className="ac-otp-sr-only">Verifying code</span>
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <circle
                              cx="12"
                              cy="12"
                              r="9"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="3"
                              strokeLinecap="round"
                              strokeDasharray="42 16"
                            />
                          </svg>
                        </>
                      )}
                    </span>
                  </div>

                  <p id={`${idBase}-otp-hint`} className="ac-otp-hint">
                    Enter the four-digit code sent to this address. It expires in 10 minutes.
                  </p>
                </div>
              </div>
            </div>

            <span className="ac-otp-sr-only" role="status">
              {emailVerified ? 'Email verified. You can now set the password.' : ''}
            </span>
          </div>

          {/* Password field stays disabled until email verification */}
          <div className="ac-field">
            <label htmlFor={idBase + '-password'}>{editingEmail ? 'New password' : 'Initial password'}</label>

            <div className="ac-sharing-password">
              <input
                id={`${idBase}-password`}
                name="password"
                type={showPassword ? 'text' : 'password'}
                key={challenge + String(emailVerified)}
                minLength={8}
                maxLength={128}
                autoComplete="new-password"
                disabled={!emailVerified} readOnly={busy}
                required
              />

              {(editingEmail || emailVerified) && (
                <button
                  className="ac-sharing-password-toggle"
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword(current => !current)}
                >
                  {showPassword
                    ? <EyeSlashIcon size={18} aria-hidden="true" />
                    : <EyeIcon size={18} aria-hidden="true" />}
                </button>
              )}
            </div>

            <p className="ac-otp-hint">
              {emailVerified
                ? 'Use at least 8 characters.'
                : 'Verify the email to set a password.'}
            </p>
          </div>

          <div className="ac-form-actions">
            <button
              className="sv-secondary"
              type="button"
              disabled={busy} onClick={closeEditor}
            >
              Cancel
            </button>

            <button
              className="sv-primary"
              type="submit"
              disabled={!emailVerified || busy}
            >
              {editingEmail ? 'Save changes' : 'Create service login'}
            </button>
          </div>
            </form>
          )}
        </div>
      </div>

      {users.length === 0 ? (
        <p className="ac-hint">No service users added yet.</p>
      ) : (
        <fieldset className="ac-switches ac-sharing-users" disabled={busy || adding}>
          <legend>Service users</legend>

          {users.map((user, index) => (
            <div className="ac-sharing-user" key={user.email}>
              <Switch
                id={`${idBase}-access-${index}`}
                label={`Service access for ${user.email}`}
                hint={user.is_enabled ? 'Active · Can request service' : 'Disabled'}
                checked={user.is_enabled}
                onChange={enabled => toggleUser(user, enabled)}
              />

              <button
                className="ac-edit"
                type="button"
                aria-label={`Edit ${user.email}`}
                onClick={() => openEditor(user.email)}
              >
                <PencilSimpleIcon size={16} aria-hidden="true" />
                Edit
              </button>
            </div>
          ))}
        </fieldset>
      )}

      {error && <p className="sv-error" role="alert">{error}</p>}
      {notice && <p className="ac-saved" role="status">{notice}</p>}
    </>
  )
}

function PreferencesPanel({ preferences, onSave }) {
  const idBase = useId()
  const [draft, setDraft] = useState(preferences)
  const [saved, setSaved] = useState(false)
  const [problem, setProblem] = useState('')
  const saving = useSaving()
  const timer = useRef(0)

  useEffect(() => () => clearTimeout(timer.current), [])

  const dirty = JSON.stringify(draft) !== JSON.stringify(preferences)

  function toggle(group, key, value) {
    setSaved(false)
    setProblem('')
    saving.clear()
    setDraft(old => ({ ...old, [group]: { ...old[group], [key]: value } }))
  }

  async function save() {
    if (!Object.values(draft.channels).some(Boolean)) {
      setProblem('Keep at least one way to reach you switched on.')
      return
    }

    const ok = await saving.run(() => onSave(draft))

    if (ok) {
      setSaved(true)
      timer.current = setTimeout(() => setSaved(false), 3500)
    }
  }

  return (
    <>
      <PanelHead
        title="Contact preferences"
        intro="Choose contact preferences and email reminder topics."
      />

      <div className="ac-prefs">
        <fieldset className="ac-switches">
          <legend>Ways to reach you</legend>
          {CHANNELS.map(item => (
            <Switch
              key={item.key}
              id={`${idBase}-${item.key}`}
              icon={item.icon}
              label={item.label}
              hint={item.hint}
              checked={draft.channels[item.key]}
              onChange={value => toggle('channels', item.key, value)}
            />
          ))}
        </fieldset>

        <fieldset className="ac-switches">
          <legend>What to tell you about</legend>
          {TOPICS.map(item => (
            <Switch
              key={item.key}
              id={`${idBase}-${item.key}`}
              label={item.label}
              hint={item.hint}
              checked={draft.topics[item.key]}
              onChange={value => toggle('topics', item.key, value)}
            />
          ))}
        </fieldset>
      </div>

      <p className="ac-hint">
        WhatsApp and SMS preferences are saved for future use. Quotation and report approval emails
        are handled separately from optional reminders.
      </p>

      {(problem || saving.failure) && (
        <p className="ac-error ac-error--box" role="alert">
          {problem || saving.failure}
        </p>
      )}

      <div className="ac-form-actions">
        <p className="ac-saved" role="status" aria-live="polite">
          {saved && (
            <>
              <CheckCircleIcon size={16} weight="fill" aria-hidden="true" />
              Preferences saved
            </>
          )}
        </p>

        <button
          className="sv-primary"
          type="button"
          disabled={!dirty || saving.busy}
          onClick={save}
        >
          {saving.busy ? 'Saving…' : 'Save preferences'}
        </button>
      </div>
    </>
  )
}

// ---------- password and sign out ----------

function PasswordDialog({ onSave, onClose }) {
  const idBase = useId()
  const saving = useSaving()
  const [done, setDone] = useState(false)
  const [show, setShow] = useState(false)
  const [errors, setErrors] = useState({})
  const [values, setValues] = useState({
    current: '',
    next: '',
    confirm: '',
  })

  function change(name, value) {
    setValues(old => ({ ...old, [name]: value }))
    setErrors(old => ({ ...old, [name]: '' }))
  }

  async function submit(event) {
    event.preventDefault()

    const next = {}

    if (!values.current) next.current = 'Enter your current password.'

    if (values.next.length < 8) {
      next.next = 'Use at least 8 characters.'
    } else if (values.next === values.current) {
      next.next = 'Choose a password you have not used here.'
    }

    if (values.confirm !== values.next) {
      next.confirm = 'The two passwords do not match.'
    }

    setErrors(next)

    const first = ['current', 'next', 'confirm'].find(key => next[key])

    if (first) {
      document.getElementById(`${idBase}-${first}`)?.focus()
      return
    }

    const ok = await saving.run(() =>
      onSave({
        current_password: values.current,
        new_password: values.next,
      })
    )

    if (ok) setDone(true)
  }

  const fields = [
    { name: 'current', label: 'Current password', auto: 'current-password' },
    {
      name: 'next',
      label: 'New password',
      auto: 'new-password',
      hint: 'At least 8 characters.',
    },
    { name: 'confirm', label: 'Repeat new password', auto: 'new-password' },
  ]

  return (
    <Modal
      title="Change password"
      intro="After saving, sign in again with your new password."
      submitLabel="Change password"
      busy={saving.busy}
      failure={saving.failure}
      done={
        done
          ? {
              title: 'Password changed',
              text: 'Use your new password the next time you sign in.',
            }
          : null
      }
      onSubmit={submit}
      onClose={onClose}
    >
      {fields.map(field => {
        const id = `${idBase}-${field.name}`
        const error = errors[field.name]

        return (
          <div className="ac-field" key={field.name}>
            <label htmlFor={id}>{field.label}</label>

            <input
              id={id}
              type={show ? 'text' : 'password'}
              autoComplete={field.auto}
              value={values[field.name]}
              disabled={saving.busy}
              aria-invalid={Boolean(error)}
              aria-describedby={`${id}-msg`}
              onChange={event => change(field.name, event.target.value)}
            />

            <p
              id={`${id}-msg`}
              className={error ? 'ac-error' : 'ac-hint'}
              role={error ? 'alert' : undefined}
            >
              {error || field.hint || ''}
            </p>
          </div>
        )
      })}

      <button
        className="ac-reveal"
        type="button"
        aria-pressed={show}
        onClick={() => setShow(value => !value)}
      >
        {show ? (
          <EyeSlashIcon size={16} aria-hidden="true" />
        ) : (
          <EyeIcon size={16} aria-hidden="true" />
        )}
        {show ? 'Hide passwords' : 'Show passwords'}
      </button>
    </Modal>
  )
}

function SecurityPanel({ changedAt, onChangePassword, onSignOut }) {
  const [signingOut, setSigningOut] = useState(false)
  const [error, setError] = useState('')

  async function signOut() {
    if (!onSignOut || signingOut) return

    setSigningOut(true)
    setError('')

    try {
      await onSignOut()
    } catch {
      setError('Could not sign you out. Please try again.')
    } finally {
      setSigningOut(false)
    }
  }

  return (
    <>
      <PanelHead
        title="Security"
        intro="Keep your account safe and end your session when you are done."
      />

      <ul className="ac-actions">
        <li>
          <span className="ac-action-icon">
            <LockKeyIcon size={22} aria-hidden="true" />
          </span>

          <div>
            <strong>Password</strong>
            <span>
              {changedAt
                ? `Last changed ${formatDate(changedAt)}`
                : 'Change it any time.'}
            </span>
          </div>

          <button className="ac-edit" type="button" onClick={onChangePassword}>
            <PencilSimpleIcon size={16} aria-hidden="true" />
            Change
          </button>
        </li>

        <li>
          <span className="ac-action-icon">
            <SignOutIcon size={22} aria-hidden="true" />
          </span>

          <div>
            <strong>Sign out</strong>
            <span>End your session on this device.</span>
          </div>

          <button
            className="ac-edit"
            type="button"
            disabled={!onSignOut || signingOut}
            title={!onSignOut ? 'Sign out is not connected yet.' : undefined}
            onClick={signOut}
          >
            {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </li>
      </ul>

      {error && (
        <p className="ac-error ac-error--box" role="alert">
          {error}
        </p>
      )}
    </>
  )
}

// ---------- page ----------

function updateList(setRows, saved) {
  setRows(rows => rows.some(row => row.id === saved.id)
    ? rows.map(row => row.id === saved.id ? saved : row)
    : [...rows, saved])
}

// Only repeat a failed network read. Never replay a save or an HTTP error.
async function readSection(path, label, active) {
  for (let attempt = 0; active(); attempt++) {
    try {
      const result = await portalRequest(path)
      if (!result) throw new Error('Missing response')
      return result
    } catch (error) {
      if (error instanceof TypeError && attempt === 0 && active()) {
        await new Promise(resolve => setTimeout(resolve, 350))
        continue
      }
      const status = error.status ? ' (HTTP ' + error.status + ')' : ''
      throw new Error('Could not load ' + label + status + '.', { cause: error })
    }
  }
}

async function loadProfile(active) {
  const result = await readSection('/customer/account/', 'your account', active)
  if (!active()) return
  const profile = await readSection('/customer/profile/', 'company details', active)
  if (!active()) return
  const { account } = result
  return { ...account, company: { ...account.company, registration_number: profile.registration_number } }
}

const loadUsers = active => readSection('/customer/service-access/', 'service users', active)
const loadApprovers = active => readSection('/customer/approvers/', 'authorized approvers', active)

function useAccountRead(load, enabled = true) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!enabled) return
    let active = true
    // Skip an effect that React has already cleaned up during development.
    Promise.resolve().then(async () => {
      if (!active) return
      try {
        const result = await load(() => active)
        if (active) setData(result)
      } catch (problem) {
        if (active) setError(problem.message)
      }
    })
    return () => { active = false }
  }, [load, attempt, enabled])
  function retry() {
    setError('')
    setAttempt(n => n + 1)
  }
  return { data, setData, error, retry }
}

function SharingSettings({ users, signers }) {

  async function saveServiceUser(id, body) {
    const saved = await portalRequest('/customer/service-access/' + (id ? id + '/' : ''), {
      method: id ? 'PATCH' : 'POST', body,
    })
    updateList(users.setData, saved)
  }

  async function saveApprover(id, body) {
    const saved = await portalRequest('/customer/approvers/' + (id ? id + '/' : ''), {
      method: id ? 'PATCH' : 'POST', body,
    })
    updateList(signers.setData, saved)
  }

  return (
    <>
      {users.data ? (
        <AccountSharingPanel users={users.data} onSaveUser={saveServiceUser}
          onToggleUser={saveServiceUser} />
      ) : <SharingStatus state={users} label="service users" />}
      {signers.data ? (
        <Approvers people={signers.data} onSave={saveApprover} />
      ) : <SharingStatus state={signers} label="authorized approvers" />}
    </>
  )
}

function SharingStatus({ state, label }) {
  if (!state.error) return (
    <section className="ac-sharing-loading" role="status">
      <PanelHead title={label === 'service users' ? 'Account sharing' : 'Authorized approvers'} />
      <p className="ac-hint">Loading {label}…</p>
    </section>
  )
  return (
    <div className="sv-message" role="alert">
      {state.error}{' '}
      <button type="button" className="sv-secondary" onClick={state.retry}>Retry</button>
    </div>
  )
}

export default function AccountPage({ onSignOut }) {
  const idBase = useId()
  const { theme = 'light' } = useOutletContext() ?? {}
  const { data: account, setData: setAccount, error, retry } = useAccountRead(loadProfile)
  const loading = !account && !error
  // Start both independent reads before the tab is clicked; retain their
  // results while switching sections instead of remounting loading panels.
  const users = useAccountRead(loadUsers, Boolean(account))
  const signers = useAccountRead(loadApprovers, Boolean(account))

  const [searchParams] = useSearchParams()
  const [section, setSection] = useState(() =>
    SECTIONS.find(item => item.id === searchParams.get('section'))?.id || 'profile',
  )
  const [siteDialog, setSiteDialog] = useState(null)
  const [passwordOpen, setPasswordOpen] = useState(false)
  const tabListRef = useRef(null)
  const paneRef = useRef(null)
  const sectionChanged = useRef(false)
  const tabRefs = useRef({})

  const ready = Boolean(account)
  useLayoutEffect(() => {
    const track = tabListRef.current
    const selected = tabRefs.current[section]
    if (!track || !selected) return

    function positionHighlight() {
      track.style.setProperty('--ac-highlight-x', `${selected.offsetLeft}px`)
      track.style.setProperty('--ac-highlight-y', `${selected.offsetTop}px`)
      track.style.setProperty('--ac-highlight-width', `${selected.offsetWidth}px`)
      track.style.setProperty('--ac-highlight-height', `${selected.offsetHeight}px`)
      track.dataset.highlight = 'ready'
    }

    positionHighlight()

    const observer = new ResizeObserver(positionHighlight)
    observer.observe(track)
    Object.values(tabRefs.current).forEach(tab => {
      if (tab) observer.observe(tab)
    })
    return () => observer.disconnect()
  }, [ready, section])

  async function saveCompany(values) {
    const saved = await portalRequest('/customer/profile/', { method: 'PATCH', body: values })
    const field = Object.keys(values)[0]
    if (field === 'name') updateCompanyName(account.contact.email, saved.name)
    setAccount(old => ({ ...old, company: { ...old.company, [field]: saved[field] } }))
  }

  async function saveContact(values) {
    const field = Object.keys(values)[0]
    const key = field === 'full_name' ? 'contact_name' : 'contact_phone'
    const saved = await portalRequest('/customer/profile/', { method: 'PATCH', body: { [key]: values[field] } })
    setAccount(old => ({ ...old, contact: { ...old.contact, [field]: saved[key] } }))
    if (field === 'full_name') updateContactName(account.contact.email, saved.contact_name)
  }

  async function savePreferences(body) {
    const preferences = await portalRequest('/customer/account/preferences/', { method: 'PUT', body })
    setAccount(old => ({ ...old, preferences }))
  }

  async function saveSite(body, id) {
    const saved = await portalRequest('/customer/sites/' + (id ? id + '/' : ''), {
      method: id ? 'PATCH' : 'POST', body,
    })
    setAccount(old => ({ ...old, sites: id
      ? old.sites.map(site => site.id === id ? { ...site, ...saved } : site)
      : [...old.sites, { equipment_count: 0, ...saved }] }))
  }

  useLayoutEffect(() => {
    if (!sectionChanged.current) return
    sectionChanged.current = false
    const pane = paneRef.current
    if (!pane) return

    const headerHeight = document.querySelector('.portal-topbar')?.offsetHeight ?? 0
    const visibleTop = headerHeight + 16
    const paneTop = pane.getBoundingClientRect().top
    // If the old tab was scrolled deep into its content, show the new tab
    // from its beginning. Avoid reserving artificial height after the panel.
    if (paneTop < visibleTop) {
      window.scrollTo({
        top: Math.max(0, window.scrollY + paneTop - visibleTop),
        left: 0,
        behavior: 'instant',
      })
    }
  }, [section])

  function selectSection(next) {
    if (next === section) return
    sectionChanged.current = true
    setSection(next)
  }

  function moveTab(event, index) {
    const last = SECTIONS.length - 1
    const keys = {
      ArrowDown: index === last ? 0 : index + 1,
      ArrowRight: index === last ? 0 : index + 1,
      ArrowUp: index === 0 ? last : index - 1,
      ArrowLeft: index === 0 ? last : index - 1,
      Home: 0,
      End: last,
    }

    if (!(event.key in keys)) return

    event.preventDefault()

    const next = SECTIONS[keys[event.key]].id

    selectSection(next)
    tabRefs.current[next]?.focus({ preventScroll: true })
  }

  const company = account?.company
  const status = STATUSES[account?.status] || STATUSES.active

  const stats = account
    ? [
        { label: 'Sites', value: account.sites.length, icon: MapPinIcon },
        {
          label: 'Machines',
          value: account.summary.equipment_count,
          icon: TruckIcon,
          to: '/equipment',
        },
        {
          label: 'Open service jobs',
          value: account.summary.open_jobs,
          icon: WrenchIcon,
          to: '/services',
        },
        {
          label: 'Open invoices',
          value: account.summary.open_invoices,
          icon: ReceiptIcon,
          to: '/billing',
        },
      ]
    : []

  return (
    <div className="sv-page ac-page" data-theme={theme}>
      <div className="sv-main">
        <main
          className="sv-content"
          id="account-content"
          tabIndex={-1}
          aria-busy={loading}
        >
          {loading && (
            <div className="sv-message" role="status">
              Loading your account…
            </div>
          )}

          {error && (
            <div className="sv-message" role="alert">
              {error} <button type="button" className="sv-secondary" onClick={retry}>Retry</button>
            </div>
          )}

          {ready && (
            <>

              <section className="ac-profile" aria-label="Account overview">
                <div className="ac-cover" aria-hidden="true">
                  <span className="ac-cover-label">Customer account</span>

                  <span className="ac-cover-region">
                    <GlobeHemisphereWestIcon size={16} />
                    {account.region ? account.region.name + ' · ' + account.region.currency : 'Region unassigned'}
                  </span>
                </div>

                <div className="ac-identity">
                  <div className="ac-avatar-ring">
                    <CompanyAvatar name={company.name} size="lg" />
                  </div>

                  <div className="ac-identity-text">
                    <h1>{company.name}</h1>
                    <p>
                      {account.contact.full_name} · {account.contact.email}
                    </p>

                    <div className="ac-badges">
                      <span className={`sv-badge sv-badge--${status.tone}`}>
                        {status.label}
                      </span>

                      <span className="ac-chip">
                        <IdentificationCardIcon size={14} aria-hidden="true" />
                        {account.customer_number}
                      </span>

                      <span className="ac-chip">
                        Customer since {formatDate(account.member_since)}
                      </span>
                    </div>
                  </div>
                </div>

                {account.status !== 'active' && (
                  <p className="ac-status-note" role="status">
                    <WarningCircleIcon size={20} aria-hidden="true" />
                    {account.status === 'pending_approval'
                      ? 'Your account is waiting for approval from our team. You can already update your details.'
                      : 'Your account is suspended. Please contact support.'}
                  </p>
                )}

                <ul className="ac-stats" aria-label="Account summary">
                  {stats.map(({ label, value, icon: Icon, to }) => {
                    const body = (
                      <>
                        <Icon size={20} aria-hidden="true" />
                        <span className="ac-stat-text">
                          <strong>{value}</strong>
                          <span>{label}</span>
                        </span>
                        <ArrowRightIcon
                          className="ac-stat-arrow"
                          size={16}
                          aria-hidden="true"
                        />
                      </>
                    )

                    return (
                      <li key={label}>
                        {to ? (
                          <Link className="ac-stat" to={to}>
                            {body}
                          </Link>
                        ) : (
                          <button
                            className="ac-stat"
                            type="button"
                            onClick={() => selectSection('sites')}
                          >
                            {body}
                          </button>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </section>

              <div className="ac-layout">
                <div
                  ref={tabListRef}
                  className="ac-tabs"
                  role="tablist"
                  aria-label="Account sections"
                  aria-orientation="vertical"
                >
                  {SECTIONS.map(({ id, label, icon: Icon }, index) => (
                    <button
                      key={id}
                      ref={node => {
                        tabRefs.current[id] = node
                      }}
                      id={`${idBase}-tab-${id}`}
                      className="ac-tab"
                      type="button"
                      role="tab"
                      aria-selected={section === id}
                      aria-controls={`${idBase}-panel-${id}`}
                      tabIndex={section === id ? 0 : -1}
                      onClick={() => selectSection(id)}
                      onKeyDown={event => moveTab(event, index)}
                    >
                      <Icon size={20} aria-hidden="true" />
                      <span>{label}</span>
                      {id === 'sites' && (
                        <span className="ac-tab-count">
                          {account.sites.length}
                        </span>
                      )}
                    </button>
                  ))}
                </div>

                <div className="ac-pane" ref={paneRef}>
                  {/* Keep inactive targets addressable without mounting their forms. */}
                  {SECTIONS.map(({ id }) => id !== section && (
                    <div
                      key={id}
                      hidden
                      role="tabpanel"
                      id={`${idBase}-panel-${id}`}
                      aria-labelledby={`${idBase}-tab-${id}`}
                    />
                  ))}
                  <div
                    key={section}
                    className="ac-panel"
                    id={`${idBase}-panel-${section}`}
                    role="tabpanel"
                    aria-labelledby={`${idBase}-tab-${section}`}
                    tabIndex={0}
                  >
                    {section === 'profile' && (
                      <ProfilePanel
                        account={account}
                        onSaveCompany={saveCompany}
                        onSaveContact={saveContact}
                      />
                    )}

                    {section === 'sites' && (
                      <SitesPanel
                        sites={account.sites}
                        region={account.region}
                        onAdd={() => setSiteDialog({ site: null })}
                        onEdit={site => setSiteDialog({ site })}
                      />
                    )}

                    {section === 'notifications' && (
                      <PreferencesPanel
                        preferences={account.preferences}
                        onSave={savePreferences}
                      />
                    )}

                    {section === 'sharing' && <SharingSettings users={users} signers={signers} />}

                    {section === 'security' && (
                      <SecurityPanel
                        changedAt={account.password_changed_at}
                        onChangePassword={() => setPasswordOpen(true)}
                        onSignOut={onSignOut}
                      />
                    )}
                  </div>
                  <p className="ac-footnote">
                    Need to change something you cannot edit here, such as your
                    login email or region?{' '}
                    <a href="mailto:info@alethijahath.com">Contact support</a>{' '}
                    and we will help.
                  </p>
                </div>
              </div>
            </>
          )}

          <div className="portal-page-footer-space" aria-hidden="true" />
        </main>

        {siteDialog && ready && (
          <SiteDialog
            key={siteDialog.site?.id ?? 'new'}
            site={siteDialog.site}
            onSave={saveSite}
            onClose={() => setSiteDialog(null)}
          />
        )}

        {passwordOpen && ready && (
          <PasswordDialog
            onSave={changePassword}
            onClose={() => setPasswordOpen(false)}
          />
        )}
      </div>
    </div>
  )
}
