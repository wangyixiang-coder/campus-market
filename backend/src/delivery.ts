import {check,issue,trips} from './trips.js'
import {courierStats} from './courierStats.js'
import { Router } from 'express'
import { z } from 'zod'
import { prisma } from './db/prisma.js'
import type { Prisma, DeliveryStatus } from './generated/prisma/client.js'
import { line, money, notify } from './community.js'
import { blocked } from './rules.js'

type Tx = Prisma.TransactionClient
export const delivery = Router()
delivery.use('/trips',trips)
export const courierAdmin = Router()
const changed = { message: '配送状态已变化，请刷新后重试' }
const invalid = { message: '请检查填写内容' }
const name = { displayName: true, verification: true, school: true, campus: true }
const order = { title: true, location: true }
const ongoing = { not: 'DONE' } as const
const application = z.strictObject({ statement: line(200) })
const decision = z.strictObject({
  status: z.enum(['APPROVED','REJECTED','PAUSED']), note: line(200),
  updatedAt: z.iso.datetime(),
})
const request = z.strictObject({
  meetingVersion:z.number().int().nonnegative().optional(),
  size:z.enum(['小件','中件','大件']).default('小件'),
  destination: line(80), fee: money.refine(v => Number(v) < 1000),
  instructions: z.string().trim().max(160).refine(v => !v.includes('\0')).default(''),
})
const action = z.strictObject({
  code:z.string().regex(/^\d{6}$/).optional(),
  version: z.number().int().nonnegative(),
  action: z.enum(['approve','withdraw','claim','release','pickup','handover','arrive']),
})

export async function lockListing(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM listings WHERE id = ${id} FOR UPDATE`
}

export async function closeDelivery(tx: Tx, appointmentId: string, reason: string) {
  const d = await tx.delivery.findUnique({where:{appointmentId}})
  if (!d || d.status === 'DONE') return
  await tx.delivery.delete({where:{appointmentId}})
  await tx.tradeEvent.create({data:{appointmentId,label:reason}})
  if (d.courierId) await notify(tx,d.courierId,'配送单 '+d.id.slice(-8)+' · '+reason,undefined,'courier')
}

delivery.post('/apply', async (req,res) => {
  const parsed = application.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({message:'请填写常跑路线和可配送时间，最多 200 字'})
  const userId = res.locals.user.id
  const ok = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM users WHERE id=${userId} FOR UPDATE`
    const {campus,courier} = await tx.user.findUniqueOrThrow({where:{id:userId},select:{campus:true,courier:true}})
    if (courier && (courier.status === 'PAUSED' || (courier.campus === campus && courier.status !== 'REJECTED'))) return false
    if (await tx.delivery.count({where:{courierId:userId,status:ongoing}})) return false
    const data = {campus,statement:parsed.data.statement}
    await tx.courier.upsert({where:{userId},create:{userId,...data},update:{...data,status:'PENDING',note:''}})
    return true
  })
  if (!ok) return res.status(409).json({message:'请查看当前审核状态，并先完成手中的配送单'})
  res.status(201).json({ok})
})

courierAdmin.get('/', async (_req,res) => {
  const couriers = await prisma.courier.findMany({
    include:{user:{select:{...name,banned:true}},_count:{select:{deliveries:{where:{status:ongoing}}}}},
    orderBy:[{status:'asc'},{updatedAt:'desc'}],
  })
  res.json({couriers})
})

courierAdmin.post('/:id',async (req,res) => {
  const userId = req.params.id
  if (res.locals.user.id === userId) return res.status(403).json({message:'请由其他管理员审核'})
  const parsed = decision.safeParse(req.body)
  if (!parsed.success) return res.status(400).json(invalid)
  const {status,note,updatedAt} = parsed.data
  const ok = await prisma.$transaction(async tx => {
    const c = await tx.courier.findUnique({where:{userId},include:{user:{select:{campus:true,banned:true}}}})
    if (!c || (status === 'APPROVED' && (c.campus !== c.user.campus || c.user.banned))) return false
    const from = status === 'PAUSED' ? 'APPROVED' : status === 'APPROVED' ? {in:['PENDING','PAUSED'] as ('PENDING'|'PAUSED')[]} : 'PENDING'
    const row = await tx.courier.updateMany({where:{userId,status:from,updatedAt:new Date(updatedAt)},data:{status,note}})
    if (!row.count) return false
    const label = {APPROVED:'审核通过，可以接单',REJECTED:'申请未通过',PAUSED:'暂停接新单'}[status]
    await notify(tx,userId,'校园配送员 · '+label+' · '+note,undefined,'courier')
    return true
  })
  if (!ok) return res.status(409).json({message:'申请状态或校区有变化，请刷新后核对'})
  res.json({ok})
})

