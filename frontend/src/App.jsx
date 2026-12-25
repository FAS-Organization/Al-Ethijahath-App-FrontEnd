import { CustomerFeedProvider } from './api/customerFeed'
import * as auth from './api/portalAuth'

import {
  BrowserRouter,
  Navigate,
  Routes,
  Route,
  useLocation,
} from 'react-router-dom'

import { lazy, Suspense, useEffect, useSyncExternalStore, useState, useRef } from 'react'
import { SignOutIcon } from '@phosphor-icons/react'
import './PortalSession.css'
import ErrorBoundary from './components/ErrorBoundary'
import ErrorPage, { ErrorPreviewPage } from './components/ErrorPage'
import SignupPage from './pages/SignupPage'

const CustomerPortalLayout = lazy(() => import('./components/CustomerPortalLayout'))

const NotificationsPage = lazy(() => import('./pages/NotificationsPage'))
const DashboardPage = lazy(() => import('./pages/DashboardPage'))
const EquipmentPage = lazy(() => import('./pages/EquipmentPage'))
const QuotationsPage = lazy(() => import('./pages/QuotationsPage'))
const AmcSchedulePage = lazy(() => import('./pages/AmcSchedulePage'))
const ServicesPage = lazy(() => import('./pages/ServicesPage'))
const InvoicesPage = lazy(() => import('./pages/InvoicesPage'))
const ExtraServicesPage = lazy(() => import('./pages/ExtraServicesPage'))
const DocumentsPage = lazy(() => import('./pages/DocumentsPage'))
const AccountPage = lazy(() => import('./pages/AccountPage'))


const THEME_KEY = 'ethijahath-dashboard-theme'

function initialTheme() {
  try {
    return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

function PortalStartup({ theme, problem }) {
  return (
    <main className="portal-startup" data-theme={theme} role={problem ? 'alert' : 'status'}>
      <div className="portal-startup-inner">
        <img className="portal-startup-logo" src={theme === 'dark' ? '/images/logo-dark.webp' : '/images/logo.webp'} alt="Al Ethijahath" />
        {!problem && <span className="portal-startup-spinner" aria-hidden="true" />}
        <p>{problem || 'Opening your portal…'}</p>
        {problem && <button type="button" onClick={() => window.location.reload()}>Retry</button>}
      </div>
    </main>
  )
}

function useSignOutConfirmation(sessionEmail, routeKey) {
  const dialog = useRef(null)
  const pending = useRef(null)

  useEffect(() => {
    const current = dialog.current
    return () => {
      pending.current?.(false)
      pending.current = null
      if (current?.open) current.close()
    }
  }, [sessionEmail, routeKey])

  function requestSignOut() {
    if (!dialog.current || pending.current) return Promise.resolve(false)
    dialog.current.showModal()
    return new Promise(resolve => { pending.current = resolve })
  }

  function finish(confirmed) {
    const resolve = pending.current
    pending.current = null
    if (!resolve) return
    dialog.current?.close()
    if (!confirmed) {
      resolve(false)
      return
    }
    auth.logout().then(() => resolve(true), () => resolve(false))
  }

  return { dialogRef: dialog, requestSignOut, finish }
}

function SignOutDialog({ theme, dialogRef, finish }) {
  return (
    <dialog ref={dialogRef} className="portal-signout-dialog" data-theme={theme}
      aria-labelledby="portal-signout-title" aria-describedby="portal-signout-description"
      onCancel={event => { event.preventDefault(); finish(false) }}
      onClick={event => { if (event.target === event.currentTarget) finish(false) }}>
      <div className="portal-signout-panel">
        <span className="portal-signout-symbol"><SignOutIcon size={24} aria-hidden="true" /></span>
        <h2 id="portal-signout-title">Sign out of your account?</h2>
        <p id="portal-signout-description">You’ll need to sign in again to access your customer portal.</p>
        <div className="portal-signout-actions">
          <button type="button" className="portal-signout-cancel" autoFocus onClick={() => finish(false)}>Stay signed in</button>
          <button type="button" className="portal-signout-confirm" onClick={() => finish(true)}>Sign out</button>
        </div>
      </div>
    </dialog>
  )
}

function AppRoutes() {
  const location = useLocation()
  const user = useSyncExternalStore(auth.subscribe, auth.currentUser)
  const { dialogRef, requestSignOut, finish } = useSignOutConfirmation(user?.email, location.key)
  const logoutNotice = useSyncExternalStore(auth.subscribe, auth.currentLogoutNotice)
  const [ready, setReady] = useState(() => Boolean(auth.currentUser()))
  const [problem, setProblem] = useState('')
  useEffect(() => {
    if (auth.currentUser()) return
    let mounted = true
    auth.restore().then(() => { if (mounted) setReady(true) })
      .catch(() => { if (mounted) setProblem('Could not reach the portal. Check your connection.') })
    return () => { mounted = false }
  }, [])
  const [theme, setTheme] = useState(initialTheme)
  function toggleTheme() {
    setTheme(current => current === 'light' ? 'dark' : 'light')
  }

  useEffect(() => {
    try {
      localStorage.setItem(THEME_KEY, theme)
    } catch {
      // Theme switching also works without storage.
    }
  }, [theme])

  if (!ready) return <PortalStartup theme={theme} problem={problem} />
  if (!user) return (
    <Routes>
      <Route path="/" element={<SignupPage theme={theme} onToggleTheme={toggleTheme} onLogin={auth.login} onRegister={auth.register} logoutNotice={logoutNotice} />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
  if (user.role === 'service_requester') {
    return (
      <ErrorBoundary resetKey={location.pathname}>
        <SignOutDialog theme={theme} dialogRef={dialogRef} finish={finish} />
        <Routes>
          <Route element={
            <CustomerPortalLayout
              theme={theme}
              onToggleTheme={toggleTheme}
              serviceOnly
              onSignOut={requestSignOut} user={user}
            />
          }>
            <Route path="/services" element={<ServicesPage serviceOnly />} />
          </Route>
          <Route path="*" element={<Navigate to="/services" replace />} />
        </Routes>
      </ErrorBoundary>
    )
  }

  return (
    <ErrorBoundary resetKey={location.pathname}>
      <SignOutDialog theme={theme} dialogRef={dialogRef} finish={finish} />
      <Routes>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />

        <Route element={<CustomerPortalLayout theme={theme} onToggleTheme={toggleTheme} onSignOut={requestSignOut} user={user} />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/equipment" element={<EquipmentPage />} />
          <Route path="/services" element={<ServicesPage />} />
          <Route path="/quotations" element={<QuotationsPage />} />
          <Route path="/maintenance" element={<AmcSchedulePage />} />
          <Route path="/billing" element={<InvoicesPage />} />
          <Route path="/extras" element={<ExtraServicesPage />} />    
          <Route path="/documents" element={<DocumentsPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/account" element={
            <AccountPage onSignOut={requestSignOut} />
          } />
        </Route>

        {/* Preview any error page */}
        <Route
          path="/error/:type"
          element={<ErrorPreviewPage />}
        />

        {/* Any other address */}
        <Route
          path="*"
          element={<ErrorPage type="not_found" />}
        />
      </Routes>
    </ErrorBoundary>
  )
}


export default function App() {
  const user = useSyncExternalStore(auth.subscribe, auth.currentUser)
  return (
    <BrowserRouter>
      <CustomerFeedProvider key={user?.email || 'signed-out'} user={user}>
        <Suspense fallback={<PortalStartup theme={initialTheme()} />}>
          <AppRoutes />
        </Suspense>
      </CustomerFeedProvider>
    </BrowserRouter>
  )
}
