import {control} from './plus.js'
import {desk} from './center.js'
import {closeDelivery,courierAdmin} from './delivery.js'
import {dispatch,scope} from './dispatch.js'
import {warnings} from './listings.js'
import {nextInLine} from './rules.js'
import { Router } from 'express'
import { z } from 'zod'
import { prisma } from './db/prisma.js'
import { requireAdmin, requireUser } from './auth.js'
import { ReportStatus } from './generated/prisma/client.js'

import {cancelOthers,notify} from './community.js'
export const reports = Router()
export const admin = Router()
reports.use(requireUser)
admin.use(requireUser, requireAdmin)
admin.use((req,res,next)=>{
  const access=res.locals.user.adminScope
  const area=req.path.split('/')[1]
  const delivery=['couriers','dispatch'].includes(area)
  if(access==='ALL'||area==='summary'||(access==='DELIVERY'&&delivery)||
      (access==='REVIEW'&&['reports','listings','batch'].includes(area)))return next()
  res.status(403).json({message:'当前管理员没有此操作权限'})
})
admin.use((req,res,next)=>{
  if(req.method==='POST'){
    const actor=res.locals.user.id
    if(req.path==='/batch')return next()
    const [area,id,act]=req.path.slice(1).split('/')
    const mappings:Record<string,string>={dispatch:'配送提醒',scope:'管理员权限',couriers:'配送员审核',verify:'校园核验',disputes:'申诉处理',reports:'举报处理',publishing:'发布权限',offline:'管理员下架',promote:'热榜推荐',campaigns:'专题活动',feature:'精选管理',ban:'封禁管理',bulletins:'公告管理',violation:'登记违规'}
    const action=mappings[act||area]??area
    const note=[req.body?.note,req.body?.resolution,req.body?.body,req.body?.status,req.body?.action,
      req.body?.paused===true?'暂停':req.body?.paused===false?'恢复':'',req.body?.enabled===true?'开启':req.body?.enabled===false?'关闭':''].filter(Boolean).join(' · ').slice(0,500)
    res.once('finish',()=>{if(res.statusCode<300)void prisma.audit.create({data:{actor,target:String(id??req.body?.id??area),action,note}})
      .catch(()=>console.error('管理日志记录失败'))})
  }
  next()
})
admin.use('/desk',control)
admin.use('/desk',desk)
admin.use('/couriers',courierAdmin)
admin.use('/dispatch',dispatch)
admin.post('/scope/:id',async(req,res)=>{
  const field=scope.safeParse(req.body?.action)
  if(!field.success||req.params.id===res.locals.user.id)return res.status(400).json({message:'请由其他全权管理员分配权限'})
  const row=await prisma.user.updateMany({where:{id:req.params.id,role:'ADMIN'},data:{adminScope:field.data}})
  if(!row.count)return res.status(409).json({message:'仅可设置已有管理员的权限'})
  res.json({ok:true})
})
admin.get('/logs',async(req,res)=>{
  const target=typeof req.query.target==='string'?req.query.target:undefined
  res.json(await prisma.audit.findMany({where:{target},take:100,orderBy:{id:'desc'}}))
})
admin.post('/bulletins',async(req,res)=>{
  const body=z.string().trim().min(1).max(300).safeParse(req.body?.body)
  if(!body.success)return res.status(400).json({message:'请填写公告内容'})
  await prisma.bulletin.create({data:{body:body.data}})
  res.sendStatus(204)
})
admin.post('/bulletins/:id',async(req,res)=>{
  await prisma.bulletin.deleteMany({where:{id:req.params.id}})
  res.sendStatus(204)
})
admin.post('/listings/:id/feature',async(req,res)=>{
  if(typeof req.body?.enabled!=='boolean')return res.sendStatus(400)
  const r=await prisma.listing.updateMany({where:{id:req.params.id,status:'AVAILABLE'},data:{featured:req.body.enabled}})
  if(!r.count)return res.sendStatus(409)
  res.sendStatus(204)
})
admin.post('/users/:id/:operation',async(req,res,next)=>{
  const {id,operation}=req.params
  if(!['ban','violation'].includes(operation))return next()
  const {enabled,note}=req.body??{}
  if(typeof note!=='string'||!note.trim()||note.length>300||typeof enabled!=='boolean')return res.status(400).json({message:'请填写处理依据'})
  const ok=await prisma.$transaction(async tx=>{
    const row=await tx.user.updateMany({where:{id,role:'STUDENT',closedAt:null},data:operation==='ban'?{banned:enabled}:{updatedAt:new Date()}})
    if(!row.count)return false
    if(operation==='ban'&&enabled)await tx.session.deleteMany({where:{userId:id}})
    await notify(tx,id,(operation==='ban'?enabled?'账号停用':'解除停用':'违规提醒')+' · '+note)
    return true
  })
  if(!ok)return res.sendStatus(409)
  res.sendStatus(204)
})