function school(u: {verification:string,school:string|null}) {
  return u.verification === 'VERIFIED' ? u.school : null
}
const details = {
  transitAt:true,finishedAt:true,id:true,version:true,campus:true,size:true,rating:true,comment:true,pickupAt:true,arrivedAt:true,destination:true,fee:true,status:true,updatedAt:true,
  appointment:{select:{meetingPlace:true,scheduledAt:true,listing:{select:order}}},
} as const

delivery.get('/income',async(_req,res)=>{
  res.json(await prisma.delivery.findMany({where:{courierId:res.locals.user.id,status:'DONE'},
    select:{id:true,fee:true,finishedAt:true,settledAt:true,appointment:{select:{listing:{select:{title:true}}}}},
    orderBy:{finishedAt:'desc'}}))
})
delivery.put('/income/:id',async(req,res)=>{
  const parsed=z.strictObject({settled:z.boolean()}).safeParse(req.body)
  if(!parsed.success)return res.status(400).json(invalid)
  const row=await prisma.delivery.updateMany({where:{id:req.params.id,courierId:res.locals.user.id,status:'DONE'},
    data:{settledAt:parsed.data.settled?new Date():null}})
  if(!row.count)return res.status(404).json({message:'未找到已完成的配送单'})
  res.sendStatus(204)
})
delivery.get('/',async (_req,res) => {
  const user = res.locals.user
  const courierId = user.id as string
  const [profile,assigned,history,totals] = await prisma.$transaction([
    prisma.courier.findUnique({where:{userId:courierId}}),
    prisma.delivery.findMany({where:{courierId,status:ongoing},select:{
      ...details,instructions:true,handoff:{select:{code:true}},
      appointment:{select:{...details.appointment.select,dispute:true,ruling:true,
        buyer:{select:{displayName:true}},seller:{select:{displayName:true}}}},
    },orderBy:{updatedAt:'desc'}}),
    prisma.delivery.findMany({where:{courierId,status:'DONE'},select:details,orderBy:{finishedAt:'desc'},take:20}),
    prisma.delivery.aggregate({where:{courierId,status:'DONE'},_count:true,_sum:{fee:true}}),
  ])
  const canClaim = profile?.status === 'APPROVED' && profile.campus === user.campus
  const eligible = school(user)
  const partner = {banned:false,preferences:{none:{peerId:courierId,blocked:true}},peers:{none:{userId:courierId,blocked:true}}}
  const available = canClaim ? await prisma.delivery.findMany({
    where:{status:'OPEN',campus:user.campus,OR:eligible?[{school:null},{school:eligible}]:[{school:null}],
      appointment:{status:'ACCEPTED',buyerId:{not:courierId},sellerId:{not:courierId},
        OR:[{dispute:null,scheduledAt:{gt:new Date(Date.now()-7200000)}},{ruling:{not:null}}],
        buyer:partner,seller:partner}},
    select:details,orderBy:{appointment:{scheduledAt:'asc'}},take:60,
  }) : []
  for(const job of [...assigned,...available,...history]){
    if(job.appointment.meetingPlace)job.appointment.listing.location=job.appointment.meetingPlace
  }
  res.json({stats:await courierStats(courierId),campus:user.campus,profile,canClaim,available,assigned:assigned.map(({appointment,...d})=>{
    const {dispute,ruling,...trip} = appointment
    return {...d,appointment:trip,paused:!!dispute&&!ruling}
  }),history,completed:totals._count,fees:totals._sum.fee??0})
})

