import assert from 'node:assert/strict'
import { test } from 'node:test'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { app } from '../src/app.js'
import { prisma } from '../src/db/prisma.js'

test('校园配送审核、同校区并发接单、交件、申诉与签收', async t => {
  const server = app.listen(0,'127.0.0.1')
  const emails = Array.from({length:6},()=>randomUUID()+'@example.com')
  const campus = '测试区'+randomUUID()
  t.after(async()=>{
    server.close()
    const users = await prisma.user.findMany({where:{email:{in:emails}},select:{id:true}})
    await prisma.audit.deleteMany({where:{actor:{in:users.map(u=>u.id)}}})
    await prisma.appointment.deleteMany({where:{seller:{email:emails[0]}}})
    await prisma.listing.deleteMany({where:{seller:{email:emails[0]}}})
    await prisma.user.deleteMany({where:{email:{in:emails}}})
    await prisma.$disconnect()
  })
  await once(server,'listening')
  const address=server.address()
  assert(address&&typeof address!=='string')
  const base='http://127.0.0.1:'+address.port+'/api'
  const cookies:string[]=[]
  const api=(i:number,path:string,data?:object)=>fetch(base+path,{
    method:data?'POST':'GET',headers:{cookie:cookies[i]??'','Content-Type':'application/json'},body:JSON.stringify(data)
  })
  const get=async(i:number,path:string,data?:object)=>{
    const r=await api(i,path,data)
    if(!r.ok)assert.fail(path+' '+r.status+' '+await r.text())
    return r.json()
  }
  const hall='/trade/delivery',admin='/admin/couriers',trade='/trade/appointments'
  assert.equal((await api(-1,hall)).status,401)
  for(const [i,email] of emails.entries()){
    const r=await api(i,'/auth/register',{email,password:randomUUID(),campus:i===4?'西校区':campus,displayName:'测试'+i})
    assert.equal(r.status,201)
    cookies.push(r.headers.get('set-cookie')!.split(';')[0])
  }
  await prisma.user.update({where:{email:emails[5]},data:{role:'ADMIN'}})
  assert.equal((await api(2,admin)).status,403)
  async function review(i:number,status:string){
    const profile=(await get(i,hall)).profile
    return get(5,admin+'/'+profile.userId,{updatedAt:profile.updatedAt,status,note:'测试反馈'})
  }
  for(const i of [0,1,2,3,4]){
    await get(i,hall+'/apply',{statement:'图书馆 晚上'})
    assert.equal((await get(i,hall)).canClaim,false)
    await review(i,'APPROVED')
  }
  const listingId=(await get(0,'/listings',{title:randomUUID(),location:'南门',price:'9.99',category:'OTHER',condition:'NEW',description:'配送测试'})).item.id
  const scheduledAt=new Date(Date.now()+3600000).toISOString()
  const id=(await get(1,trade,{listingId,scheduledAt})).appointment.id
  const act=(i:number,action:string,code?:string)=>api(i,trade+'/'+id+'/action',{action,code})
  const request=hall+'/request/'+id
  const fields={destination:'图书馆门口',fee:'2.50',instructions:'背蓝色包'}
  assert.equal((await api(1,request,fields)).status,409)
  assert.equal((await act(0,'accept')).status,200)
  assert.equal((await api(0,request,fields)).status,404)
  assert.equal((await api(1,request,{...fields,fee:'-2'})).status,400)
  const read=async()=> (await get(1,trade)).appointments[0].delivery
  const op=(i:number,d:any,action:string,code?:string)=>api(i,hall+'/'+d.id+'/action',{version:d.version,action,code})
  await get(1,request,fields)
  assert.equal((await api(1,request,fields)).status,409)
  assert.equal((await op(1,await read(),'approve')).status,409)
  assert.equal((await op(0,await read(),'withdraw')).status,200)
  assert.equal(await read(),null)
  await get(1,request,fields)
  assert.equal((await op(0,await read(),'approve')).status,200)
  const d=await read()
  for(const i of [0,1,4]){
    assert.equal((await get(i,hall)).available.length,0)
    assert.equal((await op(i,d,'claim')).status,409)
  }
  const task=(await get(2,hall)).available[0]
  const adminBoard=await get(5,'/admin/dispatch')
  assert.ok(adminBoard.jobs.some((j:any)=>j.id===d.id))
  assert.equal(adminBoard.jobs.find((j:any)=>j.id===d.id).instructions,undefined)
  assert.equal(task.instructions,undefined)
  assert.equal(task.appointment.buyer,undefined)
  const results=await Promise.all([op(2,d,'claim'),op(3,d,'claim')])
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409])
  const rider=results[0].ok?2:3
  assert.equal((await get(rider,hall)).assigned[0].instructions,fields.instructions)
  const report=async(i:number,kind:string)=>api(i,hall+'/'+d.id+'/problem',{kind,note:'配送员现场说明',version:(await read()).version})
  assert.equal((await report(1,'物品损坏')).status,409)
  assert.equal((await report(rider,'临时无法配送')).status,204)
  assert.equal((await read()).status,'OPEN')
  assert.equal((await op(rider,await read(),'claim')).status,200)
  assert.equal((await op(rider,await read(),'release')).status,200)
  assert.equal((await op(rider,d,'claim')).status,409)
  await review(rider,'PAUSED')
  assert.equal((await op(rider,await read(),'claim')).status,409)
  await review(rider,'APPROVED')
  assert.equal((await op(rider,await read(),'claim')).status,200)
  assert.equal((await act(0,'confirm')).status,409)
  assert.equal((await op(rider,await read(),'pickup')).status,200)
  assert.equal((await op(1,await read(),'handover')).status,409)
  const room=hall+'/trips/'+d.id
  await get(0,room,{action:'say',body:'到了'})
  assert.equal((await get(rider,room)).messages[0].body,'到了')
  assert.equal((await api(4,room)).status,404)
  assert.equal((await read()).handoff,undefined)
  const code=async()=>(await get(rider,hall)).assigned[0].handoff.code
  const pickup=await code()
  assert.equal((await op(0,await read(),'handover')).status,409)
  assert.equal((await op(0,await read(),'handover',pickup)).status,200)
  assert.equal((await act(1,'cancel')).status,409)
  assert.equal((await act(1,'confirm')).status,409)
  assert.equal((await op(rider,await read(),'release')).status,409)
  await get(1,trade+'/'+id+'/dispute',{reason:'核对交接'})
  assert.equal((await op(rider,await read(),'arrive')).status,409)
  assert.equal((await get(rider,hall)).assigned[0].paused,true)
  await get(5,'/admin/disputes/'+id,{cancel:false,note:'已核实'})
  for(const kind of ['联系不上','物品损坏']){
    assert.equal((await report(rider,kind)).status,204)
    assert.equal((await get(rider,hall)).assigned[0].paused,true)
    assert.equal((await op(rider,await read(),'arrive')).status,409)
    await get(5,'/admin/disputes/'+id,{cancel:false,note:'复核后恢复交接'})
  }
  assert.equal((await op(rider,await read(),'arrive')).status,200)
  assert.equal((await act(1,'confirm')).status,409)
  assert.equal((await act(1,'confirm',await code())).status,200)
  assert.equal((await api(rider,room)).status,404)
  await get(1,room,{action:'rate',rating:5,comment:'准时'})
  assert.equal((await api(1,room,{action:'rate',rating:1,comment:'重评'})).status,409)
  const done=await get(rider,hall)
  assert.equal(done.completed,1)
  assert.equal(Number(done.fees),2.5)
  assert.equal(done.assigned.length,0)
  assert.equal(done.history[0].status,'DONE')
  assert(done.history[0].transitAt)
  const income=hall+'/income'
  const settle=(i:number,settled:boolean)=>fetch(base+income+'/'+d.id,{
    method:'PUT',headers:{cookie:cookies[i],'Content-Type':'application/json'},body:JSON.stringify({settled})
  })
  const [bill]=await get(rider,income)
  assert.equal(bill.settledAt,null)
  assert.equal(Number(bill.fee),2.5)
  assert.deepEqual(await get(1,income),[])
  assert.equal((await settle(1,true)).status,404)
  assert.equal((await settle(rider,true)).status,204)
  const [paid]=await get(rider,income)
  assert(paid.settledAt)
  assert.equal(paid.finishedAt,bill.finishedAt)
  assert.equal((await get(1,trade)).appointments[0].delivery.settledAt,undefined)
  assert.equal((await settle(rider,false)).status,204)
  assert.equal((await get(rider,income))[0].settledAt,null)
  assert.equal((await get(1,trade)).appointments[0].listing.status,'SOLD')
})
