import { CustomerFeedProvider } from './api/customerFeed'
import * as auth from './api/portalAuth'

import {
  BrowserRouter,
  Navigate,
  Routes,
  Route,
  useLocation,
} from 'react-router-dom'

import { lazy, Suspense, useEffect, useSyncExternalStore, useState } from 'react'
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

function AppRoutes() {
  const location = useLocation()
  const user = useSyncExternalStore(auth.subscribe, auth.currentUser)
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

  if (!ready) return <main role="status">{problem || 'Opening your portal…'} {problem && <button onClick={() => window.location.reload()}>Retry</button>}</main>
  if (!user) return (
    <Routes>
      <Route path="/" element={<SignupPage theme={theme} onToggleTheme={toggleTheme} onLogin={auth.login} onRegister={auth.register} logoutNotice={logoutNotice} />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
  if (user.role === 'service_requester') {
    return (
      <ErrorBoundary resetKey={location.pathname}>
        <Routes>
          <Route element={
            <CustomerPortalLayout
              theme={theme}
              onToggleTheme={toggleTheme}
              serviceOnly
              onSignOut={auth.logout} user={user}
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
      <Routes>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />

        <Route element={<CustomerPortalLayout theme={theme} onToggleTheme={toggleTheme} onSignOut={auth.logout} user={user} />}>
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
            <AccountPage onSignOut={auth.logout} />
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
        <Suspense fallback={<main role="status">Opening your portal…</main>}>
          <AppRoutes />
        </Suspense>
      </CustomerFeedProvider>
    </BrowserRouter>
  )
}
