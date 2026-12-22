import { test } from 'node:test'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { app } from '../src/app.js'
import { prisma } from '../src/db/prisma.js'

test('举报隔离、权限、处理冲突和发布限制', async t => {
  const emails = [0,1,2].map(() => randomUUID() + '@example.com')
  const server = app.listen(0, '127.0.0.1')
  t.after(async () => {
    server.close()
    const people = { email: { in: emails } }
    await prisma.report.deleteMany({ where: { reporter: people } })
    await prisma.appointment.deleteMany({ where: { seller: people } })
    await prisma.listing.deleteMany({ where: { seller: people } })
    await prisma.user.deleteMany({ where: people })
    await prisma.$disconnect()
  })
  await once(server, 'listening')
  const address = server.address()
  assert(address && typeof address !== 'string')
  const api = (cookie: string, path: string, data?: object) => fetch('http://127.0.0.1:' + address.port + '/api/' + path, {
    method: data ? 'POST' : 'GET', body: JSON.stringify(data),
    headers: { cookie, 'Content-Type': 'application/json' },
  })
  const [a,b,admin] = await Promise.all(emails.map(async email => {
    const res = await api('', 'auth/register', { email, password: randomUUID(), displayName: '审核测试', campus: '西区' })
    assert.equal(res.status, 201)
    return res.headers.get('set-cookie')!.split(';')[0]
  }))
  await prisma.user.update({ where: { email: emails[2] }, data: { role: 'ADMIN' } })
  const data = { title: randomUUID(), description: '测试', category: 'OTHER', price: '31.00', location: '北门', condition: 'GOOD' }
  const { item } = await (await api(a, 'listings', data)).json()
  const report = { listingId: item.id, reason: '虚假信息' }
  assert.equal((await api('', 'reports', report)).status, 401)
  assert.equal((await api(a, 'reports', report)).status, 409)
  assert.equal((await api(b, 'reports', { ...report, targetUserId: item.seller.id })).status, 400)
  assert.equal((await api(b, 'admin/reports')).status, 403)
  assert.equal((await api(b, 'admin/listings/' + item.id + '/offline', {})).status, 403)
  const attempts = await Promise.all([api(b, 'reports', report), api(b, 'reports', report)])
  assert.deepEqual(attempts.map(r => r.status).sort(), [201,409])
  const id = (await attempts.find(r => r.ok)!.json()).report.id
  const path = 'admin/reports/' + id
  assert.equal((await (await api(a, 'reports/mine')).json()).total, 0)
  const review = { expected: 'OPEN', status: 'REVIEWING' }
  assert.equal((await api(b, path, review)).status, 403)
  assert.equal((await api(admin, path, review)).status, 200)
  assert.equal((await api(admin, path, review)).status, 409)
  await api(b, 'trade/appointments', { listingId: item.id, scheduledAt: new Date(Date.now()+3600000).toISOString() })
  const resolve = { expected: 'REVIEWING', status: 'RESOLVED', resolution: '已核实下架', action: 'OFFLINE' }
  assert.equal((await api(admin, path, resolve)).status, 200)
  assert.equal((await api(admin, path, resolve)).status, 409)
  assert.equal((await api('', 'listings/' + item.id)).status, 404)
  assert.equal((await prisma.appointment.findFirstOrThrow({ where: { listingId: item.id } })).status, 'CANCELLED')
  const mine = (await (await api(b, 'reports/mine')).json()).items[0]
  assert.equal(mine.resolution, resolve.resolution)
  assert.equal('handlerId' in mine, false)
  const userReport = await (await api(b, 'reports', { targetUserId: item.seller.id, reason: '虚假信息' })).json()
  assert.equal((await api(admin, 'admin/reports/' + userReport.report.id, {
    expected:'OPEN', status:'RESOLVED', resolution:'暂停发布', action:'PAUSE',
  })).status, 200)
  assert.equal((await api(a, 'listings', data)).status, 403)
  const restore = 'admin/users/' + item.seller.id + '/publishing'
  assert.equal((await api(a, restore, { paused:false })).status, 403)
  assert.equal((await api(admin, restore, { paused:false })).status, 200)
  assert.equal((await api(a, 'listings', data)).status, 201)
})
