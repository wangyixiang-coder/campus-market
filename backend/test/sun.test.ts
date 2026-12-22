import {test} from 'node:test'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {app} from '../src/app.js'
import {prisma} from '../src/db/prisma.js'
import {testMailbox} from '../src/mail.js'
import {expire} from '../src/expiry.js'

test('专区、关注、超时释放、租赁归还、管理与邮箱验证',async t=>{
  process.env.NODE_ENV='test'
  process.env.MAIL_TEST='1'
  const server=app.listen(0,'127.0.0.1')
  const emails=Array.from({length:3},()=>randomUUID()+'@example.com')
  const password=randomUUID()
  const cookies=['','','']
  const ids:string[]=[]
  const key=randomUUID()
  t.after(async()=>{
    server.close()
    const seller={email:emails[0]}
    await prisma.appointment.deleteMany({where:{seller}})
    await prisma.listing.deleteMany({where:{seller}})
    await prisma.user.deleteMany({where:{email:{in:emails}}})
    if(ids[2])await prisma.audit.deleteMany({where:{actor:ids[2]}})
    await prisma.bulletin.deleteMany({where:{body:key}})
    await prisma.$disconnect()
  })
  await once(server,'listening')
  const address=server.address()
  assert(address&&typeof address!=='string')
  async function api(index:number,path:string,data?:object,status=200){
    const response=await fetch('http://127.0.0.1:'+(address as {port:number}).port+'/api/'+path,{
      method:data?'POST':'GET',headers:{'Content-Type':'application/json',cookie:cookies[index]},body:JSON.stringify(data)})
    assert.equal(response.status,status,path+' got '+response.status)
    if(response.ok&&response.headers.has('set-cookie'))cookies[index]=response.headers.get('set-cookie')!.split(';')[0]
    return response.json().catch(()=>null)
  }
  for(const [index,email] of emails.entries()){
    const {user}=await api(index,'auth/register',{email,password,campus:key,displayName:'校园测试'},201)
    ids.push(user.id)
  }
  await prisma.user.update({where:{id:ids[2]},data:{role:'ADMIN'}})
  const listing={title:key,description:'测试',price:'5.50',location:'食堂',category:'TEXTBOOK',condition:'NEW',course:'物理'}
  const create=async(zone:string,price='0')=>(await api(0,'listings',{...listing,zone,price},201)).item.id
  await api(1,'community/follow/'+ids[0],{followed:true})
  const rental=await create('RENT','5.50')
  assert((await api(1,'community/inbox')).notices.some((x:{listingId:string})=>x.listingId===rental))
  assert.equal((await api(1,'listings?following=1&min=5&max=6&course=物理&condition=NEW')).total,1)
  await api(0,'listings/'+rental+'/offline',{})
  await api(1,'listings/'+rental+'/relist',{},409)
  await api(0,'listings/'+rental+'/relist',{})
  const scheduledAt=new Date(Date.now()+86400000).toISOString()
  const returnAt=new Date(Date.now()+2.5*86400000).toISOString()
  const reserve=async(listingId:string,extra={})=>(await api(1,'trade/appointments',{listingId,scheduledAt,...extra},201)).appointment
  const act=(user:number,id:string,action:string)=>api(user,'trade/appointments/'+id+'/action',{action})
  const state=async(id:string)=>(await prisma.listing.findUniqueOrThrow({where:{id}})).status
  const lease=await reserve(rental,{terms:'原地归还',returnAt})
  assert.equal(lease.agreedPrice,'11')
  await act(0,lease.id,'accept')
  for(const who of [0,1,1])await act(who,lease.id,'confirm')
  assert.equal(await state(rental),'RESERVED')
  await act(0,lease.id,'confirm')
  assert.equal(await state(rental),'AVAILABLE')
  const sale=await create('SALE','5')
  const booking=await reserve(sale)
  await act(0,booking.id,'accept')
  await expire(new Date(Date.now()+2*86400000),sale)
  assert.equal(await state(sale),'AVAILABLE')
  const again=await reserve(sale)
  await act(0,again.id,'accept')
  await act(1,again.id,'confirm')
  await expire(new Date(Date.now()+2*86400000),sale)
  assert.equal(await state(sale),'RESERVED')
  const found=await create('FOUND')
  await api(1,'trade/appointments',{listingId:found,scheduledAt},409)
  await api(2,'admin/listings/'+found+'/offline',{})
  await api(0,'listings/'+found+'/relist',{},409)
  await api(1,'admin/bulletins',{body:key},403)
  await api(2,'admin/bulletins',{body:key},204)
  assert((await api(0,'discover')).bulletins.some((b:{body:string})=>b.body===key))
  const email=emails[1]
  await api(1,'mail/code',{email,purpose:'verify'},204)
  const code=testMailbox.get(email)
  assert(code)
  await api(1,'mail/confirm',{email,purpose:'verify',code},204)
  assert.equal((await api(1,'auth/me')).user.emailVerified,true)
  await api(1,'mail/confirm',{email,purpose:'verify',code},400)
  await api(1,'mail/code',{email,purpose:'reset'},204)
  const next=randomUUID()
  await api(1,'mail/confirm',{email,purpose:'reset',code:testMailbox.get(email),password:next},204)
  await api(1,'auth/me',undefined,401)
  await api(1,'auth/login',{email,password:next})
  await api(2,'admin/users/'+ids[1]+'/ban',{enabled:true,note:'验收'},204)
  await api(1,'auth/me',undefined,401)
  await api(1,'auth/login',{email,password:next},403)
  await api(2,'admin/users/'+ids[1]+'/ban',{enabled:false,note:'验收'},204)
  await api(1,'auth/login',{email,password:next})
  assert((await api(2,'admin/logs?target='+ids[1])).length>=1)
})
