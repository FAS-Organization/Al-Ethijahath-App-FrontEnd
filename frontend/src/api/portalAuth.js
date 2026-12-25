// VITE_API_BASE_URL includes /api/v1. Production defaults to the same origin.
const configured = import.meta.env?.VITE_API_BASE_URL
const base = (configured || (import.meta.env?.DEV ? 'http://127.0.0.1:8000/api/v1' : '/api/v1')).replace(/\/+$/, '')
const key = 'ethijahath.portal.tokens.v1'
const tabStorage = globalThis.sessionStorage
// No credentials in localStorage: only a shared session id and revision.
// Open same-origin tabs exchange their sessionStorage token pair via a channel.
const markerKey = 'ethijahath.portal.session.v2'
const revisionKey = id => markerKey + '.revision.' + id
const locks = globalThis.navigator?.locks
let channel
let markers
try {
  if (typeof window !== 'undefined' && locks && typeof BroadcastChannel !== 'undefined') {
    markers = window.localStorage
    markers.getItem(markerKey)
    channel = new BroadcastChannel(markerKey)
  }
} catch { markers = undefined; channel = undefined }
const shared = Boolean(channel && markers)
const marker = () => shared ? markers.getItem(markerKey) : null
const revision = id => shared && id ? Number(markers.getItem(revisionKey(id)) || 0) : 0
let observedSession = marker()
let endingSession = null
const waiters = new Set()
const identityLock = fn => shared ? locks.request(markerKey + '.identity', fn) : fn()
const refreshLock = fn => shared ? locks.request(markerKey + '.refresh', fn) : fn()
let refreshing
let restoring
let generation = 0
let logoutNotice = ''
let activeUser = null
const listeners = new Set()
export function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
export function currentUser() { return activeUser }
export function currentLogoutNotice() { return logoutNotice }
function publish(user) {
  activeUser = user
  for (const listener of listeners) listener()
}
function localPair() {
  try { return JSON.parse(tabStorage.getItem(key)) } catch { return null }
}
function tokens() {
  const pair = localPair()
  return !shared || (pair?.sessionId && pair.sessionId === marker()) ? pair : null
}
function resetLocal() {
  generation++
  refreshing = null
  restoring = null
  tabStorage.removeItem(key)
  publish(null)
}
function clear() {
  const id = observedSession
  if (shared) endingSession = id
  resetLocal()
  if (!shared) return Promise.resolve()
  // Local sign-out is immediate. Only remove the same shared session, never a
  // replacement login in a different tab.
  return identityLock(() => {
    if (marker() === id) {
      markers.removeItem(markerKey)
      if (id) markers.removeItem(revisionKey(id))
    }
    if (observedSession === id) observedSession = null
    if (endingSession === id) endingSession = null
  })
}

function acceptPair(pair) {
  if (!shared || !pair?.access || !pair.refresh || !pair.sessionId ||
      pair.sessionId !== marker() || pair.sessionId !== observedSession || pair.sessionId === endingSession ||
      pair.revision !== revision(pair.sessionId)) return
  save(pair)
  for (const wake of waiters) wake()
}

function syncSession() {
  if (!shared || marker() === observedSession) return
  const old = localPair()
  observedSession = marker()
  logoutNotice = ''
  resetLocal()
  // Revoke any old copy, including the latest rotation if this tab held it.
  if (old?.sessionId) void revoke(old.refresh).catch(() => {})
  if (observedSession) void restore().catch(() => {})
}

if (shared) {
  window.addEventListener('storage', event => {
    if (event.key === markerKey || event.key === null) syncSession()
  })
  channel.addEventListener('message', ({ data }) => {
    if (data?.kind === 'request') {
      const pair = tokens()
      if (pair?.sessionId === data.id && pair.revision === revision(data.id)) {
        channel.postMessage({ kind: 'pair', pair })
      }
    } else if (data?.kind === 'pair') {
      syncSession()
      acceptPair(data.pair)
    }
  })
}

