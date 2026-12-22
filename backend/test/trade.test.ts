import assert from 'node:assert/strict'
import { test } from 'node:test'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { app } from '../src/app.js'
import { prisma } from '../src/db/prisma.js'

test('收藏、竞争预约、取消恢复、交接和双向评价', async t => {
  const server = app.listen(0, '127.0.0.1')
  const emails = Array.from({ length: 3 }, () => randomUUID() + '@example.com')
  t.after(async () => {
    server.close()
    const seller = { email: emails[0] }
    await prisma.appointment.deleteMany({ where: { seller } })
    await prisma.listing.deleteMany({ where: { seller } })
    await prisma.user.deleteMany({ where: { email: { in: emails } } })
    await prisma.$disconnect()
  })
  await once(server, 'listening')
  const address = server.address()
  assert(address && typeof address !== 'string')
  const base = 'http://127.0.0.1:' + address.port + '/api'
  const api = (cookie: string, path: string, data?: object) => fetch(base + path, {
    method: data ? 'POST' : 'GET', headers: { cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
  const [seller, buyer, other] = await Promise.all(emails.map(async email => {
    const res = await api('', '/auth/register', { email, password: randomUUID(), campus: '南区', displayName: '验收同学' })
    assert.equal(res.status, 201)
    return res.headers.get('set-cookie')!.split(';')[0]
  }))
  const create = async () => {
    const res = await api(seller, '/listings', { title: randomUUID(), location: '南门', price: '12.50',
      category: 'OTHER', condition: 'NEW', description: '测试' })
    assert.equal(res.status, 201)
    return (await res.json()).item.id
  }
  const id = await create()
  const visit='/community/visits/'+id
  const counters=async()=> (await (await api('', '/listings/'+id)).json()).item
  await api(seller,visit,{})
  assert.equal((await counters()).viewCount,0)
  await Promise.all([api(buyer,visit,{}),api(buyer,visit,{})])
  assert.equal((await counters()).viewCount,1)
  const guest=await api('',visit,{})
  const reader=guest.headers.get('set-cookie')!.split(';')[0]
  await api(reader,visit,{})
  await api(buyer,'/community/clear-visits',{})
  await api(buyer,visit,{})
  assert.equal((await counters()).viewCount,2)
  const favorite = '/trade/favorites/' + id
  assert.equal((await api('', favorite, { favorite: true })).status, 401)
  for (const on of [true, true, false, true]) {
    assert.equal((await api(buyer, favorite, { favorite: on })).status, 200)
    const saved = await (await api(buyer, '/listings/favorites')).json()
    assert.equal(saved.total, Number(on))
    const current=await counters()
    assert.equal(current.favoriteCount,Number(on))
    assert.equal(current.heat,on?7:2)
    if (on) assert.equal(saved.items[0].favorite, true)
  }
  assert.equal((await (await api(other, '/listings/favorites')).json()).total, 0)
  const path = '/trade/appointments'
  const input = { listingId: id, scheduledAt: new Date(Date.now() + 3600000).toISOString() }
  const act = (cookie: string, key: string, action: string) => api(cookie, path + '/' + key + '/action', { action })
  const rate = (cookie: string, key: string, rating = 5) => api(cookie, path + '/' + key + '/reviews', { rating })
  const state = async () => (await prisma.listing.findUniqueOrThrow({ where: { id } })).status
  assert.equal((await api(seller, path, input)).status, 409)
  assert.equal((await api(buyer, path, { ...input, scheduledAt: new Date(0).toISOString() })).status, 400)
  const repeated = await Promise.all([api(buyer, path, input), api(buyer, path, input)])
  assert.deepEqual(repeated.map(r=>r.status).sort(), [201,409])
  const a = (await repeated.find(r=>r.ok)!.json()).appointment.id
  assert.equal((await act(buyer, a, 'accept')).status, 403)
  assert.equal((await act(other, a, 'cancel')).status, 404)
  assert.equal((await rate(buyer, a)).status, 409)
  const b = (await (await api(other, path, input)).json()).appointment.id
  const race = await Promise.all([act(seller, a, 'accept'), act(seller, b, 'accept')])
  assert.deepEqual(race.map(r=>r.status).sort(), [200,409])
  assert.equal(await state(), 'RESERVED')
  const discover=await (await api('', '/discover')).json()
  assert(!discover.spotlight.some((i:{id:string})=>i.id===id))
  assert(discover.spotlight.length<=5)
  const winner = race[0].ok ? a : b
  assert.equal((await act(seller, winner, 'cancel')).status, 200)
  assert.equal(await state(), 'AVAILABLE')
  const c = (await (await api(buyer, path, input)).json()).appointment.id
  assert.equal((await act(seller, c, 'accept')).status, 200)
  const reschedule=(cookie:string,action:string,version:number,time?:string)=>api(cookie,path+'/'+c+'/reschedule',{action,version,time})
  const revisedTime=new Date(Date.now()+5400000).toISOString()
  assert.equal((await reschedule(other,'propose',0,revisedTime)).status,404)
  assert.equal((await reschedule(buyer,'propose',0,revisedTime)).status,200)
  assert.equal((await reschedule(buyer,'approve',1)).status,409)
  assert.equal((await reschedule(seller,'decline',1)).status,200)
  assert.equal((await reschedule(buyer,'propose',2,revisedTime)).status,200)
  assert.equal((await reschedule(seller,'approve',1)).status,409)
  assert.equal((await prisma.appointment.findUniqueOrThrow({where:{id:c}})).scheduledAt.toISOString(),input.scheduledAt)
  assert.equal((await reschedule(seller,'approve',3)).status,200)
  assert.equal((await prisma.appointment.findUniqueOrThrow({where:{id:c}})).scheduledAt.toISOString(),revisedTime)
  assert.equal((await act(buyer, c, 'confirm')).status, 200)
  assert.equal((await reschedule(seller,'propose',4,input.scheduledAt)).status,409)
  assert.equal(await state(), 'RESERVED')
  assert.equal((await act(buyer, c, 'confirm')).status, 409)
  assert.equal((await act(seller, c, 'confirm')).status, 200)
  assert.equal(await state(), 'SOLD')
  assert.equal((await act(buyer, c, 'cancel')).status, 409)
  assert.equal((await rate(other, c)).status, 404)
  assert.equal((await rate(buyer, c, 6)).status, 400)
  assert.equal((await rate(buyer, c)).status, 201)
  assert.equal((await rate(buyer, c)).status, 409)
  assert.equal((await rate(seller, c, 4)).status, 201)
  assert.equal((await (await api(seller, '/listings/' + id)).json()).item.rating, 5)
  const next = await create()
  const d = (await (await api(buyer, path, { ...input, listingId: next })).json()).appointment.id
  assert.equal((await api(seller, '/listings/' + next + '/offline', {})).status, 200)
  assert.equal((await prisma.appointment.findUniqueOrThrow({ where: { id: d } })).status, 'CANCELLED')
})
