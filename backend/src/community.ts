import {listingClosed} from './listingAlerts.js'
import {preferences,settings,reminderFlags,publicIdentity} from './preferences.js'
import {isCampusPlace} from './qduPlaces.js'
import {courierStats} from './courierStats.js'
import { Router } from 'express'
import { z } from 'zod'
import { prisma } from './db/prisma.js'
import {blocked} from './rules.js'
import { award, recordVisit } from './heat.js'
import { identifyUser, requireUser } from './auth.js'
import type { Prisma } from './generated/prisma/client.js'

import {savePhoto} from './media.js'
export const community = Router()
export const jpeg = z.string().max(350000).regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/)
  .refine(v => Buffer.from(v.slice(23), 'base64').subarray(-2).toString('hex') === 'ffd9')
export const line = (max:number) => z.string().trim().min(1).max(max).refine(v=>!v.includes('\0'))
export const money = z.union([z.number(),z.string().trim()]).transform(String)
  .pipe(z.string().regex(/^(?:0|[1-9]\d{0,7})(?:\.\d{1,2})?$/))

export function notify(tx:Prisma.TransactionClient, userId:string, body:string, listingId?:string,kind='system',target?:string) {
  return tx.notice.create({data:{userId,body,listingId,kind,target}})
}
export async function cancelOthers(tx:Prisma.TransactionClient, listingId:string, except?:string, completedBuyer?:string) {
  const rows=await tx.appointment.updateManyAndReturn({
    where:{listingId,status:'PENDING',...(except?{id:{not:except},waitlist:false}:{})},
    data:{status:'CANCELLED'},select:{buyerId:true,listing:{select:{title:true}}},
  })
  if(except){
    const waiting=await tx.appointment.findMany({where:{listingId,status:'PENDING',waitlist:true,id:{not:except}},select:{buyerId:true,listing:{select:{title:true}}}})
    if(waiting.length)await tx.notice.createMany({data:waiting.map(w=>({userId:w.buyerId,kind:'trade',body:'「'+w.listing.title+'」已有买家，已为你保留候补。'}))})
  }
  if(!except)await listingClosed(tx,listingId,[...rows.map(r=>r.buyerId),...(completedBuyer?[completedBuyer]:[])])
  if(rows.length) await tx.notice.createMany({data:rows.map(r=>({
    userId:r.buyerId,kind:'trade',body:'「'+r.listing.title+'」'+(completedBuyer?'已售出':'已下架或被预约')+'，你的预约已取消。'
  }))})
}

