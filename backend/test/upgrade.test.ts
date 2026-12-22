import {test} from 'node:test'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {app} from '../src/app.js'
import {prisma} from '../src/db/prisma.js'

test('热榜、订阅、候补、屏蔽、批量审核和活动',async t=>{
  process.env.NODE_ENV='test'
  process.env.MAIL_TEST='1'
  const server=app.listen(0,'127.0.0.1')
  const emails=Array.from({length:4},()=>randomUUID()+'@example.com')
  const password=randomUUID()
  const cookies=['','','','']
  const ids:string[]=[]
  const key=randomUUID()
  t.after(async()=>{
    server.close()
    const seller={email:emails[0]}
    await prisma.report.deleteMany({where:{reporterId:{in:ids}}})
    await prisma.appointment.deleteMany({where:{seller}})
    await prisma.listing.deleteMany({where:{seller}})
    await prisma.user.deleteMany({where:{email:{in:emails}}})

    await prisma.campaign.deleteMany({where:{body:key}})
    if(ids[3])await prisma.audit.deleteMany({where:{actor:ids[3]}})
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
  for(const [i,email] of emails.entries()){
    const result=await api(i,'auth/register',{email,password,displayName:'验收同学',campus:'东区'},201)
    ids.push(result.user.id)
  }
  await prisma.user.update({where:{id:ids[3]},data:{role:'ADMIN'}})
  await api(1,'community/keywords',{term:key,enabled:true},204)
  const body={title:key,category:'LIVING',description:'候补测试',location:'图书馆',condition:'GOOD',deal:'不议价',price:'8'}
  const {item}=await api(0,'listings',body,201)
  const second=await api(0,'listings',body,201)
  await api(0,'listings',body,409)
  assert((await api(1,'community/inbox')).notices.some((n:{body:string})=>n.body.includes('关键词订阅')))
  const {id}=await api(1,'community/talk/'+item.id,{})
  const chat='community/chat/'+id
  await api(2,chat+'/typing',{active:true},404)
  await api(1,chat+'/typing',{active:true,draft:'不会上传'},400)
  await api(1,chat+'/typing',{active:true},204)
  await api(1,chat+'/typing',{active:false},204)
  await api(1,chat,{offer:'5'},409)
  await api(0,'community/contacts/'+ids[1],{blocked:true,muted:true},204)
  await api(1,chat,{body:'尝试发送'},409)
  await api(0,'community/contacts/'+ids[1],{blocked:false,muted:true},204)
  await api(1,chat,{body:'你好'},201)
  await api(1,chat,{body:'还在吗'},201)
  assert.equal((await api(0,'community/unread')).messages,0)
  await api(1,'listings/'+item.id+'/share',{})
  assert.equal((await api(1,'listings/'+item.id+'/share',{})).heat,11)
  for(const period of ['today','week','rising']){
    const data=await api(1,'discover?period='+period)
    assert(Array.isArray(data.spotlight))
  }
  const booking={listingId:item.id,waitlist:true,scheduledAt:new Date(Date.now()+3600000).toISOString()}
  const first=(await api(1,'trade/appointments',booking,201)).appointment
  const next=(await api(2,'trade/appointments',booking,201)).appointment
  const act=(id:string,action:string)=>api(0,'trade/appointments/'+id+'/action',{action})
  await act(first.id,'accept')
  assert.equal((await api(2,'trade/appointments')).appointments[0].status,'PENDING')
  await act(first.id,'cancel')
  assert((await api(2,'community/inbox')).notices.some((n:{body:string})=>n.body.includes('已轮到你')))
  await act(next.id,'accept')
  await act(next.id,'cancel')
  assert.equal((await api(1,'listings/'+item.id)).item.heat,41)
  const batch={ids:[item.id,second.item.id],action:'APPROVE',note:'验收通过'}
  await api(1,'admin/batch',batch,403)
  await api(3,'admin/batch',{...batch,ids:[item.id,'absent']},409)
  assert.equal((await api(1,'listings/'+item.id)).item.reviewed,false)
  await api(3,'admin/batch',batch,204)
  assert.equal((await api(1,'listings/'+item.id)).item.reviewed,true)
  const report=(await api(1,'reports',{listingId:item.id,reason:'测试'} ,201)).report
  await api(3,'admin/batch',{ids:[report.id],action:'DISMISSED',note:'验收'},204)
  assert.equal((await api(1,'reports/mine')).items[0].status,'DISMISSED')
  await api(3,'admin/listings/'+item.id+'/promote',{enabled:true},204)
  assert((await api(1,'discover')).spotlight.some((i:{id:string})=>i.id===item.id))
  await api(3,'admin/campaigns',{title:'验收',body:key,filter:'TEXTBOOK',enabled:false},204)
  assert((await api(3,'admin/insights')).campaigns.some((c:{body:string})=>c.body===key))
  assert.equal((await api(1,'community/people/'+ids[0])).minutes,null)
  assert.match((await api(1,'listings/book/9780131103627')).title,/Programming/)
})
