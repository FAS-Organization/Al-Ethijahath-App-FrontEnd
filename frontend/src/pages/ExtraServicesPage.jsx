import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useOutletContext, useSearchParams } from 'react-router-dom'
import {
  BroomIcon,
  CalendarBlankIcon,
  CheckCircleIcon,
  ClipboardTextIcon,
  FanIcon,
  FlashlightIcon,
  GearSixIcon,
  HammerIcon,
  LadderSimpleIcon,
  LightningIcon,
  LockSimpleIcon,
  MagnifyingGlassIcon,
  MinusIcon,
  PackageIcon,
  PlugIcon,
  PlusIcon,
  ShieldCheckIcon,
  ToolboxIcon,
  TruckIcon,
  WrenchIcon,
  XIcon,
} from '@phosphor-icons/react'

import DateRangeFilter from '../components/DateRangeFilter'
import { inDateRange } from '../utils/dateRange'
import { portalRequest } from '../api/portalAuth'
import './ServicesPage.css'
import './ExtraServicesPage.css'

// Only Rentals is open for now. Remove `locked` to open another service later.
const SERVICES = [
  { id: 'rentals', title: 'Rentals', text: 'Tools & equipment', icon: PackageIcon },
  { id: 'transport', title: 'Transport', text: 'Move equipment', icon: TruckIcon, locked: true },
  { id: 'parts', title: 'Spare parts', text: 'Genuine parts', icon: WrenchIcon, locked: true },
  { id: 'cleaning', title: 'Site cleaning', text: 'After service work', icon: BroomIcon, locked: true },
  { id: 'warranty', title: 'Extended warranty', text: 'Longer cover', icon: ShieldCheckIcon, locked: true },
]

const ICONS = {
  hammer: HammerIcon,
  gear: GearSixIcon,
  lightning: LightningIcon,
  plug: PlugIcon,
  ladder: LadderSimpleIcon,
  light: FlashlightIcon,
  fan: FanIcon,
  toolbox: ToolboxIcon,
}

// The backend moves an order from 'processing' to 'confirmed' or 'rejected'.
const STATUS = {
  processing: { label: 'Pending', note: 'Our team will check availability before confirming your request.' },
  confirmed: { label: 'Confirmed', note: 'Our team has confirmed this rental.' },

  rejected: { label: 'Declined', note: '' },
  completed: { label: 'Completed', note: 'All rented items have been returned.' },
}

const STATUS_FILTERS = [
  { value: 'processing', label: STATUS.processing.label },
  { value: 'confirmed', label: STATUS.confirmed.label },
  { value: 'rejected', label: STATUS.rejected.label },
  { value: 'completed', label: STATUS.completed.label },
  { value: 'all', label: 'All' },
]

function formatDate(value) {
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return 'Not recorded'
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Riyadh', day: 'numeric', month: 'short', year: 'numeric' }).format(parsed)
}

function RentalImage({ item }) {
  const Icon = Object.hasOwn(ICONS, item.icon) ? ICONS[item.icon] : PackageIcon
  const [src, setSrc] = useState('')
  useEffect(() => {
    let active = true
    let url
    if (item.image_id) {
      portalRequest(`/customer/rentals/images/${item.image_id}/`, { asBlob: true })
        .then(blob => {
          if (!active) return
          url = URL.createObjectURL(blob)
          setSrc(url)
        }).catch(() => { if (active) setSrc('') })
    }
    return () => { active = false; if (url) URL.revokeObjectURL(url) }
  }, [item.image_id])
  return (
    <span className="xs-item-icon">
      {item.image_id && src ? <img src={src} alt={item.name} onError={() => setSrc('')} /> : <Icon size={24} aria-hidden="true" />}
    </span>
  )
}

