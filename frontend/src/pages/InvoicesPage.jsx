import { useEffect, useRef, useState } from 'react'
import {
  ArrowRightIcon,
  CalendarBlankIcon,
  CaretDownIcon,
  CheckCircleIcon,
  CopyIcon,
  DownloadSimpleIcon,
  MagnifyingGlassIcon,
  MapPinIcon,
  ReceiptIcon,
  WalletIcon,
  WarningCircleIcon,
  XIcon,
} from '@phosphor-icons/react'

import { useOutletContext, useSearchParams } from 'react-router-dom'
import DateRangeFilter from '../components/DateRangeFilter'
import useServiceFilterGlide from '../components/useServiceFilterGlide'
import { inDateRange } from '../utils/dateRange'
import { portalRequest, downloadServiceDocument } from '../api/portalAuth'
// Shared page shell, summary cards, tabs, search, dialog and button styles.
import './ServicesPage.css'
import './InvoicesPage.css'
import { expectedChargeTotals } from './billingSummary.js'

const JOB_TYPES = { amc: 'AMC', service: 'Service', general: 'General' }

const METHODS = {
  cash: 'Cash',
  bank_transfer: 'Bank transfer',
  qr: 'QR transfer',
  other: 'Other',
}

const CATEGORIES = {
  service: 'Service',
  part: 'Part',
  labor: 'Labor',
  transport: 'Transport',
  other: 'Other',
}

const TABS = [
  { value: 'open', label: 'Open' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'paid', label: 'Paid / settled' },
  { value: 'payments', label: 'Payment history' },
  { value: 'all', label: 'All invoices' },
]

const toMinor = value => Math.round(Number(value || 0) * 100)

function formatMoney(value, currency) {
  const number = Number(value)

  if (!Number.isFinite(number)) return 'Not recorded'

  return new Intl.NumberFormat('en-SA', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(number)
}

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

function statusInfo(invoice) {
  if (invoice.status === 'void') return { label: 'Void', tone: 'muted' }

  if (invoice.payment_status === 'paid') {
    return { label: toMinor(invoice.amount_credited) ? 'Settled' : 'Paid', tone: 'green' }
  }

  if (invoice.payment_status === 'partially_paid') {
    return { label: 'Partially paid', tone: 'accent' }
  }

  return { label: 'Unpaid', tone: 'accent' }
}

const isOpen = invoice =>
  invoice.status === 'issued' && invoice.payment_status !== 'paid'

// Sums one field per currency, in minor units, so currencies never mix.
function sumByCurrency(invoices, pick) {
  const totals = new Map()

  invoices.forEach(invoice => {
    totals.set(
      invoice.currency,
      (totals.get(invoice.currency) || 0) + toMinor(pick(invoice))
    )
  })

  return Array.from(totals, ([currency, minor]) => ({ currency, minor })).sort(
    (a, b) => a.currency.localeCompare(b.currency)
  )
}

function moneyList(list) {
  return list.length
    ? list.map(item => formatMoney(item.minor / 100, item.currency)).join(' · ')
    : ''
}

function CopyButton({ text, label }) {
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch {
      // Clipboard access can be blocked; the text is still visible to copy.
    }
  }

  return (
    <button className="iv-copy" type="button" onClick={copy}>
      <CopyIcon size={15} aria-hidden="true" />
      <span aria-live="polite">{copied ? 'Copied' : label}</span>
    </button>
  )
}

