import assert from 'node:assert/strict'
import { test } from 'node:test'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { app } from '../src/app.js'
import { prisma } from '../src/db/prisma.js'

test('青大地图筛选、标价记录、收藏分组和后台分权',async t=>{
  const emails=Array.from({length:3},()=>randomUUID()+'@example.com')
  const server=app.listen(0,'127.0.0.1')
  t.after(async()=>{
    server.close()
    await prisma.listing.deleteMany({where:{seller:{email:emails[0]}}})
    await prisma.user.deleteMany({where:{email:{in:emails}}})
    await prisma.$disconnect()
  })
  await once(server,'listening')
  const addr=server.address()
  assert(addr&&typeof addr!=='string')
  const base='http://127.0.0.1:'+addr.port+'/api/'
  const auth:string[]=[]
  async function send(i:number,path:string,data?:object,method=data?'POST':'GET',status?:number){
    const r=await fetch(base+path,{method,headers:{cookie:auth[i]||'','Content-Type':'application/json'},body:JSON.stringify(data)})
    if(status){assert.equal(r.status,status);return}
    if(!r.ok)assert.fail(path+' '+r.status+' '+await r.text())
    if(!auth[i])auth[i]=r.headers.get('set-cookie')!.split(';')[0]
    return r.json()
  }
  for(const [i,email] of emails.entries())await send(i,'auth/register',{email,password:randomUUID(),displayName:'测试',campus:'浮山校区'})
  const location='浮山校区 · 仁园餐厅',title=randomUUID()
  const item=(await send(0,'listings',{title,location,price:'18',description:'成色良好',category:'OTHER',condition:'NEW'})).item
  const path='listings/'+item.id
  await send(1,'trade/favorites/'+item.id,{favorite:true})
  await send(1,'community/folders/'+item.id,{folder:'书'})
  await send(2,'community/folders/'+item.id,{folder:'私有'},'POST',409)
  await send(0,path,{price:'12'},'PATCH')
  assert.deepEqual((await send(1,path)).item.prices.map((p:any)=>Number(p.price)),[18,12])
  assert.equal((await send(1,'listings/favorites?folder=书&quick=drops&place='+encodeURIComponent(location))).total,1)
  assert.equal((await send(1,'listings?place=金家岭校区&q='+title)).total,0)
  assert.ok((await send(1,'listings/places')).some((r:any)=>r.location===location&&r.count>0))
  await send(1,'community/visits/'+item.id,{})
  const cleared=await send(1,'community/clear-visits',{undoable:true})
  assert.equal((await send(1,'listings?feed=history')).total,0)
  await send(2,'community/restore-visits',cleared,'POST',204)
  assert.equal((await send(1,'listings?feed=history')).total,0)
  await send(1,'community/restore-visits',cleared,'POST',204)
  assert.equal((await send(1,'listings?feed=history')).total,1)
  const chat='community/chat/'+(await send(1,'community/talk/'+item.id,{})).id
  const msg={body:'到了',clientId:randomUUID()}
  await Promise.all([send(1,chat,msg),send(1,chat,msg)])
  assert.equal((await send(0,chat)).messages.length,1)
  await send(0,path+'/offline',{})
  await send(1,path+'/revise',{price:'9'},'POST',403)
  await send(0,path+'/revise',{price:'9'})
  assert.equal((await send(1,path)).item.price,'9')
  await send(0,path+'/offline',{})
  await send(0,path+'/relist',{})
  const notices=(await send(1,'community/inbox')).notices
  assert.ok(notices.some((n:any)=>n.body.includes('重新上架')))
  await prisma.user.update({where:{email:emails[2]},data:{role:'ADMIN',adminScope:'DELIVERY'}})
  await send(2,'admin/dispatch')
  await send(2,'admin/users',undefined,'GET',403)
  await send(2,'admin/batch',{},'POST',403)
  await prisma.user.update({where:{email:emails[2]},data:{adminScope:'REVIEW'}})
  await send(2,'admin/listings')
  await send(2,'admin/couriers',undefined,'GET',403)
})