function obtainPair(id) {
  const fresh = () => {
    const pair = tokens()
    return pair?.sessionId === id && pair.revision === revision(id) ? pair : null
  }
  const existing = fresh()
  if (existing || !id || !shared) return Promise.resolve(existing)
  return new Promise(resolve => {
    const finish = () => {
      waiters.delete(check)
      clearTimeout(timer)
      resolve(fresh())
    }
    const check = () => { if (fresh() || marker() !== id) finish() }
    const timer = setTimeout(finish, 1200)
    waiters.add(check)
    channel.postMessage({ kind: 'request', id })
  })
}
async function call(path, {body, access, asBlob, signal, method = body ? 'POST' : 'GET'} = {}) {
  const multipart = body instanceof FormData
  const response = await fetch(base + path, {
    method, signal, credentials: 'omit', cache: 'no-store',
    headers: { ...(body && !multipart && {'Content-Type': 'application/json'}),
      ...(access && {Authorization: 'Bearer ' + access}) },
    ...(body && {body: multipart ? body : JSON.stringify(body)}),
  })
  if (response.ok && asBlob) return response.blob()
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    const error = new Error(data?.message || data?.detail || 'Request failed. Please try again.')
    error.status = response.status
    error.fields = data?.errors
    throw error
  }
  return data
}
function save(pair) {
  if (!pair?.access || !pair.refresh) throw new Error('The server returned an incomplete session.')
  tabStorage.setItem(key, JSON.stringify({
    access: pair.access, refresh: pair.refresh,
    ...(shared && { sessionId: pair.sessionId, revision: pair.revision }),
  }))
}
function allowed(user) { return ['customer', 'service_requester'].includes(user?.role) }

export async function registrationRegions(signal) {
  const regions = await call('/auth/regions/', { signal })
  if (!Array.isArray(regions) || regions.some(region =>
    !Number.isSafeInteger(region?.id) || region.id <= 0 ||
    typeof region.name !== 'string' || !region.name.trim()
  ) || new Set(regions.map(region => region.id)).size !== regions.length) {
    throw new Error('Invalid registration regions. Please try again.')
  }
  return [...regions].sort((a, b) => a.name.localeCompare(b.name))
}

export function register(payload) { return call('/auth/register/', {body: payload}) }
function requireCurrent(version) {
  if (generation !== version || (shared && marker() !== observedSession)) throw new Error('Your session has changed.')
}

async function revoke(refresh) {
  if (!refresh) return
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 5000)
  try {
    await call('/auth/logout/', { body: { refresh }, signal: controller.signal })
  } finally {
    clearTimeout(timeout)
  }
}

export async function login(payload) {
  const version = generation
  const pair = await call('/auth/login/', {body: payload})
  if (generation !== version || !allowed(pair.user)) {
    void revoke(pair.refresh).catch(() => {})
    requireCurrent(version)
    throw new Error('Please use the staff admin to sign in with this account.')
  }
  await identityLock(() => {
    try { requireCurrent(version) } catch (error) {
      void revoke(pair.refresh).catch(() => {})
      throw error
    }
    if (shared) {
      const old = localPair()
      const oldId = marker()
      const id = crypto.randomUUID()
      observedSession = id
      const next = { ...pair, sessionId: id, revision: 0 }
      save(next)
      markers.setItem(markerKey, id)
      if (oldId) markers.removeItem(revisionKey(oldId))
      channel.postMessage({ kind: 'pair', pair: tokens() })
      if (old?.refresh) void revoke(old.refresh).catch(() => {})
    } else save(pair)
    generation++
    refreshing = null
    restoring = null
    logoutNotice = ''
    publish(pair.user)
  })
}
async function rotate(pair, version) {
  try {
    const next = await call('/auth/refresh/', {body: {refresh: pair.refresh}})
    if (generation !== version || (shared && marker() !== pair.sessionId) || tokens()?.refresh !== pair.refresh) {
      // A refresh already in flight can issue a token after local sign-out.
      void revoke(next?.refresh).catch(() => reportRevocationFailure(version + 1))
      throw new Error('Your session has changed.')
    }
    if (shared) {
      const rotated = { ...next, sessionId: pair.sessionId, revision: pair.revision + 1 }
      save(rotated)
      markers.setItem(revisionKey(pair.sessionId), String(rotated.revision))
      if (marker() !== pair.sessionId || generation !== version) {
        void revoke(rotated.refresh).catch(() => reportRevocationFailure(version + 1))
        if (localPair()?.sessionId === pair.sessionId) tabStorage.removeItem(key)
        throw new Error('Your session has changed.')
      }
      channel.postMessage({ kind: 'pair', pair: tokens() })
    } else save(next)
    return next.access
  } catch (error) {
    if (generation === version && [401,403].includes(error.status) && tokens()?.refresh === pair.refresh) void clear()
    throw error
  }
}
export async function portalRequest(path, options = {}) {
  const version = generation
  const pair = tokens()
  if (!pair?.access) throw new Error('Please sign in.')
  try {
    const result = await call(path, {...options, access: pair.access})
    requireCurrent(version)
    return result
  } catch (error) {
    requireCurrent(version)
    if (error.status !== 401) throw error
    let next = tokens()
    if (!next) throw error
    if (next.access === pair.access) {
      if (!refreshing) {
        const pending = refreshLock(async () => {
          requireCurrent(version)
          let latest = tokens()
          if (shared && latest?.revision !== revision(observedSession)) {
            latest = await obtainPair(observedSession)
            requireCurrent(version)
            if (!latest) {
              resetLocal()
              throw new Error('The current session is unavailable. Please sign in again.')
            }
          }
          if (!latest) throw new Error('Please sign in.')
          if (latest.access === pair.access) await rotate(latest, version)
        }).finally(() => {
          if (refreshing === pending) refreshing = null
        })
        refreshing = pending
      }
      await refreshing
      requireCurrent(version)
      next = tokens()
    }
    if (!next) throw error
    try {
      const result = await call(path, {...options, access: next.access})
      requireCurrent(version)
      return result
    } catch (retryError) {
      if (generation === version && retryError.status === 401 && tokens()?.access === next.access) void clear()
      throw retryError
    }
  }
}
export function restore() {
  if (!restoring) {
    const pending = restoreSession().finally(() => {
      if (restoring === pending) restoring = null
    })
    restoring = pending
  }
  return restoring
}
async function restoreSession() {
  const version = generation
  if (!tokens()?.refresh && shared && observedSession) await obtainPair(observedSession)
  if (generation !== version || !tokens()?.refresh) return
  try {
    const user = await portalRequest('/auth/me/')
    if (generation !== version || (shared && marker() !== observedSession)) return
    if (allowed(user)) publish(user)
    else void clear()
  } catch (error) {
    if (generation !== version) return
    if ([401,403].includes(error.status)) void clear()
    else throw error
  }
}
export function updateCompanyName(email, companyName) {
  if (activeUser?.email === email && activeUser.role === 'customer') {
    publish({ ...activeUser, company_name: companyName })
  }
}