function ActionButton({ children, available, onClick, title }) {
  return (
    <button
      className="sv-action"
      type="button"
      disabled={!available}
      title={!available ? title || 'This is unavailable.' : undefined}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

function SummaryValues({ list, fallback }) {
  if (!list.length) {
    return (
      <div className="iv-values">
        <strong style={{ '--len': fallback.length }}>{fallback}</strong>
      </div>
    )
  }

  return (
    <div className={`iv-values${list.length > 1 ? ' iv-values--multi' : ''}`}>
      {list.map(item => {
        const text = formatMoney(item.minor / 100, item.currency)
        return (
          <strong key={item.currency} style={{ '--len': text.length }}>
            {text}
          </strong>
        )
      })}
    </div>
  )
}

function InvoiceCard({ invoice, onOpen, onDownloadInvoice }) {
  const status = statusInfo(invoice)
  const paid = toMinor(invoice.amount_paid)
  const balance = toMinor(invoice.balance_due)
  const credited = toMinor(invoice.amount_credited)
  const settled = paid + credited
  const base = settled + balance
  const percent = base > 0 ? Math.min(100, Math.round((settled / base) * 100)) : 0

  const issued = invoice.status === 'issued'
  const open = isOpen(invoice)

const meterLabel = credited
    ? `${formatMoney(invoice.amount_credited, invoice.currency)} credited · ${formatMoney(invoice.balance_due, invoice.currency)} remaining`
    : open ? (paid ? 'Partially paid' : 'Nothing paid yet') : 'Fully paid'

  return (
    <article className={`sv-card iv-card${invoice.is_overdue ? ' iv-card--overdue' : ''}`}>
      <header className="sv-card-header">
        <div className="sv-card-title">
          <h2>{invoice.number}</h2>
          <p className="sv-card-meta">
            <span className="sv-card-meta-item">
              <ReceiptIcon size={15} aria-hidden="true" />
              Job {invoice.job.id} · {JOB_TYPES[invoice.job.job_type] || 'Job'}
            </span>
            <span className="sv-card-meta-item">
              <MapPinIcon size={15} aria-hidden="true" />
              {invoice.job.site.name} · {invoice.job.site.region.name}
            </span>
            <span className="sv-card-meta-item">
              <CalendarBlankIcon size={15} aria-hidden="true" />
              Issued {formatDate(invoice.issue_date)}
            </span>
          </p>
        </div>

        <div className="sv-card-badges">
          {invoice.is_partial_invoice && (
            <span className="sv-badge sv-badge--muted">Partial invoice</span>
          )}

          {invoice.is_overdue && (
            <span className="sv-badge sv-badge--alert">Overdue</span>
          )}

          <span className={`sv-badge sv-badge--${status.tone}`}>
            {status.label}
          </span>
        </div>
      </header>

      <p className="sv-description">{invoice.description}</p>

      <dl className="iv-amounts">
        <div>
          <dt>Total</dt>
          <dd>{formatMoney(invoice.total, invoice.currency)}</dd>
        </div>
        <div>
          <dt>Paid</dt>
          <dd>{formatMoney(invoice.amount_paid, invoice.currency)}</dd>
        </div>
        <div className="iv-amounts-remaining">
          <dt>Remaining</dt>
          <dd>{formatMoney(invoice.balance_due, invoice.currency)}</dd>
        </div>
        <div>
          <dt>Due date</dt>
          <dd className={invoice.is_overdue ? 'iv-late' : undefined}>
            {formatDate(invoice.due_date)}
          </dd>
        </div>
      </dl>

      {issued && (
        <div className="iv-meter-block">
          <div
            className="iv-meter"
            role="img"
            aria-label={`${percent}% of this invoice is settled`}
          >
            <span style={{ width: `${percent}%` }} />
          </div>
          <p>{meterLabel}</p>
        </div>
      )}

      {invoice.status === 'void' && invoice.void_reason && (
        <p className="sv-note">Void: {invoice.void_reason}</p>
      )}

      <div className="sv-record-actions">
        <button
          className="sv-action sv-action--solid"
          type="button"
          onClick={() => onOpen(invoice, false)}
        >
          View invoice
          <ArrowRightIcon size={16} aria-hidden="true" />
        </button>

        {open && (
          <button
            className="sv-action"
            type="button"
            onClick={() => onOpen(invoice, true)}
          >
            <WalletIcon size={16} aria-hidden="true" />
            How to pay
          </button>
        )}

        {invoice.pdf_available && (
          <ActionButton
            available={Boolean(onDownloadInvoice)}
            title="PDF download is unavailable."
            onClick={() => onDownloadInvoice?.(invoice)}
          >
            <DownloadSimpleIcon size={16} aria-hidden="true" />
            PDF
          </ActionButton>
        )}
      </div>
    </article>
  )
}

function Ledger({ rows, onOpen, onDownloadStatement }) {
  const totals = sumByCurrency(
    rows.map(row => ({ currency: row.invoice.currency, amount: row.amount })),
    item => item.amount
  )

  return (
    <section className="iv-ledger" aria-label="Payment history">
      <div className="iv-ledger-head">
        <div>
          <h2>Payment history</h2>
          <p>
            Confirmed payments matching your filters. The statement covers all issued invoices.
            {totals.length > 0 && <> Total shown: <strong>{moneyList(totals)}</strong></>}
          </p>
        </div>

        <ActionButton
          available={Boolean(onDownloadStatement)}

          onClick={() => onDownloadStatement?.()}
        >
          <DownloadSimpleIcon size={16} aria-hidden="true" />
          Statement of account
        </ActionButton>
      </div>

      {!rows.length ? (
        <div className="sv-message">
          <h2>No payments recorded yet</h2>
          <p>Payments appear here after our team confirms them.</p>
        </div>
      ) : (
        <div
          className="iv-table-scroll"
          role="region"
          aria-label="Payments"
          tabIndex={0}
        >
          <table className="iv-table">
            <thead>
              <tr>
                {['Date', 'Invoice', 'Method', 'Reference', 'Amount'].map(
                  label => (
                    <th key={label} scope="col">{label}</th>
                  )
                )}
              </tr>
            </thead>

            <tbody>
              {rows.map(row => (
                <tr key={row.id}>
                  <th scope="row">{formatDate(row.paid_at, true)}</th>
                  <td>
                    <button
                      className="iv-link"
                      type="button"
                      onClick={() => onOpen(row.invoice, false)}
                    >
                      {row.invoice.number}
                    </button>
                  </td>
                  <td>{METHODS[row.method] || 'Other'}</td>
                  <td>{row.transaction_reference || 'Not recorded'}</td>
                  <td className="iv-num">
                    {formatMoney(row.amount, row.invoice.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

function InvoiceDialog({ invoice, focusPay, onDownloadInvoice, onClose }) {
  const dialogRef = useRef(null)
  const status = statusInfo(invoice)
  const open = isOpen(invoice)
  const money = value => formatMoney(value, invoice.currency)
  const credits = invoice.credit_notes || []
  const creditTotal = toMinor(invoice.amount_credited)
  const { region } = invoice
  const hasPayDetails = Boolean(region?.bank_details || region?.payment_qr_url)

  useEffect(() => {
    const dialog = dialogRef.current

    if (!dialog || dialog.open) return

    dialog.showModal()

    if (focusPay) {
      requestAnimationFrame(() => {
        dialog.querySelector('#iv-pay')?.scrollIntoView({ block: 'start' })
      })
    }
  }, [focusPay])

  return (
    <dialog
      ref={dialogRef}
      className="sv-dialog iv-dialog"
      aria-labelledby="iv-dialog-title"
      onClose={onClose}
      onClick={event => {
        if (event.target === event.currentTarget) dialogRef.current?.close()
      }}
    >
      <div className="sv-dialog-header">
        <div>
          <h2 id="iv-dialog-title">Invoice {invoice.number}</h2>
          <p>
            Job {invoice.job.id} · {invoice.job.site.name} ·{' '}
            {invoice.job.site.region.name}
          </p>
          <div className="iv-dialog-badges">
            {invoice.is_partial_invoice && (
              <span className="sv-badge sv-badge--muted">Partial invoice</span>
            )}
            {invoice.is_overdue && (
              <span className="sv-badge sv-badge--alert">Overdue</span>
            )}
            <span className={`sv-badge sv-badge--${status.tone}`}>
              {status.label}
            </span>
          </div>
        </div>

        <button
          className="sv-close"
          type="button"
          aria-label="Close"
          onClick={() => dialogRef.current?.close()}
        >
          <XIcon size={20} aria-hidden="true" />
        </button>
      </div>

      <div className="sv-dialog-scroll">
        <dl className="iv-meta">
          <div>
            <dt>Issue date</dt>
            <dd>{formatDate(invoice.issue_date)}</dd>
          </div>
          <div>
            <dt>Due date</dt>
            <dd className={invoice.is_overdue ? 'iv-late' : undefined}>
              {formatDate(invoice.due_date)}
            </dd>
          </div>
          <div>
            <dt>Currency</dt>
            <dd>{invoice.currency}</dd>
          </div>
          <div>
            <dt>Billed to</dt>
            <dd>
              {invoice.bill_to?.name || 'Not recorded'}
              {invoice.bill_to?.address && <small>{invoice.bill_to.address}</small>}
              {invoice.bill_to?.tax_number && (
                <small>Tax no. {invoice.bill_to.tax_number}</small>
              )}
            </dd>
          </div>
        </dl>

        {invoice.is_partial_invoice && (
          <p className="iv-callout">
            <strong>Partial invoice.</strong> This bills{' '}
            {invoice.covers.map(item => item.reference).join(', ')} only.
            {invoice.remaining_machines.length > 0 && (
              <>
                {' '}
                {invoice.remaining_machines
                  .map(item => item.reference)
                  .join(', ')}{' '}
                are outside this invoice.
              </>
            )}
          </p>
        )}

        <section aria-labelledby="iv-lines-title">
          <h3 id="iv-lines-title">What is billed</h3>

          <div
            className="iv-table-scroll"
            role="region"
            aria-label="Invoice lines"
            tabIndex={0}
          >
            <table className="iv-table iv-lines">
              <thead>
                <tr>
                  <th scope="col">Description</th>
                  <th scope="col" className="iv-num">Qty</th>
                  <th scope="col" className="iv-num">Unit price</th>
                  <th scope="col" className="iv-num">Amount</th>
                </tr>
              </thead>

              <tbody>
                {invoice.lines.map(item => (
                  <tr key={item.id}>
                    <th scope="row">
                      {item.description}
                      <small>
                        {CATEGORIES[item.category] || 'Other'}
                        {item.reference ? ` · ${item.reference}` : ''}
                      </small>
                    </th>
                    <td className="iv-num">{Number(item.quantity)}</td>
                    <td className="iv-num">{money(item.unit_price)}</td>
                    <td className="iv-num">{money(item.line_total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <dl className="iv-totals">
            <div>
              <dt>Subtotal</dt>
              <dd>{money(invoice.subtotal)}</dd>
            </div>
            {toMinor(invoice.discount) > 0 && (
              <div>
                <dt>Discount</dt>
                <dd>−{money(invoice.discount)}</dd>
              </div>
            )}
            <div>
              <dt>Tax</dt>
              <dd>{money(invoice.tax_amount)}</dd>
            </div>
            <div className="iv-totals-strong">
              <dt>Invoice total</dt>
              <dd>{money(invoice.total)}</dd>
            </div>
            {creditTotal > 0 && (
              <div>
                <dt>Credit notes</dt>
                <dd>−{money(creditTotal / 100)}</dd>
              </div>
            )}
            <div>
              <dt>Payments received</dt>
              <dd>−{money(invoice.amount_paid)}</dd>
            </div>
            <div className="iv-totals-strong iv-totals-remaining">
              <dt>Remaining to pay</dt>
              <dd>{money(invoice.balance_due)}</dd>
            </div>
          </dl>
        </section>

        {credits.length > 0 && (
          <section aria-labelledby="iv-credits-title">
            <h3 id="iv-credits-title">Credit notes</h3>
            <ul className="iv-list">
              {credits.map(item => (
                <li key={item.id}>
                  <div>
                    <strong>{item.number}</strong>
                    <span>
                      {formatDate(item.issued_at)}
                      {item.reason ? ` · ${item.reason}` : ''}
                    </span>
                  </div>
                  <b>−{money(item.amount)}</b>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-labelledby="iv-payments-title">
          <h3 id="iv-payments-title">Payments on this invoice</h3>

          {invoice.payments.length ? (
            <ul className="iv-list">
              {invoice.payments.map(item => (
                <li key={item.id}>
                  <div>
                    <strong>{formatDate(item.paid_at, true)}</strong>
                    <span>
                      {METHODS[item.method] || 'Other'}
                      {item.transaction_reference
                        ? ` · Ref ${item.transaction_reference}`
                        : ''}
                    </span>
                  </div>
                  <b>{money(item.amount)}</b>
                </li>
              ))}
            </ul>
          ) : (
            <p className="sv-note">No payments recorded yet.</p>
          )}
        </section>

        {open && (
          <section className="iv-pay" id="iv-pay" aria-labelledby="iv-pay-title">
            <h3 id="iv-pay-title">How to pay</h3>
            <p>
              Pay all or part of the remaining{' '}
              <strong>{money(invoice.balance_due)}</strong>. Please use{' '}
              <strong>{invoice.number}</strong> as the payment reference.
            </p>

            {hasPayDetails ? (
              <div className="iv-pay-grid">
                {region.payment_qr_url && <PaymentQr region={region} />}

                {region.bank_details && (
                  <div>
                    <h4>Bank transfer</h4>
                    <pre>{region.bank_details}</pre>
                    <div className="iv-copy-row">
                      <CopyButton text={region.bank_details} label="Copy bank details" />
                      <CopyButton text={invoice.number} label="Copy invoice number" />
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="sv-note">
                Contact our team for payment details.
              </p>
            )}

            <ul className="iv-steps-list">
              <li>
                Our team records your payment after confirming it, so it can
                take a short while to appear here.
              </li>
              <li>
                You can pay in parts. The remaining balance updates after each
                confirmed payment.
              </li>
            </ul>
          </section>
        )}

        {invoice.payment_status === 'paid' && (
          <p className="iv-callout iv-callout--green">
            <CheckCircleIcon size={20} weight="fill" aria-hidden="true" />
            {creditTotal ? 'This invoice is settled. No payment is due.' : 'This invoice is fully paid.'}
          </p>
        )}

        {invoice.status === 'void' && (
          <p className="iv-callout">
            <strong>This invoice is void.</strong>{' '}
            {invoice.void_reason || 'No payment is needed.'}
          </p>
        )}
      </div>

      <div className="sv-dialog-footer">
        <ActionButton
          available={invoice.pdf_available && Boolean(onDownloadInvoice)}
          title="PDF download is unavailable."
          onClick={() => onDownloadInvoice?.(invoice)}
        >
          <DownloadSimpleIcon size={16} aria-hidden="true" />
          Download PDF
        </ActionButton>

        <button
          className="sv-primary"
          type="button"
          onClick={() => dialogRef.current?.close()}
        >
          Close
        </button>
      </div>
    </dialog>
  )
}

function PaymentQr({ region }) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    let active = true
    let url
    portalRequest('/customer/files/payment-qr/' + region.id + '/', { asBlob: true })
      .then(blob => {
        if (!active) return
        url = URL.createObjectURL(blob)
        setSrc(url)
      })
      .catch(() => { if (active) setSrc(null) })
    return () => {
      active = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [region.id])
  if (src === null) return <p>Payment QR unavailable. Please contact our team.</p>
  if (!src) return <p role="status">Loading payment QR…</p>
  return (
    <figure>
      <img src={src} width="150" height="150" onError={() => setSrc(null)}
        alt={`Payment QR code for ${region.name}`} />
      <figcaption>Scan to pay ({region.name})</figcaption>
    </figure>
  )
}

function onDownloadInvoice(invoice) {
  return downloadServiceDocument({ url: invoice.pdf_url, title: invoice.number + '.pdf' })
}

function onDownloadStatement() {
  return downloadServiceDocument({ url: '/api/v1/customer/billing/statement/', title: 'Statement.pdf' })
}

export default function InvoicesPage() {
  const [params, setParams] = useSearchParams()
  const id = params.get('invoice')
  const number = params.get('number')
  const [data, setData] = useState(null)
  const [error, setError] = useState(false)
  const loading = !data && !error
  useEffect(() => {
    let active = true
    portalRequest('/customer/billing/')
      .then(result => { if (active) setData(result) })
      .catch(() => { if (active) setError(true) })
    return () => { active = false }
  }, [])

  const { theme = 'light' } = useOutletContext() ?? {}
  const [tab, setTab] = useState('open')
  const [query, setQuery] = useState('')
  const [site, setSite] = useState('all')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [localSelection, setSelected] = useState(null)

  const ready = !loading && !error && Boolean(data)
  const filterTabsRef = useServiceFilterGlide(tab, ready)
  const invoices = ready ? data.invoices : []
  const issued = invoices.filter(invoice => invoice.status === 'issued')
  const openInvoices = invoices.filter(isOpen)
  const overdueInvoices = invoices.filter(
    invoice => invoice.is_overdue && invoice.status === 'issued'
  )

  const sites = Array.from(
    new Map(
      invoices.map(invoice => [String(invoice.job.site.id), invoice.job.site])
    ).values()
  ).sort((a, b) => a.name.localeCompare(b.name))

  const counts = {
    open: openInvoices.length,
    overdue: overdueInvoices.length,
    paid: invoices.filter(item => item.payment_status === 'paid').length,
    payments: issued.reduce((sum, item) => sum + item.payments.length, 0),
    all: invoices.length,
  }

  const pendingCharges = ready ? data.pendingServiceCharges ?? [] : []
  const { outstanding, pending, expected } = expectedChargeTotals(invoices, pendingCharges)
  const overdueTotals = sumByCurrency(overdueInvoices, item => item.balance_due)
  const paidTotals = sumByCurrency(issued, item => item.amount_paid).filter(
    item => item.minor > 0
  )

  const filtered = invoices.filter(invoice => {
    const searchText = [
      invoice.number,
      invoice.description,
      invoice.job.id,
      invoice.job.site.name,
      invoice.job.site.region.name,
      ...invoice.lines.map(item => `${item.description} ${item.reference || ''}`),
    ]
      .join(' ')
      .toLowerCase()

    return (
      searchText.includes(query.trim().toLowerCase()) &&
      (site === 'all' || String(invoice.job.site.id) === site) &&
      (tab === 'payments' ||
        inDateRange(invoice.issue_date, dateFrom, dateTo))
    )
  })

  const visible = filtered
    .filter(invoice => {
      if (tab === 'all') return true
      if (tab === 'open') return isOpen(invoice)
      if (tab === 'overdue') return invoice.is_overdue
      if (tab === 'paid') return invoice.payment_status === 'paid'

      return false
    })
    .sort((a, b) =>
      tab === 'open' || tab === 'overdue'
        ? a.due_date.localeCompare(b.due_date)
        : b.issue_date.localeCompare(a.issue_date)
    )

  const ledgerRows = filtered.filter(invoice => invoice.status === 'issued')
    .flatMap(invoice =>
      invoice.payments.map(item => ({ ...item, invoice }))
    ).filter(row => inDateRange(row.paid_at, dateFrom, dateTo))
    .sort((a, b) => new Date(b.paid_at) - new Date(a.paid_at))

  function clearFilters() {
    setQuery('')
    setSite('all')
    setDateFrom('')
    setDateTo('')
    setTab('open')
  }

  const linked = id !== null || number !== null
  const matches = linked ? invoices.filter(item =>
    id !== null ? String(item.id) === id : item.number === number
  ) : []
  const selected = localSelection ?? (matches.length === 1 ? { id: matches[0].id, pay: false } : null)
  const selectedInvoice = invoices.find(item => item.id === selected?.id)
  function closeInvoice() {
    setSelected(null)
    if (linked) setParams({}, { replace: true })
  }

  return (
    <div className="sv-page" data-theme={theme}>

      <div className="sv-main">
        <main
          className="sv-content"
          id="invoices-content"
          tabIndex={-1}
          aria-busy={loading}
        >
          <div className="sv-heading">
            <div>
              <h1>Know what you owe.</h1>
              <p>
                See every invoice, what has been paid, what is still
                remaining and how to pay it.
              </p>
            </div>
          </div>

          {loading && (
            <div className="sv-message" role="status">
              Loading your invoices…
            </div>
          )}

          {error && (
            <div className="sv-message" role="alert">
              Could not load your invoices. Please refresh and try again.
            </div>
          )}

          {ready && (
            <>
              {linked && matches.length !== 1 && (
                <p className="sv-message" role="status">This invoice is unavailable.</p>
              )}
              <section className="sv-summary iv-summary" aria-label="Invoice summary">
                <div className="sv-summary-item iv-summary-item--balance">
                  <div className="iv-balance-copy">
                    <div className="iv-balance-main">
                      <span className="sv-summary-icon">
                        <WalletIcon size={20} aria-hidden="true" />
                      </span>
                      <div className="iv-balance-total">
                        <span>Total expected charges</span>
                        <SummaryValues list={expected} fallback="Nothing due" />
                      </div>
                    </div>
                    <dl className="iv-balance-breakdown">
                      <div>
                        <dt>Invoiced payable</dt>
                        <dd><SummaryValues list={outstanding} fallback="None" /></dd>
                      </div>
                      <div>
                        <dt>Pending charges</dt>
                        <dd><SummaryValues list={pending} fallback="None" /></dd>
                      </div>
                    </dl>
                  </div>
                  <span className="sv-summary-corner" aria-hidden="true">
                    <WalletIcon size={60} weight="thin" />
                  </span>
                </div>

                <div
                  className={`sv-summary-item${overdueTotals.length ? ' sv-summary-item--alert' : ''}`}
                >
                  <span className="sv-summary-icon">
                    <WarningCircleIcon size={23} aria-hidden="true" />
                  </span>
                  <div>
                    <span>Overdue</span>
                    <SummaryValues list={overdueTotals} fallback="None" />
                  </div>
                  <span className="sv-summary-corner" aria-hidden="true">
                    <WarningCircleIcon size={60} weight="thin" />
                  </span>
                </div>

                <div className="sv-summary-item">
                  <span className="sv-summary-icon">
                    <CheckCircleIcon size={23} aria-hidden="true" />
                  </span>
                  <div>
                    <span>Paid to date</span>
                    <SummaryValues list={paidTotals} fallback="Nothing yet" />
                  </div>
                  <span className="sv-summary-corner" aria-hidden="true">
                    <CheckCircleIcon size={60} weight="thin" />
                  </span>
                </div>

                <div className="sv-summary-item">
                  <span className="sv-summary-icon">
                    <ReceiptIcon size={23} aria-hidden="true" />
                  </span>
                  <div>
                    <span>Open invoices</span>
                    <div className="iv-values">
                      <strong style={{ '--len': String(counts.open).length }}>{counts.open}</strong>
                    </div>
                  </div>
                  <span className="sv-summary-corner" aria-hidden="true">
                    <ReceiptIcon size={60} weight="thin" />
                  </span>
                </div>
              </section>

              {pendingCharges.length > 0 && (
                <details className="iv-pending-charges" open>
                  <summary>
                    <ReceiptIcon size={18} aria-hidden="true" />
                    <span>Service charges pending invoice</span>
                    <span className="iv-pending-count" aria-label={`${pendingCharges.length} pending charges`}>{pendingCharges.length}</span>
                    <CaretDownIcon className="iv-pending-chevron" size={16} aria-hidden="true" />
                  </summary>
                  <div className="iv-pending-body">
                    <p>Included in total expected charges, but not payable until invoiced.</p>
                    <ul className="iv-list iv-pending-list">
                      {pendingCharges.map(charge => (
                        <li key={charge.id}>
                          <div>
                            <strong>{charge.description}</strong>
                            <span>{charge.jobReference} · {charge.equipment} · {charge.site}</span>
                          </div>
                          <b>{formatMoney(charge.balanceMinor / 100, charge.currency)}</b>
                        </li>
                      ))}
                    </ul>
                  </div>
                </details>
              )}

              {counts.overdue > 0 && (
                <div className="sv-banner" role="status">
                  <WarningCircleIcon size={22} aria-hidden="true" />
                  <p>
                    {counts.overdue === 1
                      ? '1 invoice is overdue'
                      : `${counts.overdue} invoices are overdue`}
                    : {moneyList(overdueTotals)} remaining.
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab(tab === 'overdue' ? 'open' : 'overdue')}
                  >
                    {tab === 'overdue' ? 'Show open invoices' : 'Show them'}
                  </button>
                </div>
              )}

              <div ref={filterTabsRef} className="sv-tabs" role="group" aria-label="Invoice filter">
                {TABS.map(item => (
                  <button
                    key={item.value}
                    type="button"
                    className="sv-tab"
                    aria-pressed={tab === item.value}
                    onClick={() => setTab(item.value)}
                  >
                    <span className="sv-tab-label">{item.label}</span>
                    <span className="sv-tab-count">{counts[item.value]}</span>
                  </button>
                ))}
              </div>

              <div className="sv-toolbar">
                <label className="sv-search">
                  <span className="sv-sr">Search invoices</span>
                  <MagnifyingGlassIcon size={20} aria-hidden="true" />
                  <input
                    type="search"
                    placeholder="Search invoice number, job or description"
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

                </div>
                <details className="sv-date-filters">
                  <summary>
                    <CalendarBlankIcon size={15} aria-hidden="true" />
                    <span>Filter by date{(dateFrom || dateTo) && ' · Active'}</span>
                  </summary>

                  <div className="sv-date-filters-body">
                    <DateRangeFilter
                      label={tab === 'payments' ? 'Payment date' : 'Invoice date'}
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

              {!invoices.length ? (
                <div className="sv-message iv-gap">
                  <ReceiptIcon size={32} aria-hidden="true" />
                  <h2>No invoices yet</h2>
                  <p>
                    Invoices appear here once our team issues them after
                    your service is completed.
                  </p>
                  <a href="mailto:info@alethijahath.com">Contact support</a>
                </div>
              ) : tab === 'payments' ? (
                <Ledger
                  rows={ledgerRows}
                  onOpen={(invoice, pay) => setSelected({ id: invoice.id, pay })}
                  onDownloadStatement={onDownloadStatement}
                />
              ) : (
                <>
                  <p className="sv-results" role="status" aria-live="polite">
                    Showing {visible.length} of {invoices.length} invoices
                  </p>

                  {!visible.length ? (
                    <div className="sv-message">
                      <h2>
                        {tab === 'open' && !query && site === 'all' && !dateFrom && !dateTo
                          ? 'No open invoices'
                          : 'No matching invoices'}
                      </h2>
                      <p>
                        {tab === 'open' && !query && site === 'all' && !dateFrom && !dateTo
                          ? 'You are all paid up. Thank you.'
                          : 'Try a different search or change your filters.'}
                      </p>
                      <button type="button" onClick={clearFilters}>
                        Clear filters
                      </button>
                    </div>
                  ) : (
                    <div className="sv-list">
                      {visible.map(invoice => (
                        <InvoiceCard
                          key={invoice.id}
                          invoice={invoice}
                          onOpen={(item, pay) =>
                            setSelected({ id: item.id, pay })
                          }
                          onDownloadInvoice={onDownloadInvoice}
                        />
                      ))}
                    </div>
                  )}
                </>
              )}

              <p className="iv-footnote">

                Payments appear after our team confirms and records them.

              </p>
            </>
          )}

          <div className="portal-page-footer-space" aria-hidden="true" />
        </main>

        {selectedInvoice && (
          <InvoiceDialog
            key={`${selectedInvoice.id}-${selected.pay}`}
            invoice={selectedInvoice}
            focusPay={selected.pay}
            onDownloadInvoice={onDownloadInvoice}
            onClose={closeInvoice}
          />
        )}
      </div>
    </div>
  )
}