const field = (max: number) => z.string().trim().min(1).max(max).refine(v => !v.includes('\0'))
const submission = z.strictObject({
  listingId: field(100).optional(), targetUserId: field(100).optional(),
  reason: field(80), details: field(1000).optional(),
}).refine(data => !!data.listingId !== !!data.targetUserId)
const decision = z.strictObject({
  status: z.enum(['REVIEWING', 'RESOLVED', 'DISMISSED']),
  expected: z.enum(['OPEN', 'REVIEWING']),
  resolution: field(500).optional(),
  action: z.enum(['NONE', 'OFFLINE', 'PAUSE']).default('NONE'),
}).refine(d => (d.status === 'RESOLVED' || d.action === 'NONE') &&
  (d.status === 'REVIEWING' ? !d.resolution && d.expected === 'OPEN' : !!d.resolution))
const query = z.strictObject({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  status: z.enum(ReportStatus).optional(),
  q: z.string().trim().max(80).refine(s => !s.includes('\0')).optional(),
})
const pageSize = 12
const targets = {
  listing: { select: { id: true, title: true, status: true } },
  targetUser: { select: { id: true, displayName: true } },
}
const person = { id: true, displayName: true, campus: true }
const wrong = { message: '请检查输入内容' }
const changed = { message: '记录已更新，请刷新后重试' }