function ItemRow({ item, quantity, onChange }) {

  return (
    <li className={`xs-item${quantity ? ' xs-item--on' : ''}`}>
      <RentalImage key={item.image_id ?? 'icon'} item={item} />

      <div className="xs-item-text">
        <h3>{item.name}</h3>
        <p>{item.description}</p>
        <span className="xs-item-meta">
          <b>{item.category}</b> · {item.available > 0 ? `${item.available} in stock` : 'Unavailable'}
        </span>
      </div>

      {quantity ? (
        <div className="xs-step" role="group" aria-label={`Quantity of ${item.name}`}>
          <button type="button" aria-label="Decrease quantity" onClick={() => onChange(item.id, quantity - 1)}>
            <MinusIcon size={15} aria-hidden="true" />
          </button>
          <strong aria-live="polite">{quantity}</strong>
          <button
            type="button"
            aria-label="Increase quantity"
            disabled={quantity >= item.available}
            onClick={() => onChange(item.id, quantity + 1)}
          >
            <PlusIcon size={15} aria-hidden="true" />
          </button>
        </div>
      ) : (
        <button className="xs-add" type="button" disabled={item.available <= 0} onClick={() => onChange(item.id, 1)}>
          <PlusIcon size={15} aria-hidden="true" /> Add
        </button>
      )}
    </li>
  )
}

