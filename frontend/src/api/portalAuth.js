// VITE_API_BASE_URL includes /api/v1. Production defaults to the same origin.
const configured = import.meta.env?.VITE_API_BASE_URL
const base = (configured || (import.meta.env?.DEV ? 'http://127.0.0.1:8000/api/v1' : '/api/v1')).replace(/\/+$/, '')
const key = 'ethijahath.portal.tokens.v1'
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
function tokens() {
  try { return JSON.parse(sessionStorage.getItem(key)) } catch { return null }
}
function clear() {
  generation++
  refreshing = null
  restoring = null
  sessionStorage.removeItem(key)
  publish(null)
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
  sessionStorage.setItem(key, JSON.stringify({access: pair.access, refresh: pair.refresh}))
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
  if (generation !== version) throw new Error('Your session has changed.')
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
  save(pair)
  generation++
  refreshing = null
  restoring = null
  logoutNotice = ''
  publish(pair.user)
}
async function rotate(pair, version) {
  try {
    const next = await call('/auth/refresh/', {body: {refresh: pair.refresh}})
    if (generation !== version || tokens()?.refresh !== pair.refresh) {
      // A refresh already in flight can issue a token after local sign-out.
      void revoke(next?.refresh).catch(() => reportRevocationFailure(version + 1))
      throw new Error('Your session has changed.')
    }
    save(next)
    return next.access
  } catch (error) {
    if (generation === version && [401,403].includes(error.status) && tokens()?.refresh === pair.refresh) clear()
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
        const pending = rotate(pair, version).finally(() => {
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
      if (generation === version && retryError.status === 401 && tokens()?.access === next.access) clear()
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
  if (!tokens()?.refresh) return
  try {
    const user = await portalRequest('/auth/me/')
    if (generation !== version) return
    if (allowed(user)) publish(user)
    else clear()
  } catch (error) {
    if (generation !== version) return
    if ([401,403].includes(error.status)) clear()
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
  clear()
  const version = generation
  try {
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
