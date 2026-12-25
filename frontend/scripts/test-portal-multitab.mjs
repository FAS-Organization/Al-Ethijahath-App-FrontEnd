import assert from 'node:assert/strict'
import { test } from 'node:test'

const key = 'ethijahath.portal.tokens.v1'
const markerKey = 'ethijahath.portal.session.v2'
const alice = { role: 'customer', email: 'alice@example.test' }
const bob = { role: 'customer', email: 'bob@example.test' }
const pair = (name, user) => ({ access: name + '-access', refresh: name + '-refresh', user })
const reply = (data, status = 200) => new Response(JSON.stringify(data), { status })
const tick = () => new Promise(resolve => setTimeout(resolve, 0))
const deferred = () => {
  let resolve
  const promise = new Promise(yes => { resolve = yes })
  return { promise, resolve }
}

let serial = 0
async function browser(mock) {
  const data = new Map()
  const tabs = []
  const channels = []
  const queues = new Map()
  const locks = {
    request(name, fn) {
      const prior = queues.get(name) || Promise.resolve()
      const next = prior.then(fn)
      queues.set(name, next.catch(() => {}))
      return next
    },
  }
  Object.defineProperty(globalThis, 'navigator', { value: { locks }, configurable: true })
  globalThis.BroadcastChannel = class {
    constructor() { this.listeners = []; channels.push(this) }
    addEventListener(type, fn) { this.listeners.push(fn) }
    postMessage(message) {
      for (const receiver of channels) if (receiver !== this) {
        queueMicrotask(() => receiver.listeners.forEach(fn => fn({ data: structuredClone(message) })))
      }
    }
  }
  globalThis.fetch = (url, init) => mock(url.replace(/^.*\/api\/v1/, ''), init)
  async function open() {
    const tab = { data: new Map(), listeners: [] }
    tabs.push(tab)
    function changed(k) {
      for (const other of tabs) if (other !== tab) {
        queueMicrotask(() => other.listeners.forEach(fn => fn({ key: k })))
      }
    }
    globalThis.window = {
      localStorage: {
        getItem: k => data.get(k) ?? null,
        setItem(k, value) { data.set(k, value); changed(k) },
        removeItem(k) { data.delete(k); changed(k) },
      },
      addEventListener(type, fn) { tab.listeners.push(fn) },
    }
    globalThis.sessionStorage = {
      getItem: k => tab.data.get(k) ?? null,
      setItem: (k, value) => tab.data.set(k, value),
      removeItem: k => tab.data.delete(k),
    }
    tab.auth = await import('../src/api/portalAuth.js?multitab=' + ++serial)
    tab.channel = channels.at(-1)
    return tab
  }
  function close(tab) {
    tabs.splice(tabs.indexOf(tab), 1)
    channels.splice(channels.indexOf(tab.channel), 1)
    tab.data.clear()
  }
  return { open, close, data, saved: tab => JSON.parse(tab.data.get(key) || 'null') }
}

test('new tabs restore session-only credentials, share one rotation and sign out together', async () => {
  let rotations = 0
  const revoked = []
  const env = await browser((path, init) => {
    if (path === '/auth/login/') return reply(pair('a', alice))
    if (path === '/auth/me/') return reply(alice)
    if (path === '/auth/logout/') {
      revoked.push(JSON.parse(init.body).refresh)
      return reply({ok:true})
    }
    if (path === '/auth/refresh/') {
      rotations++
      return reply(pair('rotated', alice))
    }
    return init.headers.Authorization === 'Bearer a-access' ? reply({},401) : reply({ok:true})
  })
  const a = await env.open()
  await a.auth.login({})
  const b = await env.open()
  await b.auth.restore()
  assert.deepEqual(b.auth.currentUser(), alice)
  assert.equal(env.saved(b).refresh, 'a-refresh')
  assert.ok(env.data.has(markerKey))
  assert.ok(!JSON.stringify([...env.data]).includes('a-refresh'))
  assert.ok(!JSON.stringify([...env.data]).includes('a-access'))
  await Promise.all([a.auth.portalRequest('/one/'), b.auth.portalRequest('/two/')])
  await tick()
  assert.equal(rotations, 1)
  assert.equal(env.saved(a).refresh, 'rotated-refresh')
  assert.equal(env.saved(b).refresh, 'rotated-refresh')
  await b.auth.logout()
  await tick()
  assert.equal(a.auth.currentUser(), null)
  assert.equal(b.auth.currentUser(), null)
  assert.equal(env.saved(a), null)
  assert.equal(env.saved(b), null)
  assert.ok(revoked.includes('rotated-refresh'))
  const c = await env.open()
  await c.auth.restore()
  assert.equal(c.auth.currentUser(), null)
  assert.equal(env.saved(c), null)
})

test('another tab logging out during rotation cannot resurrect the session', async () => {
  const rotation = deferred()
  const started = deferred()
  const revoked = []
  const env = await browser((path, init) => {
    if (path === '/auth/login/') return reply(pair('a', alice))
    if (path === '/auth/me/') return reply(alice)
    if (path === '/auth/logout/') {
      revoked.push(JSON.parse(init.body).refresh)
      return reply({ok:true})
    }
    if (path === '/auth/refresh/') { started.resolve(); return rotation.promise }
    return reply({},401)
  })
  const a = await env.open()
  await a.auth.login({})
  const b = await env.open()
  await b.auth.restore()
  const request = assert.rejects(a.auth.portalRequest('/old/'), /session has changed/)
  await started.promise
  await b.auth.logout()
  rotation.resolve(reply(pair('late', alice)))
  await request
  await tick()
  assert.equal(a.auth.currentUser(), null)
  assert.equal(env.saved(a), null)
  assert.ok(revoked.includes('late-refresh'))
  assert.equal(env.data.has(markerKey), false)
})

test('new identity in another tab prevents old request replay', async () => {
  const delayed = deferred()
  let calls = 0
  const env = await browser((path, init) => {
    if (path === '/auth/login/') return reply(JSON.parse(init.body).bob ? pair('b', bob) : pair('a', alice))
    if (path === '/auth/me/') return reply(init.headers.Authorization === 'Bearer b-access' ? bob : alice)
    if (path === '/auth/logout/') return reply({ok:true})
    calls++
    return delayed.promise
  })
  const a = await env.open()
  await a.auth.login({})
  const b = await env.open()
  await b.auth.restore()
  const request = assert.rejects(a.auth.portalRequest('/old/'), /session has changed/)
  await b.auth.login({bob:true})
  delayed.resolve(reply({},401))
  await request
  await tick()
  assert.equal(calls, 1)
  assert.deepEqual(a.auth.currentUser(), bob)
  assert.equal(env.saved(a).refresh, 'b-refresh')
})

test('metadata alone cannot restore credentials after all tabs are closed', async () => {
  let reads = 0
  const env = await browser(path => {
    if (path === '/auth/login/') return reply(pair('a', alice))
    if (path === '/auth/me/') { reads++; return reply(alice) }
    throw new Error('Unexpected request')
  })
  const a = await env.open()
  await a.auth.login({})
  env.close(a)
  const b = await env.open()
  await b.auth.restore()
  assert.equal(b.auth.currentUser(), null)
  assert.equal(env.saved(b), null)
  assert.equal(reads, 0)
})
