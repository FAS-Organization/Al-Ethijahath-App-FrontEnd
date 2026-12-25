import { useContext, useEffect, useId, useRef, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import {
  SquaresFourIcon, PackageIcon, TruckIcon, WrenchIcon, CalendarBlankIcon,
  FileTextIcon, ReceiptIcon, FolderOpenIcon, BellIcon,
  UserCircleIcon, HeadsetIcon, SignOutIcon, XIcon,
  WhatsappLogoIcon, EnvelopeSimpleIcon, PhoneCallIcon, ArrowUpRightIcon,
} from '@phosphor-icons/react'
import { CustomerFeed } from '../api/customerFeedContext'
import './CustomerNavbar.css'


// Frontend destinations, not Django API endpoints.
// Enable each destination only after its page is connected to your router.
const CUSTOMER_NAV_ITEMS = [
  { id: 'overview', label: 'Overview', to: '/dashboard', icon: SquaresFourIcon, end: true },
  { id: 'equipment', label: 'My equipment', to: '/equipment', icon: TruckIcon },
  { id: 'services', label: 'Service jobs', to: '/services', icon: WrenchIcon },
  { id: 'maintenance', label: 'AMC & service', to: '/maintenance', icon: CalendarBlankIcon },
  { id: 'quotations', label: 'Inspections & quotations', to: '/quotations', icon: FileTextIcon },
  { id: 'billing', label: 'Invoices & payments', to: '/billing', icon: ReceiptIcon },
  { id: 'extras', label: 'Rentals & Services', to: '/extras', icon: PackageIcon },
  { id: 'documents', label: 'Reports & documents', to: '/documents', icon: FolderOpenIcon },
  { id: 'notifications', label: 'Notifications', to: '/notifications', icon: BellIcon },
  { id: 'account', label: 'My account', to: '/account', icon: UserCircleIcon },
]
const INITIAL_PAGES = [
  'overview',
  'equipment',
  'quotations',
  'services',
  'maintenance',
  'billing',
  'extras',
  'documents',
  'notifications',
  'account',
]

// Support contact details shown in the Support pop-up.
const SUPPORT_PHONE_DISPLAY = '+966 50 937 4109'
const SUPPORT_PHONE_LINK = '+966509374109'
const SUPPORT_EMAIL = 'info@alethijahath.com'

/** Render once within BrowserRouter, outside individual page contents.
 * onSignOut must await your real logout request and clear authenticated state.
 * No session, identity, badge counts, or backend endpoints are fabricated here.
 */
export default function CustomerNavbar({
  companyName,
  customerName,
  unreadCount = 0,
  enabledPages = INITIAL_PAGES,
  serviceOnly = false,
  onSignOut,
  theme = 'light',
  children,
}) {
  const [open, setOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [error, setError] = useState('')
  const [topbarScroll, setTopbarScroll] = useState({ key: null, hidden: false })
  const topbarRef = useRef(null)
  const rootRef = useRef(null)
  const supportRef = useRef(null)
  const toggleRef = useRef(null)
  const focusDrawer = useRef(false)
  const busyRef = useRef(false)
  const menuId = useId()
  const location = useLocation()
  const [openedAt, setOpenedAt] = useState(null)
  // Route changes also close the disclosure, including browser Back/Forward.
  const expanded = open && openedAt === location.key
  const feed = useContext(CustomerFeed)
  const badgeCount = feed ? feed.data?.unread_count : unreadCount
  const count = Number.isFinite(badgeCount) ? Math.max(0, Math.floor(badgeCount)) : 0

  useEffect(() => {
    let previousY = Math.max(0, window.scrollY)
    let hidden = false

    function handleScroll() {
      const y = Math.max(0, window.scrollY)
      const delta = y - previousY

      if (y <= 0) {
        hidden = false
      } else if (Math.abs(delta) < 4) {
        return
      } else {
        hidden = delta > 0 && y >= (topbarRef.current?.offsetHeight ?? 0)
      }

      previousY = y
      setTopbarScroll(current =>
        current.key === location.key && current.hidden === hidden
          ? current
          : { key: location.key, hidden },
      )
    }

    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [location.key])

  useEffect(() => {
    if (!expanded) return
    let frame
    if (focusDrawer.current) {
      const close = rootRef.current?.querySelector('.ae-nav__drawer-close')
      function focusWhenVisible() {
        if (!close?.isConnected || document.activeElement !== toggleRef.current) return

        if (getComputedStyle(close).visibility === 'visible') {
          close.focus({ preventScroll: true })
        } else if (close.getClientRects().length) {
          frame = requestAnimationFrame(focusWhenVisible)
        }
      }
      focusWhenVisible()
      focusDrawer.current = false
    }
    function dismiss(event) {
      if (document.querySelector('.portal-signout-dialog[open]')) return
      if (
        !rootRef.current?.contains(event.target) &&
        !toggleRef.current?.contains(event.target)
      ) {
        setOpen(false)
      }
    }
    function escape(event) {
      if (event.key === 'Escape' && !document.querySelector('.portal-signout-dialog[open]')) {
        setOpen(false)
        toggleRef.current?.focus()
      }
    }
    const desktop = window.matchMedia('(min-width: 1024px)')
    function resize(event) { if (event.matches) setOpen(false) }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    document.addEventListener('keydown', escape)
    desktop.addEventListener('change', resize)
    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame)
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
      document.removeEventListener('keydown', escape)
      desktop.removeEventListener('change', resize)
    }
  }, [expanded])

  async function signOut() {
    if (!onSignOut || busyRef.current) return
    busyRef.current = true
    setSigningOut(true)
    setError('')
    try {
      if (await onSignOut() !== false) setOpen(false)
    } catch {
      setError('Could not sign out. Please try again.')
    } finally {
      busyRef.current = false
      setSigningOut(false)
    }
  }
  function openSupport() {
    setOpen(false)
    const dialog = supportRef.current
    if (!dialog || dialog.open) return
    delete dialog.dataset.closing
    dialog.showModal()
  }

  function closeSupport() {
    const dialog = supportRef.current
    if (!dialog?.open || dialog.dataset.closing) return

    dialog.dataset.closing = 'true'

    setTimeout(() => {
      dialog.close()
      delete dialog.dataset.closing
    }, 200)
  }

  function openSupportChat() {
    const supportDialog = supportRef.current
    if (!supportDialog?.open || supportDialog.dataset.closing) return

    const chatDialog = document.getElementById('portal-chat-dialog')
    if (!(chatDialog instanceof HTMLDialogElement)) return

    supportDialog.addEventListener('close', () => {
      if (!chatDialog.open) chatDialog.showModal()
    }, { once: true })

    closeSupport()
  }
  return (
    <>
      <aside ref={rootRef} className="ae-nav" data-theme={theme} aria-label="Customer portal navigation">
        <div id={menuId} className="ae-nav__body" data-open={expanded}>
          <div className="ae-nav__header">
            <NavLink className="ae-nav__brand" to="/dashboard" aria-label="Al Ethijahath customer overview"
              inert={serviceOnly} onClick={() => setOpen(false)}>
              <img
                src={theme === 'dark' ? '/images/logo-dark.webp' : '/images/logo.webp'}
                alt="Al Ethijahath"
                width="160"
                height="50"
              />
            </NavLink>
            <button
              type="button"
              className="ae-nav__toggle ae-nav__drawer-close"
              aria-label="Close navigation"
              onClick={() => {
                setOpen(false)
                toggleRef.current?.focus()
              }}
            >
              <XIcon size={24} aria-hidden="true" />
            </button>
          </div>
          <div className="ae-nav__identity">
            <strong>{companyName || 'Customer portal'}</strong>
            {customerName ? <span>{customerName}</span> : null}
          </div>

          <nav aria-label="Customer pages">
            <ul className="ae-nav__links">
              {CUSTOMER_NAV_ITEMS.map(({ id, label, to, icon: Icon, end }) => {
                const content = <>
                  <span className="ae-nav__link-icon" aria-hidden="true">
                    <Icon size={20} />
                  </span>
                  <span className="ae-nav__link-label">{label}</span>
                  {id === 'notifications' && count > 0 ? (
                    <span className="ae-nav__badge" aria-label={`${count} unread notifications`}>
                      {count > 99 ? '99+' : count}
                    </span>
                  ) : null}
                </>
                return (
                  <li key={id}>
                    {enabledPages.includes(id) ? (
                      <NavLink to={to} end={end} onClick={() => setOpen(false)}
                        className={({ isActive }) => `ae-nav__link${isActive ? ' is-active' : ''}`}>
                        {content}
                      </NavLink>
                    ) : (
                      <span className="ae-nav__link ae-nav__link--unavailable" aria-disabled="true"
                        title={serviceOnly ? 'Locked for service-only access' : 'This page is not connected yet'}>
                        {content}<span className="ae-nav__sr">{serviceOnly ? ' (locked)' : ' (not available yet)'}</span>
                      </span>
                    )}
                  </li>
                )
              })}
            </ul>
          </nav>

          <div className="ae-nav__footer">
            <button type="button" className="ae-nav__link" onClick={openSupport} disabled={serviceOnly}
              aria-haspopup="dialog">
              <HeadsetIcon size={21} aria-hidden="true" /><span>Support</span>
            </button>
            {onSignOut ? (
              <button type="button" className="ae-nav__link" onClick={signOut}
                disabled={signingOut} aria-busy={signingOut}>
                <SignOutIcon size={21} aria-hidden="true" />
                <span>{signingOut ? 'Signing out…' : 'Sign out'}</span>
              </button>
            ) : null}
            {error ? <p className="ae-nav__error" role="alert">{error}</p> : null}
          </div>
        </div>
        <dialog
          ref={supportRef}
          className="ae-support"
          aria-labelledby="ae-support-title"
          onCancel={event => { event.preventDefault(); closeSupport() }}
          onClick={event => { if (event.target === event.currentTarget) closeSupport() }}
        >
          <div className="ae-support__panel">
            <div className="ae-support__head">
              <h2 id="ae-support-title">Support</h2>
              <button
                type="button"
                className="ae-support__close"
                onClick={closeSupport}
                aria-label="Close support"
              >
                <XIcon size={18} aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              className="ae-ai"
              onClick={openSupportChat}
              aria-haspopup="dialog"
              aria-controls="portal-chat-dialog"
            >
              <svg
                className="ae-ai__icon"
                width="22"
                height="22"
                viewBox="0 0 256 256"
                fill="currentColor"
                aria-hidden="true"
              >
                <path className="ae-ai__star ae-ai__star--large" d="M208,144a15.78,15.78,0,0,1-10.42,14.94L146,178l-19,51.62a15.92,15.92,0,0,1-29.88,0L78,178l-51.62-19a15.92,15.92,0,0,1,0-29.88L78,110l19-51.62a15.92,15.92,0,0,1,29.88,0L146,110l51.62,19A15.78,15.78,0,0,1,208,144Z" />
                <path
                  className="ae-ai__star ae-ai__star--upper"
                  d="M152,48h16V64a8,8,0,0,0,16,0V48h16a8,8,0,0,0,0-16H184V16a8,8,0,0,0-16,0V32H152a8,8,0,0,0,0,16Z"
                />
                <path
                  className="ae-ai__star ae-ai__star--right"
                  d="M240,80h-8V72a8,8,0,0,0-16,0v8h-8a8,8,0,0,0,0,16h8v8a8,8,0,0,0,16,0V96h8a8,8,0,0,0,0-16Z"
                />
              </svg>
              <span className="ae-ai__text">
                <strong>Ask Al Ethijahath Ai</strong>
                <span>Invoices &amp; service</span>
              </span>
            </button>

            <ul className="ae-support__list">
              <li>
                <a className="ae-support__item" href={`https://wa.me/${SUPPORT_PHONE_LINK.replace('+', '')}`}
                  target="_blank" rel="noopener noreferrer">
                  <span className="ae-support__icon"><WhatsappLogoIcon size={26} weight="fill" aria-hidden="true" /></span>
                  <span className="ae-support__label">
                    <strong>WhatsApp</strong>
                    <span>{SUPPORT_PHONE_DISPLAY}</span>
                  </span>
                  <ArrowUpRightIcon className="ae-support__arrow" size={18} aria-hidden="true" />
                  <span className="ae-nav__sr"> (opens WhatsApp in a new tab)</span>
                </a>
              </li>
              <li>
                <a className="ae-support__item" href={`mailto:${SUPPORT_EMAIL}`}>
                  <span className="ae-support__icon"><EnvelopeSimpleIcon size={26} weight="fill" aria-hidden="true" /></span>
                  <span className="ae-support__label">
                    <strong>Email</strong>
                    <span>{SUPPORT_EMAIL}</span>
                  </span>
                  <ArrowUpRightIcon className="ae-support__arrow" size={18} aria-hidden="true" />
                </a>
              </li>
              <li>
                <a className="ae-support__item" href={`tel:${SUPPORT_PHONE_LINK}`}>
                  <span className="ae-support__icon"><PhoneCallIcon size={26} weight="fill" aria-hidden="true" /></span>
                  <span className="ae-support__label">
                    <strong>Call us</strong>
                    <span>{SUPPORT_PHONE_DISPLAY}</span>
                  </span>
                  <ArrowUpRightIcon className="ae-support__arrow" size={18} aria-hidden="true" />
                </a>
              </li>
            </ul>
          </div>
        </dialog>
      </aside>
      <header
        ref={topbarRef}
        className="ed-topbar portal-topbar ae-nav-content"
        data-theme={theme}
        data-scroll-hidden={!expanded && topbarScroll.key === location.key && topbarScroll.hidden}
      >
        <span className="ae-nav__toggle-slot">
          <button ref={toggleRef} type="button" className="ae-nav__toggle"
            aria-expanded={expanded} aria-controls={menuId}
            aria-label={expanded ? 'Close navigation' : 'Open navigation'}
            onClick={event => {
              focusDrawer.current = !expanded && event.detail === 0
              setOpenedAt(location.key)
              setOpen(!expanded)
            }}>
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M4 6h16M4 12h12M4 18h8"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </span>
        {children}
      </header>
    </>
  )
}