reports.post('/', async (req, res) => {
  const parsed = submission.safeParse(req.body)
  if (!parsed.success) return res.status(400).json(wrong)
  const reporterId: string = res.locals.user.id
  const { listingId, targetUserId } = parsed.data
  const result = await prisma.$transaction(async tx => {
    // Lock the reporter so simultaneous submissions cannot create duplicate open cases.
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${reporterId} FOR UPDATE`
    const target = listingId
      ? (await tx.listing.findUnique({ where: { id: listingId }, select: { sellerId: true } }))?.sellerId
      : (await tx.user.findUnique({ where: { id: targetUserId }, select: { id: true } }))?.id
    if (!target || target === reporterId) return { message: '举报对象不存在或属于自己' }
    const active = await tx.report.findFirst({ where: {
      reporterId, listingId, targetUserId, status: { in: ['OPEN', 'REVIEWING'] },
    } })
    if (active) return { message: '你已有针对该对象的举报在处理中，可在「我的举报」查看进度' }
    const report = await tx.report.create({ data: { ...parsed.data, reporterId }, select: { id: true, status: true } })
    return { report }
  })
  res.status('message' in result ? 409 : 201).json(result)
})

reports.get('/mine', async (req, res) => {
  const parsed = query.safeParse(req.query)
  if (!parsed.success) return res.status(400).json(wrong)
  const { page, status } = parsed.data
  const where = { reporterId: res.locals.user.id, status }
  const [total, items] = await prisma.$transaction([
    prisma.report.count({ where }),
    prisma.report.findMany({
      where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: pageSize, skip: (page - 1) * pageSize,
      select: { id: true, createdAt: true, status: true, reason: true, details: true, resolution: true, ...targets },
    }),
  ])
  res.json({ items, total, pageSize })
})

admin.get('/summary', async (_req, res) => {
  const [users, listings, open, reviewing] = await prisma.$transaction([
    prisma.user.count(), prisma.listing.count({ where: { status: 'AVAILABLE' } }),
    prisma.report.count({ where: { status: 'OPEN' } }), prisma.report.count({ where: { status: 'REVIEWING' } }),
  ])
  res.json({ users, listings, open, reviewing })
})

admin.get('/reports', async (req, res) => {
  const parsed = query.safeParse(req.query)
  if (!parsed.success) return res.status(400).json(wrong)
  const { status, page } = parsed.data
  const [total, items] = await prisma.$transaction([
    prisma.report.count({ where: { status } }),
    prisma.report.findMany({
      where: { status }, take: pageSize, skip: (page - 1) * pageSize,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: {
        listing: { select: { ...targets.listing.select, description: true, price: true, seller: { select: person } } },
        targetUser: { select: { ...person, publishingPaused: true, role: true } },
        reporter: { select: person }, handler: { select: person },
      },
    }),
  ])
  res.json({ items, total, pageSize })
})

admin.post('/reports/:id', async (req, res) => {
  const parsed = decision.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: '请填写处理说明并选择有效操作' })
  const id = req.params.id
  const handlerId: string = res.locals.user.id
  const { expected, status, resolution, action } = parsed.data
  const result = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM reports WHERE id = ${id} FOR UPDATE`
    const report = await tx.report.findUnique({ where: { id }, include: { listing: { select: { sellerId: true } } } })
    if (!report || report.status !== expected) return changed
    if ([report.reporterId, report.targetUserId, report.listing?.sellerId].includes(handlerId))
      return { message: '请由其他管理员处理与自己相关的举报' }
    if (action === 'OFFLINE') {
      if (!report.listingId) return { message: '此举报未关联商品' }
      const listingId = report.listingId
      const updated = await tx.listing.updateMany({
        where: { id: listingId, status: 'AVAILABLE' }, data: { status: 'OFFLINE',moderated:true },
      })
      if (!updated.count) return { message: '仅可下架在售商品，请刷新后核对交易状态' }
      await cancelOthers(tx,listingId)
    }
    if (action === 'PAUSE') {
      if (!report.targetUserId) return { message: '此举报未关联用户' }
      const updated = await tx.user.updateMany({
        where: { id: report.targetUserId, role: 'STUDENT', publishingPaused: false },
        data: { publishingPaused: true },
      })
      if (!updated.count) return changed
    }
    await notify(tx,report.reporterId,'你的举报有新进展，请查看我的举报。')
    await tx.report.update({ where: { id }, data: { status, resolution, handlerId } })
    return { ok: true }
  })
  res.status('message' in result ? 409 : 200).json(result)
})

admin.get('/users', async (req, res) => {
  const parsed = query.safeParse(req.query)
  if (!parsed.success) return res.status(400).json(wrong)
  const { q, page } = parsed.data
  const where = { displayName: { contains: q, mode: 'insensitive' as const } }
  const [total, items] = await prisma.$transaction([
    prisma.user.count({ where }),
    prisma.user.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: pageSize, skip: (page - 1) * pageSize,
      select: { ...person, adminScope:true, role: true, closedAt:true,banned:true,publishingPaused: true, _count: { select: { listings: true } } },
    }),
  ])
  res.json({ items, total, pageSize })
})

admin.post('/users/:id/publishing', async (req, res) => {
  const fields = z.strictObject({ paused: z.boolean() }).safeParse(req.body)
  if (!fields.success) return res.status(400).json(wrong)
  const { paused } = fields.data
  const result = await prisma.user.updateMany({
    where: { id: req.params.id, role: 'STUDENT', closedAt:null, publishingPaused: !paused },
    data: { publishingPaused: paused },
  })
  if (!result.count) return res.status(409).json(changed)
  res.json({ ok: true })
})