delivery.post('/request/:id',async (req,res) => {
  const parsed = request.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({message:'请填写送达点和 0 到 999.99 元的配送费，最多两位小数'})
  const id = req.params.id, buyerId = res.locals.user.id
  const target = await prisma.appointment.findFirst({where:{id,buyerId},select:{listingId:true}})
  if (!target) return res.status(404).json({message:'找不到买入交易'})
  const result = await prisma.$transaction(async tx => {
    await lockListing(tx,target.listingId)
    const a = await tx.appointment.findUnique({where:{id},include:{
      delivery:true,listing:{select:{status:true,zone:true,title:true,location:true}},buyer:{select:name},seller:{select:name},
    }})
    if (a?.proposedAt)return {message:'请先完成或撤回改期申请'}
    if (!a || a.delivery || a.status !== 'ACCEPTED' || a.listing.status !== 'RESERVED' ||
        a.sellerConfirmed || a.buyerConfirmed || (a.dispute && !a.ruling) ||
        (!a.dispute && +a.scheduledAt+7200000 <= Date.now()) || !['SALE','GRAD','GIFT'].includes(a.listing.zone)) return changed
    const campus = a.buyer.campus
    if(a.meetingPlace&&(!a.buyerAgreed||!a.sellerAgreed||parsed.data.meetingVersion!==a.meetingVersion))return {message:'请先与卖家确认最新交接地点'}
    const pick=(a.meetingPlace||a.listing.location).match(/^(浮山|金家岭|松山)校区/)
    const drop=parsed.data.destination.match(/^(浮山|金家岭|松山)校区/)
    if([pick,drop].some(p=>p&&!campus.includes(p[1])))return {message:'请选择本人校区的取送点，请在个人中心核对校区'}
    if (campus !== a.seller.campus || (school(a.buyer) && school(a.seller) && school(a.buyer) !== school(a.seller)))
      return {message:'校园配送仅支持同校区交易，请与卖家核对校区'}
    const {meetingVersion,...details}=parsed.data
    await tx.delivery.create({data:{appointmentId:id,campus,school:school(a.seller)||school(a.buyer),...details}})
    await tx.tradeEvent.create({data:{appointmentId:id,label:'买家申请校园配送 · 配送费 ¥'+parsed.data.fee+' 线下结算'}})
    await notify(tx,a.sellerId,'「'+a.listing.title+'」买家申请校园配送，请到我的交易确认取件点和时间。',undefined,'delivery',id)
    return {ok:true}
  })
  res.status('message' in result ? 409 : 201).json(result)
})

