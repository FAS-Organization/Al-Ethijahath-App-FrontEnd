import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registrationRegions, register } from '../src/api/portalAuth.js'

const reply = (data, status = 200) => new Response(JSON.stringify(data), { status })
const riyadh = { id: 8, name: 'Riyadh', code: 'RYD' }
const jeddah = { id: 15, name: 'Jeddah', code: 'JED' }

test('registration regions come from the public API, not a fallback city list', async t => {
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.match(url, /\/api\/v1\/auth\/regions\/$/)
    assert.equal(init.method, 'GET')
    assert.equal(init.headers.Authorization, undefined)
    assert.equal(init.credentials, 'omit')
    return reply([riyadh, jeddah])
  })
  assert.deepEqual(await registrationRegions(), [jeddah, riyadh])
})

test('an empty catalogue stays empty and a subsequent request gets fresh regions', async t => {
  const responses = [[], [jeddah]]
  t.mock.method(globalThis, 'fetch', async () => reply(responses.shift()))
  assert.deepEqual(await registrationRegions(), [])
  assert.deepEqual(await registrationRegions(), [jeddah])
})

test('failed or malformed catalogue reads cannot become valid region choices', async t => {
  const responses = [
    reply({ detail: 'Unavailable' }, 503),
    reply({ results: [riyadh] }),
    reply([{ id: null, name: 'Riyadh' }]),
    reply([{ id: 8, name: '' }]),
    reply([riyadh, riyadh]),
    reply([riyadh]),
  ]
  t.mock.method(globalThis, 'fetch', async () => responses.shift())
  for (let i = 0; i < 5; i++) await assert.rejects(registrationRegions())
  assert.deepEqual(await registrationRegions(), [riyadh])
})

test('registration forwards the selected database region ID', async t => {
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.match(url, /\/api\/v1\/auth\/register\/$/)
    assert.equal(init.method, 'POST')
    assert.deepEqual(JSON.parse(init.body), { email: 'test@example.test', regionId: jeddah.id })
    return reply({ ok: true }, 201)
  })
  assert.deepEqual(await register({ email: 'test@example.test', regionId: jeddah.id }), { ok: true })
})