export function updateContactName(email, name) {
  if (activeUser?.email === email) publish({ ...activeUser, name })
}

export async function changePassword(values) {
  const version = generation
  await portalRequest('/customer/account/password/', { body: values })
  // The request may have rotated the refresh token. Leave any newer login alone.
  if (generation !== version) return
  await logout()
}

function reportRevocationFailure(version) {
  if (generation === version && !activeUser) {
    logoutNotice = 'Signed out on this device. The server could not confirm session revocation.'
    publish(null)
  }
}

export async function logout() {
  const pair = tokens()
  logoutNotice = ''
  // Clear this device before doing any network work.
  const clearing = clear()
  const version = generation
  try {
    await clearing
    await revoke(pair?.refresh)
  } catch {
    // A late failure must not affect a newer sign-in.
    reportRevocationFailure(version)
  }
}

export async function documentBlob(item) {
  const match = /^\/api\/v1(\/customer\/(?:files\/(?:pdf|contract|attachment|monthly)\/\d+|billing\/statement)\/)$/.exec(item.url || item.file_url)
  if (!match) throw new Error('Unknown document URL')
  const blob = await portalRequest(match[1], { asBlob: true })
  if (!blob.size) throw new Error('The file is empty. Please contact our team.')
  if (!match[1].includes('/attachment/')) {
    if (await blob.slice(0, 5).text() !== '%PDF-') throw new Error('Invalid PDF. Please contact our team.')
    return blob.slice(0, blob.size, 'application/pdf')
  }
  return blob
}

export async function downloadDocument(item) {
  const blob = await documentBlob(item)
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  const extensions = {
    'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png',
    'image/webp': 'webp', 'image/gif': 'gif', 'video/mp4': 'mp4', 'text/plain': 'txt',
  }
  const ext = extensions[blob.type] || 'bin'
  const stem = (item.filename || item.document_number || item.title || 'Service')
    .replace(/[\\/:*?"<>|]/g, '-').replace(/\.(pdf|png|jpe?g|gif|webp|mp4|txt)$/i, '')
  link.download = stem + '.' + ext
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 60000)
}

export async function downloadServiceDocument(item) {
  try {
    await downloadDocument(item)
  } catch {
    window.alert('Could not download this document. Please try again.')
  }
}
