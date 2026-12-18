// VITE_API_BASE_URL includes /api/v1. Production defaults to the same origin.
const configured = import.meta.env?.VITE_API_BASE_URL
const base = (configured || (import.meta.env?.DEV ? 'http://127.0.0.1:8000/api/v1' : '/api/v1')).replace(/\/+$/, '')
const key = 'ethijahath.portal.tokens.v1'
let refreshing
let activeUser = null
const listeners = new Set()
export function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
export function currentUser() { return activeUser }
function publish(user) {
  activeUser = user
  for (const listener of listeners) listener()
}
function tokens() {
  try { return JSON.parse(sessionStorage.getItem(key)) } catch { return null }
}
function clear() {
  sessionStorage.removeItem(key)
  publish(null)
}
async function call(path, {body, access, asBlob, method = body ? 'POST' : 'GET'} = {}) {
  const multipart = body instanceof FormData
  const response = await fetch(base + path, {
    method, credentials: 'omit', cache: 'no-store',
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

export function register(payload) { return call('/auth/register/', {body: payload}) }
export async function login(payload) {
  const pair = await call('/auth/login/', {body: payload})
  if (!allowed(pair.user)) {
    await call('/auth/logout/', {body: {refresh: pair.refresh}})
    throw new Error('Please use the staff admin to sign in with this account.')
  }
  save(pair)
  publish(pair.user)
}
async function rotate(pair) {
  try {
    const next = await call('/auth/refresh/', {body: {refresh: pair.refresh}})
    if (tokens()?.refresh !== pair.refresh) throw new Error('Your session has changed.')
    save(next)
    return next.access
  } catch (error) {
    if ([401,403].includes(error.status) && tokens()?.refresh === pair.refresh) clear()
    throw error
  }
}
export async function portalRequest(path, options = {}) {
  const pair = tokens()
  if (!pair?.access) throw new Error('Please sign in.')
  try { return await call(path, {...options, access: pair.access}) }
  catch (error) {
    if (error.status !== 401) throw error
    let next = tokens()
    if (!next || (!activeUser && pair.refresh !== next.refresh)) throw error
    if (next.access === pair.access) {
      refreshing ??= rotate(pair).finally(() => { refreshing = null })
      await refreshing
      next = tokens()
    }
    if (!next) throw error
    try { return await call(path, {...options, access: next.access}) }
    catch (retryError) {
      if (retryError.status === 401 && tokens()?.access === next.access) clear()
      throw retryError
    }
  }
}
let restoring
export function restore() {
  restoring ??= restoreSession().finally(() => { restoring = null })
  return restoring
}
async function restoreSession() {
  if (!tokens()?.refresh) return
  try {
    const user = await portalRequest('/auth/me/')
    if (allowed(user)) publish(user)
    else clear()
  } catch (error) {
    if ([401,403].includes(error.status)) clear()
    else throw error
  }
}
export function updateContactName(email, name) {
  if (activeUser?.email === email) publish({ ...activeUser, name })
}

export async function changePassword(values) {
  const owner = activeUser
  await portalRequest('/customer/account/password/', { body: values })
  // The request may have rotated the refresh token. Leave any newer login alone.
  if (activeUser !== owner) return
  const pair = tokens()
  clear()
  if (pair?.refresh) await call('/auth/logout/', { body: { refresh: pair.refresh } }).catch(() => {})
}

export async function logout() {
  if (refreshing) await refreshing.catch(() => {})
  const pair = tokens()
  if (pair?.refresh) await call('/auth/logout/', {body: {refresh: pair.refresh}})
  clear()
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