admin.get('/listings', async (req, res) => {
  const parsed = query.safeParse(req.query)
  if (!parsed.success) return res.status(400).json(wrong)
  const { page, q } = parsed.data
  const where = { title: { contains: q, mode: 'insensitive' as const } }
  const [total, items] = await prisma.$transaction([
    prisma.listing.count({ where }),
    prisma.listing.findMany({ where, take: pageSize, skip: (page - 1) * pageSize,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { id: true, title: true, description: true, price: true,promoted:true,reviewed:true,featured:true,moderated:true,status: true, seller: { select: person } },
    }),
  ])
  const checked=await Promise.all(items.map(async i=>{
    const duplicate=await prisma.listing.findFirst({where:{id:{not:i.id},sellerId:i.seller.id,title:{equals:i.title,mode:'insensitive'},status:'AVAILABLE'},select:{id:true}})
    return {...i,flags:[...warnings(i),...(duplicate?['同一卖家存在同名在售商品']:[])]}
  }))
  res.json({ items:checked, total, pageSize })
})

admin.post('/listings/:id/offline', async (req, res) => {
  const listingId = req.params.id
  const updated = await prisma.$transaction(async tx => {
    const result = await tx.listing.updateMany({
      where: { id: listingId, status: 'AVAILABLE' }, data: { status: 'OFFLINE',moderated:true },
    })
    if (result.count) await cancelOthers(tx,listingId)
    return result.count
  })
  if (!updated) return res.status(409).json(changed)
  res.json({ ok: true })
})