community.get('/people/:id',async(req,res)=>{
  const id=req.params.id
  const person=await prisma.user.findUnique({where:{id},select:{
    shareOnline:true,shareMajor:true,shareGrade:true,publicProfile:true,studyMajor:true,studyGrade:true,presentAt:true,
    emailVerified:true,displayName:true,campus:true,bio:true,avatar:true,school:true,verification:true,
    receivedReviews:{orderBy:{createdAt:'desc'},take:10,select:{rating:true,content:true,createdAt:true}},
    listings:{where:{status:'AVAILABLE'},orderBy:{createdAt:'desc'},take:12,select:{id:true,title:true,price:true,zone:true}},
  }})
  if(!person) return res.status(404).json({message:'找不到用户'})
  const [completed,score,good,closed,noShows,reused]=await Promise.all([
    prisma.appointment.count({where:{status:'COMPLETED',OR:[{sellerId:id},{buyerId:id}]}}),
    prisma.review.aggregate({where:{recipientId:id},_count:true,_avg:{rating:true}}),
    prisma.review.count({where:{recipientId:id,rating:{gte:4}}}),
    prisma.appointment.count({where:{status:{in:['COMPLETED','CANCELLED']},OR:[{sellerId:id},{buyerId:id}],AND:[{OR:[{status:'COMPLETED'},{events:{some:{label:'卖家接受预约'}}}]}]}}),
    prisma.appointment.count({where:{noShowId:id}}),
    prisma.appointment.findMany({where:{status:'COMPLETED',OR:[{sellerId:id},{buyerId:id}]},distinct:['listingId'],select:{listingId:true}}),
  ])
  const [{minutes}]=await prisma.$queryRaw<{minutes:number|null}[]>`
    WITH messages AS (
      SELECT m."senderId",m."createdAt",lag(m."createdAt") OVER seq AS previous,
        lag(m."senderId") OVER seq AS last_sender
      FROM "ChatMessage" m JOIN "Conversation" c ON c.id=m."conversationId"
      JOIN listings l ON l.id=c."listingId"
      WHERE (c."guestId"=${id} OR l.seller_id=${id}) AND NOT m.withdrawn AND NOT m."systemAction"
      WINDOW seq AS (PARTITION BY m."conversationId" ORDER BY m."createdAt",m.id)
    ) SELECT round(avg(extract(epoch FROM ("createdAt"-previous))/60))::int AS minutes FROM messages
      WHERE "senderId"=${id} AND last_sender<>${id}`
  const {school,verification,emailVerified,shareOnline,shareMajor,shareGrade,publicProfile,studyMajor,studyGrade,presentAt,...info}=person
  const shared=publicProfile?{
    online:shareOnline?!!presentAt&&Date.now()-presentAt.getTime()<75000:undefined,
    studyMajor:shareMajor?studyMajor:undefined,studyGrade:shareGrade?studyGrade:undefined
  }:{avatar:null,bio:'',listings:[],receivedReviews:[]}
  const badge=verification==='VERIFIED'?(emailVerified?'校园与邮箱双认证':'校园认证'):emailVerified?'邮箱已验证':'未认证'
  const [delivery,violations,sold]=await Promise.all([courierStats(id),prisma.audit.count({where:{target:id,action:'登记违规'}}),prisma.appointment.count({where:{sellerId:id,status:'COMPLETED'}})])
  const credit=Math.max(0,Math.min(100,80+Math.min(10,completed*2)+Math.min(10,good*2)-noShows*10-violations*8-(score._count-good)*3))
  const honors=[verification==='VERIFIED'?'认证学生':'',sold>=5&&credit>=90&&good>=5?'优质卖家':'',delivery.excellent?'优秀配送员':''].filter(Boolean)
  const level=credit<60?'需改善':credit>=95?'信用优秀':credit>=85?'信用良好':completed===0?'校园新成员':'稳定交易者'
  // Display only aggregate trust signals on public profiles.
  res.json({...info,...shared,credit,breakdown:{completed:Math.min(10,completed*2),positive:Math.min(10,good*2),missed:noShows*10,violations:violations*8,low:(score._count-good)*3},honors,delivery,level,badge,minutes,kept:completed+noShows?Math.round(100*completed/(completed+noShows)):null,completion:closed?Math.round(100*completed/closed):null,noShows,reused:reused.length,school:publicProfile&&verification==='VERIFIED'?school:null,completed,rating:score._avg.rating,
    reviews:score._count,positive:score._count?Math.round(good/score._count*100):null})
})

