import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { app } from '../src/app.js'
import { prisma } from '../src/db/prisma.js'

test('发布、搜索、跨用户权限、编辑和下架后的可见性', async t => {
  const server = app.listen(0, '127.0.0.1')
  const key = randomUUID()
  const emails = ['a', 'b'].map(prefix => prefix + key + '@example.com')
  t.after(async () => {
    server.close()
    await prisma.listing.deleteMany({ where: { seller: { email: { in: emails } } } })
    await prisma.user.deleteMany({ where: { email: { in: emails } } })
    await prisma.$disconnect()
  })
  await once(server, 'listening')
  const address = server.address()
  assert(address && typeof address !== 'string')
  const base = 'http://127.0.0.1:' + address.port + '/api'
  const call = (path: string, cookie = '', body?: object, method = body ? 'POST' : 'GET') =>
    fetch(base + '/listings' + path, {
      method, headers: { cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })
  const [a,b] = await Promise.all(emails.map(async email => {
    const result = await fetch(base + '/auth/register', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: randomUUID(), campus: '南区', displayName: '同学' }),
    })
    assert.equal(result.status, 201)
    return result.headers.get('set-cookie')!.split(';')[0]
  }))
  const data = { title: key, description: '课本', price: '3.20', condition: 'GOOD', category: 'TEXTBOOK', location: '东门' }
  assert.equal((await call('', '', data)).status, 401)
  assert.equal((await call('/mine')).status, 401)
  for (const invalid of [{ price: '1.222' }, { price: -1 }, { sellerId: 'other' }, { title: ' ' }]) {
    assert.equal((await call('', a, { ...data, ...invalid })).status, 400)
  }
  const criteria={q:key,category:'TEXTBOOK',condition:'GOOD',campus:'南区',place:'东门',max:'4'}
  const save={name:'教材到货',criteria}
  assert.equal((await call('/alerts','',save)).status,401)
  assert.equal((await call('/alerts',b,{...save,criteria:{min:'5',max:'2'}})).status,400)
  const saved=await (await call('/alerts',b,save)).json()
  assert(saved.id)
  assert.equal((await (await call('/alerts',b,save)).json()).id,saved.id)
  assert.equal((await fetch(base+'/listings/alerts/'+saved.id,{method:'DELETE',headers:{cookie:b,Origin:'https://example.org'}})).status,403)
  assert.equal((await call('/alerts/'+saved.id,a,undefined,'DELETE')).status,204)
  assert.equal((await (await call('/alerts',b)).json()).length,1)
  const result = await call('', a, data)
  assert.equal(result.status, 201)
  const { item } = await result.json()
  const path = '/' + item.id
  const availability=await call(path+'/availability')
  assert.equal(availability.headers.get('Cache-Control'),'no-store')
  assert.deepEqual(await availability.json(),{status:'AVAILABLE'})
  const matched=()=>prisma.notice.count({where:{kind:'wish',listingId:item.id,user:{email:emails[1]}}})
  assert.equal(await matched(),1)
  assert.equal((await call(path,a,{price:'3.90'},'PATCH')).status,200)
  assert.equal(await matched(),1)
  assert.equal((await call(path,a,{price:'3.20'},'PATCH')).status,200)
  const contact=async(data:object)=>fetch(base+'/community/contacts/'+item.seller.id,{method:'POST',headers:{cookie:b,'Content-Type':'application/json'},body:JSON.stringify(data)})
  assert.equal((await contact({blocked:true,muted:true})).status,204)
  assert.equal((await contact({hidden:true})).status,204)
  assert.equal((await (await call('?q='+key,b)).json()).total,0)
  assert.equal((await (await call('?q='+key,a)).json()).total,1)
  assert.equal((await (await call(path,b)).json()).item.contact.blocked,true)
  const userId=(await prisma.user.findUniqueOrThrow({where:{email:emails[1]}})).id
  await prisma.follow.create({data:{userId,sellerId:item.seller.id}})
  await prisma.keyword.create({data:{userId,term:key}})
  await prisma.wish.create({data:{userId,name:key,budget:5,campus:''}})
  await contact({blocked:false})
  const muted=await (await call('',a,{...data,title:key+'第二册'})).json()
  assert.equal(await prisma.notice.count({where:{userId,listingId:muted.item.id}}),0)
  await prisma.favorite.createMany({data:[item,muted.item].map(row=>({userId,listingId:row.id,folder:'教材'}))})
  const ranked=await (await call('/favorites?folder=教材&sort=drops',b)).json()
  assert.deepEqual(ranked.items.map((row:{id:string})=>row.id),[item.id,muted.item.id])
  assert.equal((await call('?state=OFFLINE',b)).status,400)
  await call('/'+muted.item.id+'/offline',a,{})
  assert.equal(await prisma.notice.count({where:{userId,body:{contains:muted.item.title+'」已下架'}}}),0)
  const mine=await (await call('/mine?state=OFFLINE&q='+key,a)).json()
  assert.deepEqual(mine.states,{AVAILABLE:1,OFFLINE:1})
  assert.equal(mine.total,1)
  assert.equal(mine.items[0].id,muted.item.id)
  assert.deepEqual((await (await call('/mine?state=OFFLINE',b)).json()).states,{})
  assert.equal((await contact({hidden:false,blocked:false,muted:false})).status,204)
  assert.equal(await prisma.follow.count({where:{userId,sellerId:item.seller.id}}),1)
  assert.equal((await (await call('?q='+key,b)).json()).total,1)
  assert.equal((await call('/alerts/'+saved.id,b,undefined,'DELETE')).status,204)
  assert.equal((await (await call('/alerts',b)).json()).length,0)
  assert.equal('email' in item.seller, false)
  const query = '?q=' + key + '&category=TEXTBOOK'
  assert.equal((await (await call(query)).json()).total, 1)
  assert.equal((await (await call('/mine', b)).json()).total, 0)
  assert.equal((await call(path, b, { title: 'x' }, 'PATCH')).status, 403)
  assert.equal((await call(path + '/offline', b, {})).status, 403)
  assert.equal((await call(path, a, { price: '5' }, 'PATCH')).status, 200)
  assert.equal((await (await call(path)).json()).item.price, '5')
  await prisma.conversation.create({data:{listingId:item.id,guestId:userId}})
  await prisma.relistWatch.create({data:{listingId:item.id,userId}})
  assert.equal((await call(path + '/offline', a, {})).status, 200)
  assert.equal(await prisma.notice.count({where:{userId,body:{contains:key+'」已下架'}}}),1)
  assert.equal((await call(path, a, { title: 'x' }, 'PATCH')).status, 409)
  assert.deepEqual(await (await call(path+'/availability',b)).json(),{status:'OFFLINE'})
  assert.deepEqual(await (await call('/missing/availability')).json(),{status:'OFFLINE'})
  assert.equal((await call(path, b)).status, 404)
  assert.equal((await call(path)).status, 404)
  assert.equal((await (await call(query)).json()).total, 0)
  assert.equal((await (await call('/mine', a)).json()).items[0].status, 'OFFLINE')
  assert.equal((await call(path, a)).status, 200)
  const bike=await (await call('',a,{...data,title:'自行车'+key})).json()
  const find=async(q:string,extra='')=>(await call('?q='+encodeURIComponent(q)+extra,b)).json()
  assert.equal((await find('单车'+key)).items[0].id,bike.item.id)
  assert.equal((await find('单车'+key,'&exact=1')).total,0)
  assert.equal((await find('自形车'+key)).items[0].id,bike.item.id)
  const empty=await find('自行车配件'+key)
  assert.equal(empty.total,0)
  assert(empty.related.length>0&&empty.related.length<=3)
  assert.equal((await find('单车'+key,'&max=1')).total,0)
})
