import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { app } from '../src/app.js'
import { prisma } from '../src/db/prisma.js'

test('注册、登录、会话过期和角色权限', async (t) => {
  const email = randomUUID() + '@example.com'
  const credentials = { email, password: randomUUID() }
  const profile = { ...credentials, campus: '测试区', displayName: '测试同学' }
  const server = app.listen(0, '127.0.0.1')
  t.after(async () => {
    server.close()
    await prisma.user.deleteMany({ where: { email } })
    await prisma.$disconnect()
  })
  await once(server, 'listening')
  const address = server.address()
  assert(address && typeof address !== 'string')
  const base = 'http://127.0.0.1:' + address.port
  let cookie = ''
  const api = (path: string, data?: object, origin = base) => fetch(base + '/api/' + path, {
    method: data ? 'POST' : 'GET', body: JSON.stringify(data),
    headers: { 'Content-Type': 'application/json', origin, cookie },
  })
  assert.equal((await api('auth/me')).status, 401)
  assert.equal((await api('auth/register', profile, 'https://example.org')).status, 403)
  assert.equal((await api('auth/register', { ...profile, role: 'ADMIN' })).status, 400)
  const signup = await api('auth/register', profile)
  assert.equal(signup.status, 201)
  const { user } = await signup.json()
  assert.equal(user.role, 'STUDENT')
  assert(!('passwordHash' in user))
  assert.match(signup.headers.get('set-cookie')!, /HttpOnly/)
  cookie = signup.headers.get('set-cookie')!.split(';')[0]
  assert.equal((await api('auth/me')).status, 200)
  assert.equal((await api('admin/check')).status, 403)
  assert.equal((await api('auth/register', { ...profile, email: email.toUpperCase() })).status, 409)
  assert.equal((await api('auth/logout', {})).status, 204)
  assert.equal(await prisma.session.count({ where: { userId: user.id } }), 0)
  cookie = ''
  assert.equal((await api('auth/login', { email, password: randomUUID() })).status, 401)
  await prisma.user.update({ where: { email }, data: { role: 'ADMIN' } })
  const login = await api('auth/login', credentials)
  assert.equal(login.status, 200)
  cookie = login.headers.get('set-cookie')!.split(';')[0]
  assert.equal((await api('admin/check')).status, 200)
  await prisma.session.updateMany({ where: { userId: user.id }, data: { expiresAt: new Date(0) } })
  assert.equal((await api('auth/me')).status, 401)
})