community.post('/visits/:id',identifyUser,recordVisit)
community.use(requireUser)
community.get('/privacy',async(_req,res)=>res.json(await preferences(res.locals.user.id)))
community.put('/privacy',async(req,res)=>{
  const input=settings.safeParse(req.body)
  if(!input.success)return res.status(400).json({message:'请检查隐私设置和免打扰时段，起止时间不能相同'})
  await prisma.user.update({where:{id:res.locals.user.id},data:input.data,select:{id:true}})
  res.sendStatus(204)
})
// Transient presence only. Never persist or relay the contents of a draft.
community.post('/chat/:id/typing',async(req,res)=>{
  const value=z.strictObject({active:z.boolean()}).safeParse(req.body)
  if(!value.success)return res.sendStatus(400)
  const me:string=res.locals.user.id
  const room=await prisma.conversation.findFirst({where:{id:req.params.id,...participant(me)},
    select:{id:true,guestId:true,listing:{select:{sellerId:true,status:true}}}})
  if(!room)return res.sendStatus(404)
  const to=room.guestId===me?room.listing.sellerId:room.guestId
  if(room.listing.status!=='OFFLINE'&&!await blocked(prisma,me,to)){
    const payload=JSON.stringify({to,id:room.id,active:value.data.active})
    await prisma.$executeRaw`SELECT pg_notify('market_typing',${payload})`
  }
  res.sendStatus(204)
})
community.post('/chat/:id/bookmark',async(req,res)=>{
  const input=z.strictObject({messageId:line(100),saved:z.boolean()}).safeParse(req.body)
  if(!input.success)return res.status(400).json({message:'请选择消息'})
  const {messageId,saved}=input.data,userId=res.locals.user.id
  const row=await prisma.chatMessage.findFirst({where:{id:messageId,withdrawn:false,conversationId:req.params.id,conversation:participant(userId)},select:{id:true}})
  if(!row)return res.status(404).json({message:'消息已撤回或不可访问'})
  if(saved)await prisma.messageBookmark.createMany({data:[{userId,messageId}],skipDuplicates:true})
  else await prisma.messageBookmark.deleteMany({where:{userId,messageId}})
  res.sendStatus(204)
})
community.get('/chat/:id/offers',async(req,res)=>{
  const thread=await prisma.conversation.findFirst({where:{id:req.params.id,...participant(res.locals.user.id)},select:{
    price:true,listing:{select:{price:true}},messages:{where:{offer:{not:null}},select:{id:true,offer:true,quotedPrice:true,decision:true,createdAt:true},orderBy:[{createdAt:'asc'},{id:'asc'}]}
  }})
  if(!thread)return res.status(404).json({message:'找不到对话'})
  res.json(thread)
})
community.get('/keywords',async(_req,res)=>{
  const list=await prisma.keyword.findMany({where:{userId:res.locals.user.id},select:{term:true}})
  res.json(list.map(x=>x.term))
})
community.post('/keywords',async(req,res)=>{
  const fields=z.strictObject({term:line(40).toLowerCase(),enabled:z.boolean()}).safeParse(req.body)
  if(!fields.success)return res.status(400).json({message:'关键词限 1 至 40 字'})
  const {term,enabled}=fields.data,userId=res.locals.user.id
  if(enabled)await prisma.keyword.createMany({data:[{userId,term}],skipDuplicates:true})
  else await prisma.keyword.deleteMany({where:{userId,term}})
  res.sendStatus(204)
})
community.get('/contacts',async(_req,res)=>{
  res.json(await prisma.contactPreference.findMany({where:{userId:res.locals.user.id,OR:[{hidden:true},{blocked:true}]},
    select:{peer:{select:{id:true,displayName:true}},hidden:true,blocked:true}}))
})
community.post('/contacts/:id',async(req,res)=>{
  const data=z.strictObject({muted:z.boolean(),blocked:z.boolean(),hidden:z.boolean()}).partial()
    .refine(v=>Object.keys(v).length>0).safeParse(req.body)
  const peerId=req.params.id,userId=res.locals.user.id
  if(!data.success||userId===peerId||!await prisma.user.findUnique({where:{id:peerId}}))return res.sendStatus(400)
  await prisma.contactPreference.upsert({where:{userId_peerId:{userId,peerId}},
    create:{userId,peerId,...data.data},update:data.data})
  res.sendStatus(204)
})
community.post('/verify',async(req,res)=>{
  const input=z.strictObject({school:line(100)}).safeParse(req.body)
  if(!input.success) return res.status(400).json({message:'请填写学校全称'})
  const result=await prisma.user.updateMany({
    where:{id:res.locals.user.id,verification:{in:['NONE','REJECTED']}},
    data:{school:input.data.school,verification:'PENDING',checkNote:null},
  })
  if(!result.count) return res.status(409).json({message:'已提交申请，请刷新查看进度'})
  res.json({ok:true})
})
community.delete('/visits/:id',async(req,res)=>{
  await prisma.visit.deleteMany({where:{userId:res.locals.user.id,listingId:req.params.id}})
  res.sendStatus(204)
})
community.get('/replies',async(_req,res)=>{
  res.json(await prisma.user.findUniqueOrThrow({where:{id:res.locals.user.id},select:{quickReplies:true}}))
})
community.put('/replies',async(req,res)=>{
  const parsed=z.strictObject({quickReplies:z.array(line(60)).max(8).refine(a=>new Set(a).size===a.length)}).safeParse(req.body)
  if(!parsed.success)return res.status(400).json({message:'最多 8 条常用语，每条 1 到 60 字，不能重复'})
  res.json(await prisma.user.update({where:{id:res.locals.user.id},data:parsed.data,select:{quickReplies:true}}))
})
community.post('/clear-visits',async(req,res)=>{
  const userId=res.locals.user.id
  if(req.body?.undoable!==true){
    await prisma.visit.deleteMany({where:{userId}})
    return res.sendStatus(204)
  }
  const clearedAt=new Date()
  await prisma.visit.updateMany({where:{userId,clearedAt:null,seenAt:{lte:clearedAt}},data:{clearedAt}})
  res.json({clearedAt})
})
community.post('/restore-visits',async(req,res)=>{
  const time=z.iso.datetime().safeParse(req.body?.clearedAt)
  if(!time.success)return res.status(400).json({message:'请选择要恢复的记录'})
  const clearedAt=new Date(time.data)
  if(Date.now()-+clearedAt>10000)return res.status(409).json({message:'撤销时间已过'})
  await prisma.visit.updateMany({where:{userId:res.locals.user.id,clearedAt},data:{clearedAt:null}})
  res.sendStatus(204)
})
const participant=(id:string)=>({OR:[{guestId:id},{listing:{sellerId:id}}]})
const person={select:{id:true,displayName:true,avatar:true,publicProfile:true}}
const listSelect={category:true,image:true,deal:true,id:true,title:true,zone:true,status:true,price:true,seller:person}
community.get('/ledger',async(_req,res)=>{
  const id=res.locals.user.id
  const trades=await prisma.appointment.findMany({where:{status:'COMPLETED',OR:[{buyerId:id},{sellerId:id}]},
    select:{id:true,listingId:true,buyerId:true,agreedPrice:true,originalPrice:true,updatedAt:true,listing:{select:{title:true}},delivery:{select:{fee:true}}},orderBy:{updatedAt:'desc'}})
  const jobs=await prisma.delivery.findMany({where:{courierId:id,status:'DONE'},select:{id:true,fee:true,updatedAt:true,finishedAt:true,appointment:{select:{listing:{select:{title:true}}}}}})
  const rows=[...trades.map(a=>({id:a.id,listingId:a.listingId,title:a.listing.title,date:a.updatedAt,kind:a.buyerId===id?'买入':'卖出',
    amount:a.agreedPrice,fee:a.buyerId===id?a.delivery?.fee:null,saved:a.buyerId===id&&a.originalPrice&&a.agreedPrice?a.originalPrice.minus(a.agreedPrice).toNumber():0})),
    ...jobs.map(j=>({id:j.id,date:j.finishedAt??j.updatedAt,title:j.appointment.listing.title,kind:'配送',amount:j.fee,fee:null,saved:0}))]
  const active=await prisma.listing.count({where:{sellerId:id,status:'AVAILABLE',moderated:false}})
  res.json({active,rows:rows.sort((a,b)=>+b.date-+a.date)})
})
community.get('/folders',async(_req,res)=>{
  res.json(await prisma.favorite.findMany({where:{userId:res.locals.user.id},select:{listingId:true,folder:true,targetPrice:true}}))
})
community.post('/folders/:id',async(req,res)=>{
  const folder=z.string().trim().max(24).refine(s=>!s.includes('\0')).safeParse(req.body?.folder)
  if(!folder.success)return res.status(400).json({message:'分组最多 24 字'})
  const row=await prisma.favorite.updateMany({where:{userId:res.locals.user.id,listingId:req.params.id},data:{folder:folder.data}})
  if(!row.count)return res.status(409).json({message:'请先收藏商品'})
  res.json({ok:true})
})
community.get('/unread',async(_req,res)=>{
  const id=res.locals.user.id
  const flags=reminderFlags((await preferences(id)).alerts)
  if(flags.silent)return res.json({messages:0,notices:0,trades:0,routes:0})
  const quiet=await prisma.contactPreference.findMany({where:{userId:id,OR:[{muted:true},{blocked:true}]},select:{peerId:true}})
  const [messages,notices]=await prisma.$transaction([
    prisma.chatMessage.count({where:{conversation:participant(id),senderId:{not:id,notIn:quiet.map(p=>p.peerId)},seen:false}}),
    prisma.notice.count({where:{userId:id,seen:false,kind:{notIn:flags.excluded}}}),
  ])
  const [trades,routes]=await Promise.all([
    prisma.appointment.count({where:{OR:[{buyerId:id},{sellerId:id}],status:{in:['ACCEPTED','PENDING']},
      ...(!flags.trade&&flags.delivery?{delivery:{isNot:null}}:flags.trade&&!flags.delivery?{delivery:null}:{})}}),
    prisma.delivery.count({where:{courierId:id,status:{not:'DONE'}}})
  ])
  res.json({messages:flags.chat?messages:0,notices,trades:flags.trade||flags.delivery?trades:0,routes:flags.delivery?routes:0})
})
community.get('/inbox',async(_req,res)=>{
  const id=res.locals.user.id
  const [threads,notices,prefs]=await prisma.$transaction([
    prisma.conversation.findMany({where:participant(id),orderBy:{updatedAt:'desc'},include:{
      listing:{select:listSelect},guest:person,
      _count:{select:{messages:{where:{senderId:{not:id},seen:false}}}},
      messages:{select:{body:true,offer:true},orderBy:[{createdAt:'desc'},{id:'desc'}],take:1},
    }}),
    prisma.notice.findMany({where:{userId:id},orderBy:[{seen:'asc'},{createdAt:'desc'}],take:100}),
    prisma.contactPreference.findMany({where:{userId:id}}),
  ])
  const ordered=threads.map(({guestPinned,sellerPinned,...t})=>{
    const pref=prefs.find(p=>p.peerId===(t.guestId===id?t.listing.seller.id:t.guestId))
    return {...t,guest:publicIdentity(t.guest),listing:{...t.listing,seller:publicIdentity(t.listing.seller)},muted:!!pref?.muted,blocked:!!pref?.blocked,pinned:t.guestId===id?guestPinned:sellerPinned}
  })
  ordered.sort((a,b)=>Number(b.pinned)-Number(a.pinned))
  res.json({threads:ordered,notices})
})
community.post('/read',async(_req,res)=>{
  await prisma.notice.updateMany({where:{userId:res.locals.user.id,seen:false},data:{seen:true}})
  res.sendStatus(204)
})
community.post('/talk/:id',async(req,res)=>{
  const guestId=res.locals.user.id,listingId=req.params.id
  const listing=await prisma.listing.findUnique({where:{id:listingId},select:{status:true,sellerId:true}})
  if(!listing || listing.status!=='AVAILABLE'||listing.sellerId===guestId)
    return res.status(409).json({message:'当前无法联系发布者'})
  if(await blocked(prisma,guestId,listing.sellerId))return res.status(409).json({message:'当前无法发起私聊'})
  const thread=await prisma.conversation.upsert({where:{listingId_guestId:{listingId,guestId}},
    update:{},create:{listingId,guestId}})
  res.json({id:thread.id})
})
community.post('/chat/:id/pin',async(req,res)=>{
  const userId=res.locals.user.id, id=req.params.id
  if(typeof req.body?.pinned!=='boolean')return res.status(400).json({message:'请选择置顶状态'})
  const thread=await prisma.conversation.findFirst({where:{id,...participant(userId)},select:{guestId:true}})
  if(!thread)return res.status(404).json({message:'找不到对话'})
  if(thread.guestId===userId)await prisma.$executeRaw`UPDATE "Conversation" SET "guestPinned"=${req.body.pinned} WHERE id=${id}`
  else await prisma.$executeRaw`UPDATE "Conversation" SET "sellerPinned"=${req.body.pinned} WHERE id=${id}`
  res.sendStatus(204)
})
community.post('/chat/:id/withdraw',async(req,res)=>{
  const value=line(100).safeParse(req.body?.messageId)
  if(!value.success)return res.status(400).json({message:'请选择一条消息'})
  const me=res.locals.user.id
  const result=await prisma.chatMessage.updateMany({where:{
    id:value.data,conversationId:req.params.id,conversation:participant(me),senderId:me,
    offer:null,systemAction:false,withdrawn:false,createdAt:{gte:new Date(Date.now()-120000)}
  },data:{body:'消息已撤回',place:null,photo:null,withdrawn:true,replyId:null,seen:true}})
  if(!result.count)return res.status(409).json({message:'只能撤回自己两分钟内的普通消息'})
  res.sendStatus(204)
})
community.get('/chat/:id',async(req,res)=>{
  const me=res.locals.user.id
  const filter=z.object({q:line(80).optional(),date:z.iso.date().optional(),saved:z.literal('1').optional(),images:z.literal('1').optional()}).safeParse(req.query)
  if(!filter.success)return res.status(400).json({message:'请检查搜索条件'})
  const {q,date,images,saved}=filter.data
  const start=date?new Date(date+'T00:00:00+08:00'):null
  const before=req.query.before
  if(before && typeof before!=='string') return res.status(400).json({message:'请检查翻页条件'})
  const thread=await prisma.conversation.findFirst({
    where:{id:req.params.id,...participant(me)},include:{
      guest:person,listing:{select:listSelect},
      messages:{where:q||date||images||saved?{withdrawn:false,...(saved?{bookmarks:{some:{userId:me}}}:{}),...(images?{photo:{not:null}}:{}),
        ...(q?{body:{contains:q.replace(/[\\%_]/g,'\\$&'),mode:'insensitive'}}:{}),
        ...(start?{createdAt:{gte:start,lt:new Date(+start+86400000)}}:{})}:undefined,include:{bookmarks:{where:{userId:me},select:{messageId:true}},reply:{select:{id:true,body:true,withdrawn:true}}},orderBy:[{createdAt:'desc'},{id:'desc'}],take:31,
        ...(before?{cursor:{id:String(before)},skip:1}:{})},
    },
  })
  if(!thread)return res.status(404).json({message:'找不到对话'})
  const more=thread.messages.length>30
  const messages=thread.messages.slice(0,30).reverse().map(({bookmarks,...m})=>({...m,saved:!m.withdrawn&&bookmarks.length>0}))
  const {guestPinned,sellerPinned,...visible}=thread
  const peerId=me===thread.guestId?thread.listing.seller.id:thread.guestId
  const pref=await prisma.contactPreference.findUnique({where:{userId_peerId:{userId:me,peerId}}})
  // Only opening a conversation needs a cursor beyond the latest page.
  const firstUnread=req.query.open==='1'&&more&&!before
    ? await prisma.chatMessage.findFirst({where:{conversationId:thread.id,senderId:{not:me},seen:false},
        orderBy:[{createdAt:'asc'},{id:'asc'}],select:{id:true}})
    : undefined
  res.json({firstUnread:firstUnread?.id,...visible,guest:publicIdentity(thread.guest),listing:{...thread.listing,seller:publicIdentity(thread.listing.seller)},muted:!!pref?.muted,blocked:!!pref?.blocked,pinned:me===thread.guestId?guestPinned:sellerPinned,messages,more})
})
community.post('/chat/:id/read',async(req,res)=>{
  const ids=z.array(line(100)).max(30).safeParse(req.body.ids)
  if(!ids.success)return res.status(400).json({message:'请检查消息编号'})
  const me=res.locals.user.id
  await prisma.chatMessage.updateMany({where:{conversationId:req.params.id,id:{in:ids.data},
    conversation:participant(me),senderId:{not:me},seen:false},data:{seen:true}})
  res.sendStatus(204)
})
const send=z.union([
  z.strictObject({clientId:z.string().regex(/^[a-zA-Z0-9-]{12,64}$/).optional(),body:line(600).optional(),place:line(110).refine(isCampusPlace).optional(),photo:jpeg.optional(),replyId:line(100).optional()}).refine(x=>x.place?!x.body&&!x.photo:!!x.body||!!x.photo),
  z.strictObject({offer:money.refine(v=>Number(v)>0)}),
  z.strictObject({messageId:line(100),decision:z.enum(['ACCEPTED','DECLINED'])}),
])
community.post('/chat/:id',async(req,res)=>{
  const parsed=send.safeParse(req.body)
  if(!parsed.success)return res.status(400).json({message:'请检查消息、图片或报价金额'})
  const data=parsed.data
  const me:string=res.locals.user.id
  const thread=await prisma.conversation.findFirst({where:{id:req.params.id,...participant(me)}})
  if(!thread)return res.status(404).json({message:'找不到对话'})
  const {listingId,guestId,id:conversationId}=thread
  const result=await prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM listings WHERE id = ${listingId} FOR UPDATE`
    const listing=await tx.listing.findUnique({where:{id:listingId},select:{sellerId:true,deal:true,status:true,zone:true,price:true}})
    if(!listing||listing.status==='OFFLINE')return '该商品已下架'
    if(await blocked(tx,guestId,listing.sellerId))return '当前无法发送消息'
    const clientId='clientId' in data?data.clientId:undefined
    if(clientId&&await tx.chatMessage.findFirst({where:{conversationId,senderId:me,clientId},select:{id:true}}))return null
    let body:string
    let offer:string|undefined
    let photo:string|undefined
    if('offer' in data||'decision' in data){
      if(listing.deal==='不议价'||listing.status!=='AVAILABLE'||!['SALE','GRAD'].includes(listing.zone))return '此商品暂不支持议价'
      if(await tx.appointment.count({where:{listingId,buyerId:guestId,status:'PENDING'}}))return '已有预约，请先取消预约再议价'
      if('offer' in data){
        if(guestId!==me||Number(data.offer)>=Number(listing.price))return '请由买家提交低于标价的金额'
        await tx.chatMessage.updateMany({where:{conversationId,decision:'PENDING'},data:{decision:'EXPIRED'}})
        offer=data.offer
        body='向你出价 ¥'+offer
      }else{
        if(guestId===me)return '仅发布者能处理报价'
        const [message]=await tx.chatMessage.updateManyAndReturn({
          where:{id:data.messageId,conversationId,decision:'PENDING'},data:{decision:data.decision},
        })
        if(!message?.offer)return '报价已失效或已处理'
        const accept=data.decision==='ACCEPTED'
        if(accept)await tx.conversation.update({where:{id:conversationId},data:{price:message.offer}})
        body=(accept?'已接受报价 ¥':'已拒绝报价 ¥')+message.offer
      }
    }else{
      if(data.replyId&&!await tx.chatMessage.findFirst({where:{id:data.replyId,conversationId,withdrawn:false},select:{id:true}}))
        return '原消息已撤回或不在本对话中'
      body=data.place?'位置 · '+data.place:data.body??'图片'
      photo=data.photo?await savePhoto(data.photo,tx):undefined
    }
    await tx.chatMessage.create({data:{conversationId,senderId:me,clientId,body,photo,quotedPrice:offer?listing.price:null,place:"place" in data?data.place:null,offer,replyId:'replyId' in data?data.replyId:null,systemAction:'decision' in data,decision:offer?'PENDING':null}})
    if(guestId===me)await award(tx,listingId,me,'chat')
    await tx.conversation.update({where:{id:conversationId},data:{updatedAt:new Date()}})
    return null
  })
  if(result)return res.status(409).json({message:result})
  res.status(201).json({ok:true})
})
community.post('/follow/:id',async(req,res)=>{
  const sellerId=req.params.id,userId=res.locals.user.id
  const followed=req.body?.followed
  if(userId===sellerId||typeof followed!=='boolean'||!await prisma.user.findUnique({where:{id:sellerId}}))
    return res.status(400).json({message:'请检查关注对象'})
  if(followed)await prisma.follow.createMany({data:[{sellerId,userId}],skipDuplicates:true})
  else await prisma.follow.deleteMany({where:{sellerId,userId}})
  res.json({followed})
})
