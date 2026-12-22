import assert from 'node:assert/strict'
import { test } from 'node:test'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { app } from '../src/app.js'
import { prisma } from '../src/db/prisma.js'

test('独立开发库中八人并发收藏与竞争预约，只有一笔完成', async t => {
  const db=new URL(process.env.DATABASE_URL!)
  assert(process.env.CAMPUS_MODE==='dev'&&db.pathname==='/campus_market_dev'&&['localhost','127.0.0.1'].includes(db.hostname))
  const server = app.listen(0, '127.0.0.1')
  const emails = Array.from({ length: 9 }, () => randomUUID() + '@example.com')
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
  const [seller, ...buyers] = await Promise.all(emails.map(async email => {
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
  const saved=await Promise.all(buyers.map(cookie=>api(cookie,'/trade/favorites/'+id,{favorite:true})))
  assert(saved.every(r=>r.ok))
  const item=await prisma.listing.findUniqueOrThrow({where:{id}})
  assert.equal(item.favoriteCount,8)
  const path='/trade/appointments'
  const input={listingId:id,scheduledAt:new Date(Date.now()+3600000).toISOString()}
  const ids=await Promise.all(buyers.map(async cookie=>{
    const res=await api(cookie,path,input)
    assert.equal(res.status,201)
    return (await res.json()).appointment.id
  }))
  const act=(i:number,action:string,cookie=seller)=>api(cookie,path+'/'+ids[i]+'/action',{action})
  const results=await Promise.all(ids.map((_,i)=>act(i,'accept')))
  assert.deepEqual(results.map(r=>r.status).sort(),[200,...Array(7).fill(409)])
  const winner=results.findIndex(r=>r.ok)
  assert.equal((await act(winner,'confirm',buyers[winner])).status,200)
  const confirmations=await Promise.all([act(winner,'confirm'),act(winner,'confirm')])
  assert.deepEqual(confirmations.map(r=>r.status).sort(),[200,409])
  assert.equal(await prisma.appointment.count({where:{listingId:id,status:'COMPLETED'}}),1)
  const notices=await prisma.notice.findMany({where:{listingId:id,body:{contains:'已售出'}}})
  assert.equal(notices.length,7)
  assert.equal(new Set(notices.map(n=>n.userId)).size,7)
})