delivery.post('/:id/problem',async(req,res)=>{
  const form=z.strictObject({version:z.number().int(),kind:z.enum(['联系不上','物品损坏','临时无法配送']),note:line(200)}).safeParse(req.body)
  if(!form.success)return res.status(400).json({message:'请选择异常类型并填写说明'})
  const id=req.params.id,me=res.locals.user.id
  const target=await prisma.delivery.findUnique({where:{id},select:{appointment:{select:{listingId:true}}}})
  if(!target)return res.status(409).json(changed)
  const {kind,note,version}=form.data
  const ok=await prisma.$transaction(async tx=>{
    await lockListing(tx,target.appointment.listingId)
    const d=await tx.delivery.findFirst({where:{id,courierId:me,version,status:{in:['CLAIMED','PICKUP','TRANSIT','ARRIVED']},appointment:{status:'ACCEPTED',OR:[{dispute:null},{ruling:{not:null}}]}},include:{appointment:true}})
    if(!d)return false
    const a=d.appointment
    const release=kind==='临时无法配送'&&['CLAIMED','PICKUP'].includes(d.status)
    const label='配送异常 · '+kind+' · '+note+(release?'，退回大厅重新派单':'，已暂停交接，等待管理员处理')
    if(release){
      await tx.handoff.deleteMany({where:{deliveryId:id}})
      await tx.tripMessage.deleteMany({where:{deliveryId:id}})
    }else{
      await tx.appointment.update({where:{id:a.id},data:{dispute:label,raisedBy:me,ruling:null,proposedAt:null,proposedBy:null}})
    }
    await tx.delivery.update({where:{id},data:{version:{increment:1},...(release?{status:'OPEN',courierId:null,pickupAt:null}:{})}})
    await tx.tradeEvent.create({data:{appointmentId:a.id,label}})
    for(const userId of [a.sellerId,a.buyerId])await notify(tx,userId,label,undefined,'delivery',a.id)
    return true
  })
  if(!ok)return res.status(409).json(changed)
  res.sendStatus(204)
})
delivery.post('/:id/action',async (req,res) => {
  const parsed = action.safeParse(req.body)
  if (!parsed.success) return res.status(400).json(invalid)
  const {action:intent,version} = parsed.data
  const id = req.params.id, me = res.locals.user.id as string
  const target = await prisma.delivery.findUnique({where:{id},select:{appointment:{select:{listingId:true}}}})
  if (!target) return res.status(409).json(changed)
  const result = await prisma.$transaction(async tx => {
    // All trade, expiry and dispatch transitions serialize on the same listing.
    await lockListing(tx,target.appointment.listingId)
    const d = await tx.delivery.findUnique({where:{id},include:{appointment:{include:{
      listing:{select:{title:true,status:true}},buyer:{select:{banned:true}},seller:{select:{banned:true}},
    }}}})
    if (!d || d.version !== version) return changed
    const a = d.appointment
    if (a.status !== 'ACCEPTED' || a.listing.status !== 'RESERVED' || (a.dispute && !a.ruling) ||
        (!a.dispute && !a.sellerConfirmed && +a.scheduledAt+7200000 <= Date.now())) return changed
    const seller = a.sellerId === me, buyer = a.buyerId === me, rider = d.courierId === me
    let courierId = d.courierId
    let status:DeliveryStatus, label:string
    const beforePickup = ['CLAIMED','PICKUP'].includes(d.status)
    if (intent === 'withdraw' && (seller || buyer) && (beforePickup || ['REQUESTED','OPEN'].includes(d.status))) {
      label = seller && d.status === 'REQUESTED' ? '卖家未同意配送，恢复当面交接' : '配送已取消，恢复当面交接'
      await closeDelivery(tx,a.id,label)
      await notify(tx,seller?a.buyerId:a.sellerId,'「'+a.listing.title+'」'+label,undefined,'delivery',a.id)
      return {ok:true}
    }
    if (intent === 'approve' && seller && d.status === 'REQUESTED') {
      status = 'OPEN'
      label = '卖家同意配送，等待配送员接单'
    } else if (intent === 'claim' && !seller && !buyer && d.status === 'OPEN') {
      await tx.$queryRaw`SELECT "userId" FROM "Courier" WHERE "userId"=${me} FOR UPDATE`
      const c = await tx.courier.findUnique({where:{userId:me},include:{user:{select:{...name,banned:true}}}})
      if (c?.status !== 'APPROVED' || c.campus !== d.campus || c.user.campus !== d.campus ||
          (d.school && school(c.user) !== d.school) || c.user.banned || a.buyer.banned || a.seller.banned ||
          await blocked(tx,me,a.buyerId) || await blocked(tx,me,a.sellerId))
        return {message:'仅对符合校区和学校要求的已审核配送员开放'}
      courierId = me
      status = 'CLAIMED'
      label = '配送员 '+c.user.displayName+' 已接单'
    } else if (intent === 'release' && rider && beforePickup) {
      await tx.handoff.deleteMany({where:{deliveryId:id}})
      await tx.tripMessage.deleteMany({where:{deliveryId:id}})
      courierId = null
      status = 'OPEN'
      label = '配送员已退单，等待重新接单'
    } else if (intent === 'pickup' && rider && d.status === 'CLAIMED') {
      await issue(tx,id)
      status = 'PICKUP'
      label = '配送员已到取件点，请卖家核对后交件'
    } else if (intent === 'handover' && seller && d.status === 'PICKUP') {
      const message=await check(tx,id,parsed.data.code)
      if(message)return {message}
      status = 'TRANSIT'
      label = '卖家已将物品交给配送员，配送中'
      await tx.appointment.update({where:{id:a.id},data:{sellerConfirmed:true}})
    } else if (intent === 'arrive' && rider && d.status === 'TRANSIT') {
      await issue(tx,id)
      status = 'ARRIVED'
      label = '配送员已到送达点，请买家验货后签收'
    } else return changed
    await tx.delivery.update({where:{id},data:{status,courierId,transitAt:status==='TRANSIT'?new Date():undefined,pickupAt:status==='PICKUP'?new Date():status==='OPEN'?null:undefined,arrivedAt:status==='ARRIVED'?new Date():undefined,version:{increment:1}}})
    await tx.tradeEvent.create({data:{appointmentId:a.id,label}})
    for (const userId of [a.sellerId,a.buyerId,courierId]) {
      if (userId && userId !== me) await notify(tx,userId,'「'+a.listing.title+'」'+label+'。请查看我的交易。',undefined,userId===courierId?'courier':'delivery',userId===courierId?id:a.id)
    }
    return {ok:true}
  })
  res.status('message' in result ? 409 : 200).json(result)
})
