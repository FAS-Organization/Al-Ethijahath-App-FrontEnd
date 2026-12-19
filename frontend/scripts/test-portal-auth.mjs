import assert from 'node:assert/strict'
import { test } from 'node:test'

const key = 'ethijahath.portal.tokens.v1'
const alice = { role: 'customer', email: 'alice@example.test' }
const bob = { role: 'customer', email: 'bob@example.test' }
const tokens = (name, user) => ({ access: name + '-access', refresh: name + '-refresh', user })
const reply = (data, status = 200) => new Response(JSON.stringify(data), { status })
const deferred = () => {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
let serial = 0
async function setup(mock, initial) {
  const data = new Map(initial ? [[key, JSON.stringify(initial)]] : [])
  globalThis.sessionStorage = {
    getItem: k => data.get(k) ?? null,
    setItem: (k, value) => data.set(k, value),
    removeItem: k => data.delete(k),
  }
  globalThis.fetch = (url, init) => mock(url.replace(/^.*\/api\/v1/, ''), init)
  return import('../src/api/portalAuth.js?test=' + ++serial)
}
const saved = () => JSON.parse(sessionStorage.getItem(key))

test('normal sign-out clears immediately and revokes the current refresh', async () => {
  const remote = deferred()
  const auth = await setup((path, init) => {
    if (path === '/auth/login/') return reply(tokens('a', alice))
    assert.equal(path, '/auth/logout/')
    assert.deepEqual(JSON.parse(init.body), {refresh: 'a-refresh'})
    return remote.promise
  })
  await auth.login({})
  const pending = auth.logout()
  assert.equal(auth.currentUser(), null)
  assert.equal(saved(), null)
  remote.resolve(reply({ok: true}))
  await pending
  assert.equal(auth.currentLogoutNotice(), '')
})

test('offline sign-out leaves no persisted tokens and reports unconfirmed revocation', async () => {
  const auth = await setup(path => {
    if (path === '/auth/login/') return reply(tokens('a', alice))
    throw new TypeError('offline')
  })
  await auth.login({})
  await auth.logout()
  assert.equal(saved(), null)
  assert.equal(auth.currentUser(), null)
  assert.match(auth.currentLogoutNotice(), /Signed out on this device/)
  await auth.restore()
  assert.equal(auth.currentUser(), null)
})

test('old logout failure cannot clear or warn a newer login', async () => {
  const remote = deferred()
  const auth = await setup((path, init) => {
    if (path === '/auth/login/') return reply(JSON.parse(init.body).bob ? tokens('b', bob) : tokens('a', alice))
    return remote.promise
  })
  await auth.login({})
  const pending = auth.logout()
  await auth.login({bob: true})
  remote.reject(new TypeError('offline'))
  await pending
  assert.deepEqual(auth.currentUser(), bob)
  assert.equal(saved().refresh, 'b-refresh')
  assert.equal(auth.currentLogoutNotice(), '')
})

test('a late refresh is revoked and never overwrites the new login', async () => {
  const rotation = deferred()
  const started = deferred()
  const revoked = []
  const auth = await setup((path, init) => {
    if (path === '/auth/login/') return reply(JSON.parse(init.body).bob ? tokens('b', bob) : tokens('a', alice))
    if (path === '/auth/logout/') {
      revoked.push(JSON.parse(init.body).refresh)
      return reply({ok: true})
    }
    if (path === '/auth/refresh/') {
      started.resolve()
      return rotation.promise
    }
    assert.equal(path, '/customer/dashboard/')
    assert.equal(init.headers.Authorization, 'Bearer a-access')
    return reply({}, 401)
  })
  await auth.login({})
  const rejected = assert.rejects(auth.portalRequest('/customer/dashboard/'), /session has changed/)
  await started.promise
  await auth.logout()
  await auth.login({bob: true})
  rotation.resolve(reply(tokens('rotated', alice)))
  await rejected
  assert.deepEqual(revoked, ['a-refresh', 'rotated-refresh'])
  assert.equal(saved().refresh, 'b-refresh')
})

test('a stale unauthorized response is never replayed under another customer', async () => {
  const pending = deferred()
  let requests = 0
  const auth = await setup((path, init) => {
    if (path === '/auth/login/') return reply(JSON.parse(init.body).bob ? tokens('b', bob) : tokens('a', alice))
    if (path === '/auth/logout/') return reply({ok: true})
    requests++
    return pending.promise
  })
  await auth.login({})
  const rejected = assert.rejects(auth.portalRequest('/customer/dashboard/'), /session has changed/)
  await auth.logout()
  await auth.login({bob: true})
  pending.resolve(reply({}, 401))
  await rejected
  assert.equal(requests, 1)
})

test('a stale restore response cannot bring back a signed-out user', async () => {
  const pending = deferred()
  const auth = await setup(path => path === '/auth/me/' ? pending.promise : reply({ok:true}), tokens('a', alice))
  const restore = auth.restore()
  await auth.logout()
  pending.resolve(reply(alice))
  await restore
  assert.equal(auth.currentUser(), null)
  assert.equal(saved(), null)
})

test('concurrent 401s share one refresh and retry with its new access token', async () => {
  let rotations = 0
  const auth = await setup((path, init) => {
    if (path === '/auth/login/') return reply(tokens('a', alice))
    if (path === '/auth/refresh/') {
      rotations++
      return reply(tokens('new', alice))
    }
    return init.headers.Authorization === 'Bearer a-access' ? reply({}, 401) : reply({ok: true})
  })
  await auth.login({})
  const values = await Promise.all([auth.portalRequest('/one/'), auth.portalRequest('/two/')])
  assert.deepEqual(values, [{ok:true}, {ok:true}])
  assert.equal(rotations, 1)
  assert.equal(saved().refresh, 'new-refresh')
})

test('server logout has a bounded timeout while the device stays signed out', async () => {
  const auth = await setup((path, init) => {
    if (path === '/auth/login/') return reply(tokens('a', alice))
    return new Promise((resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(init.signal.reason), {once:true})
    })
  })
  await auth.login({})
  const pending = auth.logout()
  assert.equal(auth.currentUser(), null)
  assert.equal(saved(), null)
  await pending
  assert.match(auth.currentLogoutNotice(), /could not confirm/)
})

test('company edits update the active sidebar identity only for the matching owner', async () => {
  const auth = await setup(() => reply(tokens('alice', { ...alice, company_name: 'Original' })))
  await auth.login({})
  auth.updateCompanyName(bob.email, 'Other company')
  assert.equal(auth.currentUser().company_name, 'Original')
  auth.updateCompanyName(alice.email, 'Renamed')
  assert.equal(auth.currentUser().company_name, 'Renamed')
  assert.equal(auth.currentUser().email, alice.email)
})