admin.get('/operations',async(_req,res)=>{
  const [schools,disputes,byCategory,completed,trend]=await prisma.$transaction([
    prisma.user.findMany({where:{verification:'PENDING'},select:{...person,school:true,email:true},orderBy:{updatedAt:'asc'}}),
    prisma.appointment.findMany({where:{status:'ACCEPTED',dispute:{not:null},ruling:null},
      include:{evidence:true,seller:{select:person},buyer:{select:person},listing:{select:{title:true}}}}),
    prisma.listing.groupBy({by:['category'],orderBy:{category:'asc'},where:{status:'AVAILABLE'},_count:true}),
    prisma.appointment.count({where:{status:'COMPLETED'}}),
    prisma.$queryRaw`
      SELECT to_char(d,'MM-DD') AS day,
        (SELECT count(*)::int FROM users WHERE (created_at AT TIME ZONE 'Asia/Shanghai')::date=d::date) AS users,
        (SELECT count(*)::int FROM listings WHERE (created_at AT TIME ZONE 'Asia/Shanghai')::date=d::date) AS listings,
        (SELECT count(*)::int FROM appointments WHERE status='COMPLETED' AND (updated_at AT TIME ZONE 'Asia/Shanghai')::date=d::date) AS trades,
        (SELECT coalesce(sum(hits),0)::int FROM "SearchDay" WHERE day=d::date) AS searches
      FROM generate_series((now() AT TIME ZONE 'Asia/Shanghai')::date-6,(now() AT TIME ZONE 'Asia/Shanghai')::date,interval '1 day') AS d
      ORDER BY d`,
  ])
  res.json({schools,disputes,byCategory,completed,trend})
})
admin.post('/verify/:id',async(req,res)=>{
  const parsed=z.strictObject({approve:z.boolean(),note:field(200),school:field(100),campus:field(80)}).safeParse(req.body)
  const id=req.params.id
  if(!parsed.success)return res.status(400).json(wrong)
  if(id===res.locals.user.id)return res.status(403).json({message:'请由其他管理员审核'})
  const {approve,note,school,campus}=parsed.data
  const ok=await prisma.$transaction(async tx=>{
    const row=await tx.user.updateMany({where:{id,school,campus,verification:'PENDING'},
      data:{verification:approve?'VERIFIED':'REJECTED',checkNote:note}})
    if(row.count)await notify(tx,id,'校园认证'+(approve?'已通过':'未通过')+' · '+note)
    return row.count
  })
  if(!ok)return res.status(409).json(changed)
  res.json({ok:true})
})
admin.post('/disputes/:id',async(req,res)=>{
  const parsed=z.strictObject({cancel:z.boolean(),noShow:z.enum(['buyer','seller']).optional(),note:field(500)}).safeParse(req.body)
  if(!parsed.success)return res.status(400).json(wrong)
  const {cancel,note,noShow}=parsed.data
  const id=req.params.id
  const appt=await prisma.appointment.findUnique({where:{id}})
  if(!appt)return res.status(404).json(changed)
  if(noShow&&(!cancel||appt.buyerConfirmed||appt.sellerConfirmed||+appt.scheduledAt>Date.now()))
    return res.status(409).json({message:'须在约定时间已到、双方均未交接且取消预约时核实爽约'})
  const noShowId=noShow==='buyer'?appt.buyerId:noShow==='seller'?appt.sellerId:null
  if([appt.buyerId,appt.sellerId].includes(res.locals.user.id))return res.status(403).json({message:'请交由无关管理员处理'})
  const result=await prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM listings WHERE id=${appt.listingId} FOR UPDATE`
    const trip=await tx.delivery.findUnique({where:{appointmentId:id}})
    if(trip?.courierId===res.locals.user.id)return false
    const row=await tx.appointment.updateMany({where:{id,status:'ACCEPTED',dispute:{not:null},ruling:null},
      data:{noShowId,ruling:note,...(cancel?{status:'CANCELLED'}:{})}})
    if(!row.count)return false
    await tx.tradeEvent.create({data:{appointmentId:id,label:'申诉已处理 · '+(cancel?'取消交易':'恢复交接')+' · '+note}})
    if(noShow)await tx.tradeEvent.create({data:{appointmentId:id,label:'管理员核实'+(noShow==='buyer'?'买家':'卖家')+'爽约'}})
    if(cancel)await tx.listing.update({where:{id:appt.listingId},data:{status:'AVAILABLE'}})
    if(cancel)await nextInLine(tx,appt.listingId)
    if(cancel&&trip)await closeDelivery(tx,id,'管理员取消预约，配送结束')
    else if(trip?.courierId)await notify(tx,trip.courierId,'配送单 '+trip.id.slice(-8)+' 申诉已处理，可继续配送。',undefined,'courier',trip.id)
    for(const uid of [appt.sellerId,appt.buyerId])await notify(tx,uid,'申诉已处理，交易已'+(cancel?'取消':'恢复')+'，请查看我的交易。',undefined,'trade',id)
    return true
  })
  if(!result)return res.status(409).json(changed)
  res.json({ok:true})
})

// Validate the complete selection under the transaction before changing any record.
admin.post('/batch',async(req,res)=>{
  const parsed=z.strictObject({
    ids:z.array(field(100)).min(1).max(12),
    action:z.enum(['APPROVE','OFFLINE','REVIEWING','RESOLVED','DISMISSED']),
    note:field(300)
  }).safeParse(req.body)
  if(!parsed.success)return res.status(400).json(wrong)
  const {ids,action,note}=parsed.data,handlerId:string=res.locals.user.id
  const ok=await prisma.$transaction(async tx=>{
    const targets=[...new Set(ids)].sort()
    if(action==='APPROVE'||action==='OFFLINE'){
      for(const id of targets)await tx.$queryRaw`SELECT id FROM listings WHERE id=${id} FOR UPDATE`
      const rows=await tx.listing.findMany({where:{id:{in:targets},status:'AVAILABLE',sellerId:{not:handlerId}}})
      if(rows.length!==targets.length)return false
      await tx.listing.updateMany({where:{id:{in:targets}},data:action==='APPROVE'?{reviewed:true}:
        {status:'OFFLINE',moderated:true,promoted:false}})
      for(const row of rows){
        if(action==='OFFLINE')await cancelOthers(tx,row.id)
        await notify(tx,row.sellerId,'「'+row.title+'」'+(action==='OFFLINE'?'已下架':'审核通过')+' · '+note)
      }
    }else{
      for(const id of targets)await tx.$queryRaw`SELECT id FROM reports WHERE id=${id} FOR UPDATE`
      const rows=await tx.report.findMany({where:{id:{in:targets},status:{in:action==='REVIEWING'?['OPEN']:['OPEN','REVIEWING']}},
        include:{listing:{select:{sellerId:true}}}})
      if(rows.length!==targets.length||rows.some(i=>[i.reporterId,i.targetUserId,i.listing?.sellerId].includes(handlerId)))return false
      await tx.report.updateMany({where:{id:{in:targets}},data:{status:action,handlerId,resolution:action==='REVIEWING'?null:note}})
      for(const row of rows)await notify(tx,row.reporterId,'你的举报有新进展，请查看我的举报。')
    }
    await tx.audit.createMany({data:targets.map(target=>({target,actor:handlerId,action:'批量处理 '+action,note}))})
    return true
  })
  if(!ok)return res.status(409).json({message:'记录状态有变化或与你本人有关，整批未处理。请重新选择。'})
  res.sendStatus(204)
})
admin.post('/listings/:id/promote',async(req,res)=>{
  const enabled=req.body?.enabled
  if(typeof enabled!=='boolean')return res.status(400).json(wrong)
  const result=await prisma.listing.updateMany({where:{id:req.params.id,...(enabled?{status:'AVAILABLE' as const,
    zone:{in:['SALE','GRAD','GIFT','RENT','SWAP']}}:{})},data:{promoted:enabled}})
  if(!result.count)return res.status(409).json({message:'轮播只支持在售、可预约的商品'})
  res.sendStatus(204)
})
admin.post('/campaigns',async(req,res)=>{
  const p=z.strictObject({id:field(100).optional(),title:field(30),body:field(180),enabled:z.boolean(),
    filter:z.enum(['LIVING','START','GRAD','SPORTS','TEXTBOOK','ALL'])}).safeParse(req.body)
  if(!p.success)return res.status(400).json(wrong)
  const {id,...data}=p.data
  if(id)await prisma.campaign.update({where:{id},data})
  else await prisma.campaign.create({data})
  res.sendStatus(204)
})
admin.get('/insights',async(_req,res)=>{
  const since=new Date(Date.now()-7*86400000)
  const [campaigns,active,done,closed,terms,flags]=await prisma.$transaction([
    prisma.campaign.findMany({orderBy:{createdAt:'desc'}}),
    prisma.user.count({where:{activeAt:{gte:since}}}),
    prisma.appointment.count({where:{updatedAt:{gte:since},status:'COMPLETED'}}),
    prisma.appointment.count({where:{updatedAt:{gte:since},status:{in:['COMPLETED','CANCELLED']}}}),
    prisma.$queryRaw`SELECT term,sum(hits)::int AS hits FROM "SearchDay"
      WHERE day >= (now() AT TIME ZONE 'Asia/Shanghai')::date-6 GROUP BY term ORDER BY hits DESC LIMIT 8`,
    prisma.$queryRaw`SELECT u.id,u.display_name AS name,n.missed,n.reported,n.repeated FROM users u
    CROSS JOIN LATERAL (
      SELECT (SELECT count(*)::int FROM appointments WHERE "noShowId"=u.id AND updated_at>now()-interval '30 days') missed,
      (SELECT count(DISTINCT reporter_id)::int FROM reports WHERE target_user_id=u.id AND status='OPEN') reported,
      (SELECT count(*)::int FROM (SELECT lower(title) FROM listings WHERE seller_id=u.id AND created_at>now()-interval '24 hours'
        GROUP BY lower(title) HAVING count(*)>=2) d) repeated
    ) n WHERE n.missed>=2 OR n.reported>=3 OR n.repeated>=1 ORDER BY n.missed DESC LIMIT 40`
  ])
  res.json({campaigns,active,done,closed,terms,flags})
})
