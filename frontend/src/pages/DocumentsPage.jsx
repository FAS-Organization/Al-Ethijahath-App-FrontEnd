import { useEffect, useRef, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import {
  DownloadSimpleIcon,
  ArrowUpRightIcon,
  CalendarBlankIcon,
  CaretDownIcon,
  CheckCircleIcon,
  FileTextIcon,
  FolderOpenIcon,
  MagnifyingGlassIcon,
  PaperclipIcon,
  ReceiptIcon,
  XIcon,
} from '@phosphor-icons/react'

import DateRangeFilter from '../components/DateRangeFilter'
import { inDateRange } from '../utils/dateRange'
import { portalRequest, documentBlob, downloadDocument } from '../api/portalAuth'
import './DocumentsPage.css'

const DOCUMENT_TYPES = [
  {
    value: 'all',
    label: 'All documents',
    icon: FolderOpenIcon,
  },
  {
    value: 'inspection',
    label: 'Inspections',
    icon: FileTextIcon,
  },
  {
    value: 'completion',
    label: 'Completion cards',
    icon: CheckCircleIcon,
  },
  {
    value: 'quotation',
    label: 'Quotations',
    icon: FileTextIcon,
  },
  {
    value: 'invoice',
    label: 'Invoices',
    icon: ReceiptIcon,
  },
  {
    value: 'contract',
    label: 'AMC contracts',
    icon: CalendarBlankIcon,
  },
  {
    value: 'monthly_summary',
    label: 'Monthly summaries',
    icon: CalendarBlankIcon,
  },
  {
    value: 'attachment',
    label: 'Service files',
    icon: PaperclipIcon,
  },
]

const TYPE_MAP = Object.fromEntries(
  DOCUMENT_TYPES.map(type => [type.value, type]),
)

const STATUS_LABELS = {
  pending_approval: 'Awaiting approval',
  published: 'Published',
  approved: 'Approved',
  sent: 'Awaiting approval',
  rejected: 'Rejected',
  expired: 'Expired',
  superseded: 'Previous version',
  issued: 'Issued',
  void: 'Void',
  active: 'Active',
  cancelled: 'Cancelled',
}

function formatDate(value) {
  if (!value) return 'Not recorded'

  const date = new Date(
    /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? `${value}T12:00:00+03:00`
      : value,
  )

  if (Number.isNaN(date.getTime())) return 'Not recorded'

  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Riyadh',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

function dateValue(value) {
  const timestamp = value ? new Date(value).getTime() : 0
  return Number.isFinite(timestamp) ? timestamp : 0
}

function archiveRow(row) {
  const service = '/services?service=' + encodeURIComponent(row.reference || '')
  const destinations = {
    attachment: [service, 'View service', 'Uploaded'],
    completion: [service, 'View service', 'Published'],
    inspection: ['/quotations', 'Inspections & quotations', 'Published'],
    quotation: ['/quotations', 'View quotations', 'Published'],
    invoice: ['/billing', 'Invoices & payments', 'Published'],
    contract: ['/maintenance?contract=' + row.id.slice('contract-'.length), 'View contract', 'Starts'],
    monthly_summary: ['/maintenance?tab=monthly', 'Monthly summaries', 'Month starting'],
  }
  const [destination, destination_label, date_label] = destinations[row.type] || destinations.attachment
  const number = row.number || row.reference || row.id
  return {
    ...row, number, destination, destination_label, date_label,
    filename: row.filename || (row.type === 'monthly_summary' ? number + '-' + row.date
      : row.type === 'attachment' ? number + '-' + row.id : number),
  }
}

function FilePreview({ file, title, onClose }) {
  const dialog = useRef(null)
  const media = useRef(null)
  useEffect(() => {
    const url = URL.createObjectURL(file)
    media.current.src = url
    if (!dialog.current.open) dialog.current.showModal()
    return () => URL.revokeObjectURL(url)
  }, [file])
  return (
    <dialog ref={dialog} className="dp-viewer" aria-label={title} onClose={onClose}>
      <header>
        <strong>{title}</strong>
        <button type="button" className="dp-button" onClick={() => dialog.current.close()}>Close</button>
      </header>
      {(file.type === 'application/pdf'
        ? <iframe ref={media} title={title} />
        : <img ref={media} alt={title} />)}
      <p>If the preview is unavailable, close it and download the file.</p>
    </dialog>
  )
}

function DocumentRow({ record }) {
  const [preview, setPreview] = useState(null)

  const [downloading, setDownloading] = useState(false)
  const [downloadError, setDownloadError] = useState('')
  const busyRef = useRef(false)

  const type = TYPE_MAP[record.type] || TYPE_MAP.attachment
  const Icon = type.icon
  const fileUrl = record.file_url
  const statusLabel = STATUS_LABELS[record.source_status]

  async function loadFile(open) {
    if (!fileUrl || busyRef.current) return

    busyRef.current = true
    setDownloading(true)
    setDownloadError('')

    try {
      if (open) {
        const file = await documentBlob(record)
        if (!['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) {
          throw new Error('Preview unavailable for this format. Please download the file.')
        }
        setPreview(file)
      } else {
        await downloadDocument(record)
      }

    } catch (error) {
      setDownloadError(error.status ? 'File unavailable. Refresh the archive or contact our team.' : error.message)

    } finally {
      busyRef.current = false
      setDownloading(false)
    }
  }

  return (
    <details className="dp-record">
      <summary>
        <span className={`dp-file-icon dp-file-icon--${record.type}`}>
          <Icon size={24} aria-hidden="true" />
        </span>

        <span className="dp-record-title">
          <strong>{record.number}</strong>
          <span>
            {record.title}
            {record.version != null ? ` · Version ${record.version}` : ''}
          </span>
          <small>
            {record.equipment || record.site_names.join(' · ')}
          </small>
        </span>

        <span className="dp-record-date">
          <small>{record.date_label}</small>
          <span>{formatDate(record.date)}</span>
        </span>

        <span className="dp-record-labels">
          {record.previous_version ? (
            <span className="dp-badge">Previous version</span>
          ) : statusLabel ? (
            <span className={`dp-badge dp-badge--${record.source_status}`}>
              {statusLabel}
            </span>
          ) : null}

          <span className="dp-file-state">
            {fileUrl ? 'File available' : 'File unavailable'}
          </span>
        </span>

        <CaretDownIcon
          className="dp-chevron"
          size={18}
          aria-hidden="true"
        />
      </summary>

      <div className="dp-record-body">
        {record.previous_version && (
          <p className="dp-history-note">
            This is a previous version retained for reference.
            Use the current version when reviewing proposed work.
          </p>
        )}

        {record.source_status === 'void' && (
          <p className="dp-history-note">
            This invoice is void. Refer to Invoices &amp; payments for
            the current billing records.
          </p>
        )}

        {preview && <FilePreview file={preview} title={record.title} onClose={() => setPreview(null)} />}

        <dl className="dp-facts">
          <div>
            <dt>{record.date_label}</dt>
            <dd>{formatDate(record.date)}</dd>
          </div>
          <div>
            <dt>Related reference</dt>
            <dd>{record.reference || 'Not recorded'}</dd>
          </div>

          <div>
            <dt>Site</dt>
            <dd>
              {record.site_names.length
                ? record.site_names.join(' · ')
                : 'Not recorded'}
            </dd>
          </div>

          {record.asset_number && (
            <div>
              <dt>Asset number</dt>
              <dd>{record.asset_number}</dd>
            </div>
          )}

          {record.details.map((detail, index) => (
            <div key={`${detail.label}-${index}`}>
              <dt>{detail.label}</dt>
              <dd>{detail.value || 'Not recorded'}</dd>
            </div>
          ))}
        </dl>

        <div className="dp-record-actions">
          <div className="dp-button-group">
            {fileUrl && (
              <button type="button" className="dp-button dp-button--secondary"
                disabled={downloading} onClick={() => loadFile(true)}>
                Open file
              </button>
            )}

            <button
              type="button"
              className="dp-button"
              disabled={!fileUrl || downloading}
              aria-busy={downloading}
              onClick={() => loadFile(false)}
            >
              <DownloadSimpleIcon size={17} aria-hidden="true" />
              {downloading
                ? 'Loading…'
                : fileUrl
                  ? 'Download'
                  : 'File unavailable'}
            </button>
          </div>

          <Link className="dp-text-link" to={record.destination}>
            {record.destination_label}
            <ArrowUpRightIcon size={17} aria-hidden="true" />
          </Link>
        </div>

        {!fileUrl && (
          <p className="dp-file-help">
            This file is currently unavailable. Contact our team if you need a copy.

          </p>
        )}

        {downloadError && (
          <p className="dp-error" role="alert">
            {downloadError}
          </p>
        )}
      </div>
    </details>
  )
}

export default function DocumentsPage() {
  const [archive, setArchive] = useState(null)
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const loading = !archive && !error
  function onRetry() {
    setError(false)
    setAttempt(value => value + 1)
  }
  useEffect(() => {
    let active = true
    portalRequest('/customer/documents/').then(data => {
      if (!active) return
      setArchive({ documents: data.documents.filter(row => row.visibility === 'customer').map(archiveRow) })
    }).catch(() => { if (active) setError(true) })
    return () => { active = false }
  }, [attempt])

  const { theme = 'light' } = useOutletContext() ?? {}
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')
  const [site, setSite] = useState('all')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [sort, setSort] = useState('newest')
  const [includePrevious, setIncludePrevious] = useState(false)

  const documents = archive?.documents ?? []

  const currentDocuments = documents.filter(
    record => includePrevious || !record.previous_version,
  )

  const sites = [
    ...new Set(documents.flatMap(record => record.site_names)),
  ].sort((first, second) => first.localeCompare(second))

  const counts = currentDocuments.reduce(
    (result, record) => {
      result[record.type] = (result[record.type] || 0) + 1
      return result
    },
    {},
  )

  const normalizedQuery = query.trim().toLowerCase()
  const invalidRange = Boolean(dateFrom && dateTo && dateFrom > dateTo)

  const visibleDocuments = currentDocuments
    .filter(record => {
      const searchable = [
        record.number,
        record.title,
        record.equipment,
        record.asset_number,
        record.reference,
        record.source_status,
        ...record.site_names,
      ].join(' ').toLowerCase()

      return (
        !invalidRange &&
        (category === 'all' || record.type === category) &&
        (site === 'all' || record.site_names.includes(site)) &&
        searchable.includes(normalizedQuery) &&
        inDateRange(record.date, dateFrom, dateTo)
      )
    })
    .sort((first, second) => {
      if (sort === 'reference') {
        return first.number.localeCompare(second.number, undefined, {
          numeric: true,
        }) || (second.version || 0) - (first.version || 0)
      }

      const firstDate = dateValue(first.date)
      const secondDate = dateValue(second.date)

      // Missing dates stay at the end in either date sort direction.
      if (!firstDate && !secondDate) return first.number.localeCompare(second.number)
      if (!firstDate) return 1
      if (!secondDate) return -1

      return sort === 'oldest'
        ? firstDate - secondDate
        : secondDate - firstDate
    })

  function clearFilters() {
    setQuery('')
    setCategory('all')
    setSite('all')
    setDateFrom('')
    setDateTo('')
    setIncludePrevious(false)
    setSort('newest')
  }

  return (
    <div className="dp-page" data-theme={theme}>
      <main className="dp-main">
        <div className="dp-content">
          <div className="dp-heading">
            <div>
              <h1>Reports &amp; documents</h1>
              <p>
                Find the records behind your equipment, service work
                and maintenance agreements.
              </p>
            </div>

            <a className="dp-text-link" href="mailto:info@alethijahath.com">
              Need a document?
              <ArrowUpRightIcon size={17} aria-hidden="true" />
            </a>
          </div>

          {loading ? (
            <section className="dp-loading" aria-busy="true" aria-label="Loading documents">
              <p role="status">Loading your document archive…</p>
              {[0, 1, 2, 3].map(item => (
                <div className="dp-skeleton" key={item} aria-hidden="true" />
              ))}
            </section>
          ) : error ? (
            <section className="dp-empty" role="alert">
              <FolderOpenIcon size={36} aria-hidden="true" />
              <h2>Documents could not be loaded</h2>
              <p>Please try again or contact our team if the problem continues.</p>
              <button type="button" className="dp-button" onClick={onRetry}>Try again</button>

            </section>

          ) : (
            <>
              <section className="dp-overview" aria-label="Document archive overview">
                <div className="dp-overview-copy">
                  <FolderOpenIcon size={32} aria-hidden="true" />
                  <div>
                    <h2>Your records, together</h2>
                    <p>
                      Browse a document, check its version and return
                      to the related service or account page.
                    </p>
                  </div>
                </div>

                <dl className="dp-overview-counts">
                  <div>
                    <dt>Records</dt>
                    <dd>{documents.length}</dd>
                  </div>
                  <div>
                    <dt>Sites</dt>
                    <dd>{sites.length}</dd>
                  </div>
                  <div>
                    <dt>Previous versions</dt>
                    <dd>
                      {documents.filter(record => record.previous_version).length}
                    </dd>
                  </div>
                </dl>
              </section>

              <section className="dp-library" aria-labelledby="dp-library-title">
                <div className="dp-library-heading">
                  <div>
                    <h2 id="dp-library-title">Document library</h2>
                    <p>Choose a category or search by reference, equipment or site.</p>
                  </div>

                  <button
                    type="button"
                    className="dp-clear"
                    onClick={clearFilters}
                  >
                    <XIcon size={16} aria-hidden="true" />
                    Reset filters
                  </button>
                </div>

                <div className="dp-categories" aria-label="Document categories">
                  {DOCUMENT_TYPES.map(type => {
                    const Icon = type.icon

                    return (
                      <button
                        type="button"
                        key={type.value}
                        className={`dp-category${category === type.value ? ' is-active' : ''}`}
                        aria-pressed={category === type.value}
                        onClick={() => setCategory(type.value)}
                      >
                        <Icon size={19} aria-hidden="true" />
                        <span>{type.label}</span>
                        <span className="dp-category-count">
                          {type.value === 'all'
                            ? currentDocuments.length
                            : counts[type.value] || 0}
                        </span>
                      </button>
                    )
                  })}
                </div>

                <div className="dp-filters">
                  <label className="dp-search">
                    <MagnifyingGlassIcon size={20} aria-hidden="true" />
                    <span className="dp-sr-only">Search documents</span>
                    <input
                      type="search"
                      name="document-search"
                      value={query}
                      placeholder="Search document, service or equipment"
                      onChange={event => setQuery(event.target.value)}
                    />
                  </label>

                  <label className="dp-select">
                    <span>Site</span>
                    <select
                      name="document-site"
                      value={site}
                      onChange={event => setSite(event.target.value)}
                    >
                      <option value="all">All sites</option>
                      {sites.map(name => (
                        <option key={name} value={name}>{name}</option>
                      ))}
                    </select>
                  </label>

                  <label className="dp-select">
                    <span>Sort</span>
                    <select
                      name="document-sort"
                      value={sort}
                      onChange={event => setSort(event.target.value)}
                    >
                      <option value="newest">Newest first</option>
                      <option value="oldest">Oldest first</option>
                      <option value="reference">Document reference</option>
                    </select>
                  </label>

                  <details className="dp-date-filters">
                    <summary>
                      <CalendarBlankIcon size={15} aria-hidden="true" />
                      <span>Filter by date{(dateFrom || dateTo) && ' · Active'}</span>
                    </summary>

                    <div className="dp-date-filters-body">
                      <DateRangeFilter
                        from={dateFrom}
                        to={dateTo}
                        label="Record date"
                        onChange={(from, to) => {
                          setDateFrom(from)
                          setDateTo(to)
                        }}
                      />

                      <p className="dp-date-help">
                        Dates show publication, upload, contract start or the first day of the summary month.

                        Records without dates are excluded when a date range is selected.
                      </p>
                    </div>
                  </details>
                </div>

                {invalidRange && (
                  <p className="dp-range-error" role="alert">
                    Choose an end date on or after the start date.
                  </p>
                )}

                <div className="dp-results">
                  <p role="status" aria-live="polite">
                    <strong>{visibleDocuments.length}</strong>
                    {' '}matching {visibleDocuments.length === 1 ? 'record' : 'records'}
                  </p>

                  <label className="dp-version-toggle">
                    <input
                      type="checkbox"
                      name="include-previous-documents"
                      checked={includePrevious}
                      onChange={event => setIncludePrevious(event.target.checked)}
                    />
                    Include previous versions
                  </label>
                </div>

                {!documents.length ? (
                  <div className="dp-empty">
                    <FolderOpenIcon size={38} aria-hidden="true" />
                    <h3>No documents published yet</h3>
                    <p>
                      Customer documents will appear here when our team
                      makes them available.
                    </p>
                  </div>
                ) : !visibleDocuments.length ? (
                  <div className="dp-empty">
                    <MagnifyingGlassIcon size={38} aria-hidden="true" />
                    <h3>No matching documents</h3>
                    <p>Try another category, search term or date range.</p>
                    <button
                      type="button"
                      className="dp-button dp-button--secondary"
                      onClick={clearFilters}
                    >
                      Reset filters
                    </button>
                  </div>
                ) : (
                  <div className="dp-record-list">
                    {visibleDocuments.map(record => (
                      <DocumentRow
                        key={record.id}
                        record={record}
                      />
                    ))}
                  </div>
                )}

                <div className="dp-library-footer">
                  <FileTextIcon size={18} aria-hidden="true" />
                  <p>
                    Open a record for its details. Use the related page to review the service or billing history.

                  </p>
                </div>
              </section>
            </>
          )}

          <div className="portal-page-footer-space" aria-hidden="true" />
        </div>
      </main>
    </div>
  )
}
