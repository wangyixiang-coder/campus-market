import assert from 'node:assert/strict'
import { once } from 'node:events'
import { test } from 'node:test'
import { app } from '../src/app.js'
import { prisma } from '../src/db/prisma.js'

test('GET /api/health 返回服务状态', async (t) => {
  const server = app.listen(0, '127.0.0.1')
  t.after(() => { server.close() })
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')

  const response = await fetch(`http://127.0.0.1:${address.port}/api/health`)
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { status: 'ok' })
})

test('数据就绪检查、无效请求与未知接口返回统一的 JSON 提示', async t => {
  const server = app.listen(0, '127.0.0.1')
  t.after(async () => { server.close(); await prisma.$disconnect() })
  await once(server, 'listening')
  const addr = server.address()
  assert(addr && typeof addr !== 'string')
  const url = 'http://127.0.0.1:' + addr.port + '/api/'
  const ready = await fetch(url + 'ready')
  assert.equal(ready.status, 200)
  assert.equal((await ready.json()).service, 'campus-market')
  for (const [status, body] of [[400,'{'], [413, JSON.stringify({ data: 'a'.repeat(9000) })], [404, undefined]] as const) {
    const response = await fetch(url + (body ? 'auth/login' : 'missing'), {
      method: body ? 'POST' : 'GET', body, headers: { 'Content-Type': 'application/json' },
    })
    assert.equal(response.status, status)
    assert.deepEqual(Object.keys(await response.json()), ['message'])
  }
})
