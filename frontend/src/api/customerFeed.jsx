import { createContext, useCallback, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { currentUser, portalRequest } from './portalAuth'

export const CustomerFeed = createContext(null)

export function CustomerFeedProvider({ user, children }) {
  const { pathname } = useLocation()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const queue = useRef(Promise.resolve())
  const request = useCallback((path = '/customer/notifications/', options) => {
    // Serialize reads and writes so a late response cannot restore an older unread count.
    const run = queue.current.then(async () => {
      if (user?.role !== 'customer' || currentUser() !== user) return false
      const next = await portalRequest(path, options)
      if (currentUser() !== user) return false
      setData(next)
      setError('')
      return true
    }).catch(problem => {
      if (currentUser() === user) setError(problem.message)
      return false
    })
    queue.current = run
    return run
  }, [user])

  useEffect(() => {
    if (user?.role !== 'customer') return
    function refresh() { request() }
    refresh()
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [request, user, pathname])

  function mark(id, read) {
    const path = id == null ? 'read/' : `${id}/read/`
    return request('/customer/notifications/' + path, { body: { read } })
  }
  return <CustomerFeed.Provider value={{ data, error, refresh: () => request(), mark }}>
    {children}
  </CustomerFeed.Provider>
}