function ConfirmDialog({ order, onClose, onHistory }) {
  const dialogRef = useRef(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  return (
    <dialog
      ref={dialogRef}
      className="sv-dialog"
      aria-labelledby="xs-done-title"
      onClose={onClose}
      onClick={event => {
        if (event.target === event.currentTarget) dialogRef.current?.close()
      }}
    >
      <div className="sv-dialog-header">
        <div>
          <h2 id="xs-done-title">Rental request received</h2>
        </div>
        <button className="sv-close" type="button" aria-label="Close" onClick={() => dialogRef.current?.close()}>
          <XIcon size={20} aria-hidden="true" />
        </button>
      </div>

      <div className="sv-dialog-done" role="status">
        <CheckCircleIcon size={44} weight="fill" aria-hidden="true" />
        <h3>Order {order.id} received</h3>
        <p>
          Your request is <strong>pending review</strong>. Stock is reserved only when
          our team confirms it. You can follow the status in Orders.

        </p>
        <button
          className="sv-primary"
          type="button"
          onClick={() => {
            onHistory()
            dialogRef.current?.close()
          }}
        >
            View orders
        </button>
      </div>
    </dialog>
  )
}

function useSegmentGlide(options, selected) {
  const trackRef = useRef(null)

  useLayoutEffect(() => {
    const track = trackRef.current
    const active = track?.querySelector('[aria-pressed="true"]')
    if (!active) return

    function positionIndicator() {
      track.style.setProperty('--xs-selection-x', `${active.offsetLeft}px`)
      track.style.setProperty('--xs-selection-y', `${active.offsetTop}px`)
      track.style.setProperty('--xs-selection-width', `${active.offsetWidth}px`)
      track.style.setProperty('--xs-selection-height', `${active.offsetHeight}px`)
    }

    positionIndicator()

    const observer = new ResizeObserver(positionIndicator)
    observer.observe(track)
    track.querySelectorAll('button').forEach(button => observer.observe(button))
    return () => observer.disconnect()
  }, [options, selected])

  return trackRef
}

function CategorySegments({ categories, category, onChange }) {
  const trackRef = useSegmentGlide(categories, category)

  return (
    <div className="xs-category-scroll">
      <div
        ref={trackRef}
        className="xs-category-segments"
        role="group"
        aria-label="Category"
      >
        {categories.map(name => (
          <button
            key={name}
            type="button"
            aria-pressed={category === name}
            onClick={event => {
              trackRef.current.dataset.glide = String(event.detail > 0)
              onChange(name)
            }}
          >
            {name}
          </button>
        ))}
      </div>
    </div>
  )
}

function OrderStatusSegments({ statusFilter, counts, onChange }) {
  const trackRef = useSegmentGlide(STATUS_FILTERS, statusFilter)

  return (
    <div
      ref={trackRef}
      className="xs-chips"
      role="group"
      aria-label="Order status"
      data-selected-status={statusFilter}
    >
      {STATUS_FILTERS.map(item => (
        <button
          key={item.value}
          type="button"
          data-status={item.value}
          aria-pressed={statusFilter === item.value}
          onClick={event => {
            trackRef.current.dataset.glide = String(event.detail > 0)
            onChange(item.value)
          }}
        >
          {item.label} <span>{counts[item.value]}</span>
        </button>
      ))}
    </div>
  )
}

const rentalPath = '/customer/rentals/'

function RentalOrderItem({ order, item, onUpdated }) {
  const remaining = (item.confirmed_quantity ?? 0) - (item.returned_quantity ?? 0)
  const pending = item.returns?.find(row => row.status === 'pending')
  const [quantity, setQuantity] = useState(1)
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submitting = useRef(false)

  async function requestReturn(event) {
    event.preventDefault()
    if (submitting.current || quantity < 1 || quantity > remaining) return
    submitting.current = true
    setBusy(true)
    setError('')
    try {
      const updated = await portalRequest(`${rentalPath}${order.order_id}/return/`, {
        body: { line_id: item.line_id, quantity },
      })
      onUpdated(updated)
      setOpen(false)
      setQuantity(1)
    } catch (err) {
      setError(err.message || 'Could not request return. Refresh your orders first.')
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  return (
    <li className="xs-order-item-detail">
      <strong>{item.name}</strong>
      <span>Requested: {item.requested_quantity ?? item.quantity}</span>
      {item.confirmed_quantity != null && (
        <span>Confirmed: {item.confirmed_quantity} · Returned: {item.returned_quantity} · Still rented: {remaining}</span>
      )}
      {item.returns?.map(row => (
        <span key={row.id} className="xs-return-status">
          Return {row.status === 'confirmed' ? 'confirmed' : row.status === 'rejected' ? 'declined' : 'pending'}: {row.quantity} unit(s)
          {row.reviewed_at ? ` · ${formatDate(row.reviewed_at)}` : ''}
          {row.reason ? ` · ${row.reason}` : ''}
        </span>
      ))}
      {order.status === 'confirmed' && remaining > 0 && !pending && (
        open ? (
          <form className="xs-return-form" onSubmit={requestReturn}>
            <label>Quantity to return
              <input type="number" min="1" max={remaining} value={quantity}
                onChange={event => setQuantity(Number(event.target.value))} required />
            </label>
            <div className="xs-return-actions">
              <button className="xs-add" type="submit" disabled={busy || quantity < 1 || quantity > remaining}>Request return</button>
              <button type="button" className="xs-clear" disabled={busy} onClick={() => { setOpen(false); setError('') }}>Cancel</button>
            </div>
            {error && <p role="alert">{error}</p>}
          </form>
        ) : <button type="button" className="xs-add" onClick={() => { setQuantity(1); setOpen(true) }}>Request return</button>
      )}
    </li>
  )
}

export default function ExtraServicesPage() {
  const [params] = useSearchParams()
  const [attempt, setAttempt] = useState(0)
  return <RentalPage key={attempt} showOrders={params.get('view') === 'orders'}
    reload={() => setAttempt(value => value + 1)} />
}

function RentalPage({ showOrders, reload }) {
  const { theme = 'light' } = useOutletContext() ?? {}
  const [service, setService] = useState('rentals')
  const [upcomingOpen, setUpcomingOpen] = useState(false)
  const servicesRef = useRef(null)
  const stackOriginRef = useRef(null)
  const upcomingTriggerRef = useRef(null)
  const closingRef = useRef(false)
  const panelTopRef = useRef(null)
  const panelAnimationRef = useRef(null)
  const lastLockedService = SERVICES.findLast(item => item.locked)

  async function toggleUpcoming(event) {
    if (closingRef.current) return

    if (!upcomingOpen) {
      stackOriginRef.current = event.currentTarget.getBoundingClientRect()
      const panel = servicesRef.current?.nextElementSibling
      panelTopRef.current = panel?.getBoundingClientRect().top ?? null
      setUpcomingOpen(true)
      return
    }

    closingRef.current = true

    const cards = Array.from(servicesRef.current.querySelectorAll('.xs-locked-card'))
    const currentRects = cards.map(card => card.getBoundingClientRect())

    cards.forEach(card => card.getAnimations().forEach(animation => animation.cancel()))

    const rests = cards.map(card => card.getBoundingClientRect())
    const origin = rests[0]

    const animations = cards.map((card, index) => {
      const current = currentRects[index]
      const rest = rests[index]
      const x = origin.left - rest.left + Math.min(index, 2) * 5
      const y = origin.top - rest.top

      return card.animate(
        [
          {
            transform: `translate(${current.left - rest.left}px, ${current.top - rest.top}px)`,
            opacity: 1,
          },
          { offset: 0.72, opacity: 1 },
          { transform: `translate(${x}px, ${y}px)`, opacity: 0.25 },
        ],
        {
          duration: 540,
          delay: (cards.length - 1 - index) * 32,
          easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
          fill: 'both',
        },
      )
    })

    await Promise.allSettled(animations.map(animation => animation.finished))

    const panel = servicesRef.current?.nextElementSibling
    if (!panel) return

    panelTopRef.current = panel.getBoundingClientRect().top
    setUpcomingOpen(false)
  }

  useLayoutEffect(() => {
    const previousTop = panelTopRef.current
    panelTopRef.current = null

    const panel = servicesRef.current?.nextElementSibling
    if (panel && previousTop !== null) {
      panelAnimationRef.current?.cancel()
      const distance = previousTop - panel.getBoundingClientRect().top

      if (distance) {
        panelAnimationRef.current = panel.animate(
          [{ transform: `translateY(${distance}px)` }, { transform: 'translateY(0)' }],
          {
            duration: upcomingOpen ? 360 : 420,
            easing: upcomingOpen
              ? 'cubic-bezier(0.23, 1, 0.32, 1)'
              : 'cubic-bezier(0.4, 0, 0.2, 1)',
            fill: 'backwards',
          },
        )
      }
    }

    if (!upcomingOpen) {
      if (closingRef.current) {
        closingRef.current = false

        const trigger = upcomingTriggerRef.current
        trigger?.animate(
          [{ opacity: 0.25 }, { opacity: 1 }],
          { duration: 160, easing: 'ease-out' },
        )
        trigger?.focus({ preventScroll: true })
      }
      return
    }

    const origin = stackOriginRef.current
    if (!origin) return
    stackOriginRef.current = null

    const cards = Array.from(servicesRef.current.querySelectorAll('.xs-locked-card'))
    const offsets = Array.from(cards, (card, index) => {
      const target = card.getBoundingClientRect()

      return {
        card,
        x: origin.left - target.left + Math.min(index, 2) * 5,
        y: origin.top - target.top,
      }
    })

    const animations = offsets.map(({ card, x, y }, index) =>
      card.animate(
        [
          { transform: `translate(${x}px, ${y}px)` },
          { transform: 'translate(0px, 0px)' },
        ],
        {
          duration: 900,
          delay: index * 120,
          easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
          fill: 'backwards',
        },
      ),
    )

    return () => animations.forEach(animation => animation.cancel())
  }, [upcomingOpen])
  const [view, setView] = useState(showOrders ? 'history' : 'rent')
  const rentalsViewRef = useSegmentGlide(service, view)
  const [cart, setCart] = useState(new Map())
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('All')
  const [items, setItems] = useState([])
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [problem, setProblem] = useState('')
  const [sending, setSending] = useState(false)
  const submitting = useRef(false)

  useEffect(() => {
    let active = true
    portalRequest(rentalPath).then(data => {
      if (!active) return
      setItems(data.items)
      setOrders(data.orders)
      setLoading(false)
    }).catch(() => {
      if (active) setProblem('Could not load rental items and orders. Please try again.')
    })
    return () => { active = false }
  }, [])
  const [placed, setPlaced] = useState(null)
  const [statusFilter, setStatusFilter] = useState('all')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')

  function openOrders() {
    setDateFrom('')
    setDateTo('')
    setStatusFilter('all')
    setView('history')
  }

  function setQuantity(id, quantity) {
    setCart(current => {
      const next = new Map(current)
      if (quantity <= 0) next.delete(id)
      else next.set(id, quantity)

      return next
    })
  }

  const categories = useMemo(
    () => [...new Set(['All', ...items.map(item => item.category)])],
    [items],
  )
  const selected = items.filter(item => cart.get(item.id) > 0)
  const totalQuantity = selected.reduce((sum, item) => sum + cart.get(item.id), 0)

  const shown = items.filter(
    item =>
      (category === 'All' || item.category === category) &&
      `${item.name} ${item.category} ${item.description}`.toLowerCase().includes(query.trim().toLowerCase())
  )

  async function requestRental() {
    if (!selected.length || submitting.current || problem) return
    submitting.current = true
    setSending(true)
    const body = { items: selected.map(({ id }) => ({ id, quantity: cart.get(id) })) }
    try {
      const order = await portalRequest(rentalPath, { body })
      setOrders(current => [order, ...current])
      setCart(new Map())
      setPlaced(order)
    } catch (error) {
      setProblem(error.status === 400
        ? 'The requested quantities are unavailable. Refresh rentals to check stock and select items again.'
        : 'We could not verify your request. Refresh rentals and check Orders before trying again.')
    } finally {
      submitting.current = false
      setSending(false)
    }
  }

  const dated = orders.filter(order => inDateRange(order.ordered_on, dateFrom, dateTo))
  const counts = {
    all: dated.length,
    processing: dated.filter(order => order.status === 'processing').length,
    confirmed: dated.filter(order => order.status === 'confirmed').length,
    rejected: dated.filter(order => order.status === 'rejected').length,
    completed: dated.filter(order => order.status === 'completed').length,
  }
  const visibleOrders = dated
    .filter(order => statusFilter === 'all' || order.status === statusFilter)
    .sort((a, b) => new Date(b.ordered_on) - new Date(a.ordered_on) || b.order_id - a.order_id)

  return (
    <div className="sv-page" data-theme={theme}>
      <div className="sv-main">
        <main className="sv-content" id="extras-content" tabIndex={-1}>
          <div className="sv-heading">
            <div>
              <h1>Rentals & Other Services</h1>
              <p>Rentals are open now, the others are coming soon.</p>
            </div>
          </div>

          <div className="xs-service-picker" ref={servicesRef}>
            <div className="xs-services" role="tablist" aria-label="Extra services">
              {SERVICES.filter(item => upcomingOpen || !item.locked).map(({ id, title, text, icon: Icon, locked }) => {
                const card = (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    className="xs-service"
                    aria-selected={service === id}
                    aria-disabled={locked || undefined}
                    disabled={locked}
                    onClick={() => setService(id)}
                  >
                    <span className="xs-service-icon"><Icon size={22} aria-hidden="true" /></span>
                    <span className="xs-service-text">
                      <strong>{title}</strong>
                      <small>{locked ? 'Coming soon' : text}</small>
                    </span>
                    {locked && <LockSimpleIcon className="xs-service-lock" size={16} aria-hidden="true" />}
                  </button>
                )

                if (!locked) return card

                return (
                  <div className="xs-locked-card" key={id}>
                    {card}
                    {id === lastLockedService?.id && (
                      <button
                        type="button"
                        className="xs-upcoming-arrow xs-upcoming-close"
                        aria-label="Collapse upcoming services"
                        onClick={toggleUpcoming}
                      />
                    )}
                  </div>
                )
              })}
            </div>

            {!upcomingOpen && (
              <button
                ref={upcomingTriggerRef}
                type="button"
                className="xs-upcoming-trigger"
                aria-expanded={false}
                onClick={toggleUpcoming}
              >
                Upcoming Services
                <span className="xs-upcoming-arrow" aria-hidden="true" />
              </button>
            )}
          </div>

          {service === 'rentals' && (
            <section className="xs-panel" aria-label="Rentals">
              <header className="xs-panel-head">
                <div>
                  <h2>Rentals</h2>
                  <p>Request items from your region. Stock is reserved when our team confirms your order.</p>
                </div>

                <div ref={rentalsViewRef} className="xs-switch" role="group" aria-label="Rentals view">
                  <button type="button" aria-pressed={view === 'rent'} onClick={() => setView('rent')}>
                    <PackageIcon size={17} aria-hidden="true" /> Rent items
                  </button>
                  <button type="button" aria-pressed={view === 'history'} onClick={openOrders} disabled={sending}>
                    <ClipboardTextIcon size={17} aria-hidden="true" /> Orders
                    {!loading && <span>{orders.length}</span>}
                  </button>
                </div>
              </header>

              {problem && (
                <div className="sv-message" role="alert">
                  <p>{problem}</p>
                  <button className="sv-action" type="button" onClick={reload}>Refresh rentals</button>
                </div>
              )}
              {loading ? (
                !problem && <p className="xs-empty" role="status">Loading rentals…</p>
              ) : view === 'rent' ? (

                <div className="xs-rent" inert={sending} aria-busy={sending}>
                  <div className="xs-catalog">
                    <label className="xs-search">
                      <span className="sv-sr">Search items</span>
                      <MagnifyingGlassIcon size={19} aria-hidden="true" />
                      <input
                        type="search"
                        placeholder="Search tools and equipment"
                        value={query}
                        onChange={event => setQuery(event.target.value)}
                      />
                    </label>

                    <CategorySegments
                      categories={categories}
                      category={category}
                      onChange={setCategory}
                    />

                    {shown.length ? (
                      <ul className="xs-items">
                        {shown.map(item => (
                          <ItemRow key={item.id} item={item} quantity={cart.get(item.id) || 0} onChange={setQuantity} />
                        ))}
                      </ul>
                    ) : (
                      <p className="xs-empty">{items.length
                        ? 'No items match your search.'
                        : 'No rental items are currently available in your region.'}</p>
                    )}
                  </div>

                  <section className="xs-ticket" aria-label="Your rental">
                    <h3>Your rental</h3>

                    {selected.length ? (
                      <ul className="xs-ticket-lines">
                        {selected.map(item => (
                          <li key={item.id}>
                            <span>{item.name}</span>
                            <b>× {cart.get(item.id)}</b>
                            <button type="button" aria-label={`Remove ${item.name}`} onClick={() => setQuantity(item.id, 0)}>
                              <XIcon size={14} aria-hidden="true" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="xs-ticket-empty">Nothing selected yet. Add items from the list.</p>
                    )}

                    <div className="xs-ticket-total">
                      <span>Total items</span>
                      <strong>{totalQuantity}</strong>
                    </div>

                    <button className="sv-primary" type="button" disabled={!totalQuantity || sending || Boolean(problem)} onClick={requestRental}>
                      <CheckCircleIcon size={18} aria-hidden="true" /> {sending ? 'Submitting…' : 'Request rental'}

                    </button>
                    {totalQuantity > 0 && (
                      <button className="xs-clear" type="button" onClick={() => setCart(new Map())}>
                        Clear all
                      </button>
                    )}
                  </section>
                </div>
              ) : (
                <div className="xs-history">
                  <div className="xs-history-bar">
                    <OrderStatusSegments
                      statusFilter={statusFilter}
                      counts={counts}
                      onChange={setStatusFilter}
                    />

                    <details className="sv-date-filters">
                      <summary>
                        <CalendarBlankIcon size={15} aria-hidden="true" />
                        <span>Filter by date{(dateFrom || dateTo) && ' · Active'}</span>
                      </summary>
                      <div className="sv-date-filters-body">
                        <DateRangeFilter
                          label="Order date"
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

                  {visibleOrders.length ? (
                    <ol className="xs-timeline">
                      {visibleOrders.map(order => (
                        <li key={order.id} data-status={order.status}>
                          <span className="xs-dot" aria-hidden="true" />
                          <div className="xs-order">
                            <div className="xs-order-head">
                              <h3>{order.id}</h3>
                              <span className="xs-pill" data-status={order.status}>
                                {STATUS[order.status].label}
                              </span>
                              <span className="xs-order-date">
                                <CalendarBlankIcon size={14} aria-hidden="true" />
                                {formatDate(order.ordered_on)}
                              </span>
                            </div>

                            {order.completed_at && <p className="xs-order-note">Returned in full: {formatDate(order.completed_at)}</p>}
                            <ul className="xs-order-items xs-order-items--detail">
                              {order.items.map(item => (
                                <RentalOrderItem key={item.id} order={order} item={item}
                                  onUpdated={updated => setOrders(current => current.map(row => row.id === updated.id ? updated : row))} />
                              ))}
                            </ul>

                            <p className="xs-order-note">
                              {order.status === 'rejected'
                                ? order.reason || 'Please contact our team.'
                                : STATUS[order.status].note}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="xs-empty">{orders.length ? 'No orders match these filters.' : 'No rental orders yet.'}</p>
                  )}
                </div>
              )}
            </section>
          )}

          <div className="portal-page-footer-space" aria-hidden="true" />
        </main>

        {placed && (
          <ConfirmDialog order={placed} onClose={() => setPlaced(null)} onHistory={openOrders} />
        )}
      </div>
    </div>
  )
}
