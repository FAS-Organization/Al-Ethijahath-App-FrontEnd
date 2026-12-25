import { Suspense, useContext, useLayoutEffect, useRef } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { BellIcon, LightningIcon } from '@phosphor-icons/react'
import { CustomerFeed } from '../api/customerFeedContext'
import CustomerNavbar from './CustomerNavbar'
import PortalChat from './PortalChat'
import PortalThemeToggle from './PortalThemeToggle'
// Shared top bar styles are needed on direct links to every portal page.
import '../pages/DashboardPage.css'

export default function CustomerPortalLayout({ theme, onToggleTheme, serviceOnly = false, onSignOut, user }) {
  const { pathname } = useLocation()
  const scrollPositions = useRef(new Map())

  useLayoutEffect(() => {
    const previous = window.history.scrollRestoration
    window.history.scrollRestoration = 'manual'

    return () => {
      window.history.scrollRestoration = previous
    }
  }, [])

  useLayoutEffect(() => {
    const top = scrollPositions.current.get(pathname) ?? 0
    window.scrollTo({ top, left: 0, behavior: 'instant' })

    function rememberScroll() {
      scrollPositions.current.set(pathname, window.scrollY)
    }

    window.addEventListener('scroll', rememberScroll, { passive: true })

    return () => {
      window.removeEventListener('scroll', rememberScroll)
    }
  }, [pathname])
  const notifications = useContext(CustomerFeed)?.data
  const unread = notifications?.unread_count

  return (
    <>
      <CustomerNavbar
        companyName={user.company_name || user.email}
        customerName={user.name || user.email}
        theme={theme}
        enabledPages={serviceOnly ? ['services'] : undefined}
        serviceOnly={serviceOnly}
        onSignOut={onSignOut}
      >
        <div className="ed-top-actions">
          <a
            className="ed-dispatch"
            inert={serviceOnly}
            href="https://www.alethijahath.com/#dispatch-form"
            target="_blank"
            rel="noopener noreferrer"
          >
            <LightningIcon size={17} weight="fill" aria-hidden="true" />
            <span className="ed-dispatch-label">
              <span>Emergency</span>{' '}
              <span className="ed-dispatch-second-line">dispatch</span>
            </span>
            <span className="ed-sr-only"> (opens in a new tab)</span>
          </a>

          <Link
            className="ed-icon-button"
            inert={serviceOnly}
            to="/notifications"
            aria-label={unread == null ? "Notifications" : `Notifications, ${unread} unread`}
          >
            <BellIcon size={21} aria-hidden="true" />
            {unread > 0 && (
              <span className="ed-notification-count">{unread > 99 ? '99+' : unread}</span>
            )}
          </Link>

          <PortalThemeToggle theme={theme} onToggleTheme={onToggleTheme} />
        </div>
      </CustomerNavbar>

      <div className="ae-nav-content">
        <Suspense fallback={
          <div className="portal-route-loading" data-theme={theme}>
            <div role="status" className="portal-route-loading-panel">Loading page…</div>
          </div>
        }>
          <Outlet context={{ theme }} />
        </Suspense>
      </div>

      {!serviceOnly && <PortalChat />}
    </>
  )
}
