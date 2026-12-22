import {snapshot} from './monitor.js'
import {listingClosed} from './listingAlerts.js'
import {bounds,campuses,directory} from './qduPlaces.js'
import {Router} from 'express'
import {rateLimit} from 'express-rate-limit'
import {z} from 'zod'
import {prisma} from './db/prisma.js'
import {requireUser} from './auth.js'
import {campusDay} from './heat.js'
import {jpeg,line,notify} from './community.js'
import {savePhoto} from './media.js'
import {smtp,configured} from './mail.js'

export const center=Router(), desk=Router()
const cutoff=(ms:number)=>new Date(Date.now()-ms)
const day=86400000
const busy=rateLimit({windowMs:600000,limit:20,message:{message:'提交较多，请稍后再试'}})
center.post('/visit',rateLimit({windowMs:60000,limit:120}),async(_req,res)=>{
  const date=new Date(campusDay())
  await prisma.siteDay.upsert({where:{day:date},create:{day:date},update:{visits:{increment:1}}})
  res.sendStatus(204)
})
center.get('/points',async(_req,res)=>{
  const points=await prisma.ticket.findMany({where:{place:{not:null},status:'已采纳'},select:{place:true,lng:true,lat:true,entrance:true,publicPhoto:true,image:true},orderBy:{updatedAt:'desc'},distinct:['place']})
  res.json(points.map(({publicPhoto,image,...p})=>({...p,image:publicPhoto?image:null})))
})
center.use(requireUser)
center.post('/presence',async(_req,res)=>{
  await prisma.user.updateMany({where:{id:res.locals.user.id,banned:false},data:{presentAt:new Date()}})
  res.sendStatus(204)
})
center.get('/todo',async(_req,res)=>{
  const id:string=res.locals.user.id
  const quiet=await prisma.contactPreference.findMany({where:{userId:id,OR:[{blocked:true},{muted:true}]},select:{peerId:true}})
  const [reply,arrange,review,delivery]=await Promise.all([
    prisma.conversation.findMany({where:{OR:[{guestId:id},{listing:{sellerId:id}}],messages:{some:{seen:false,senderId:{not:id,notIn:quiet.map(q=>q.peerId)}}}},select:{id:true,listing:{select:{title:true}}},orderBy:{updatedAt:'desc'}}),
    prisma.appointment.findMany({where:{OR:[{sellerId:id},{buyerId:id}],status:{in:['PENDING','ACCEPTED']}},select:{id:true,status:true,sellerId:true,scheduledAt:true,listing:{select:{title:true}}},orderBy:{scheduledAt:'asc'}}),
    prisma.appointment.findMany({where:{OR:[{sellerId:id},{buyerId:id}],status:'COMPLETED',reviews:{none:{authorId:id}}},select:{id:true,listing:{select:{title:true}}}}),
    prisma.delivery.findMany({where:{courierId:id,status:{not:'DONE'}},select:{id:true,destination:true}})
  ])
  res.json({reply:reply.map(r=>({id:r.id,text:r.listing.title})),
    arrange:arrange.map(a=>({id:a.id,text:(a.status==='PENDING'?a.sellerId===id?'待接受':'等卖家':'待交接')+' · '+a.listing.title,time:a.scheduledAt})),
    review:review.map(a=>({id:a.id,text:a.listing.title})),delivery:delivery.map(d=>({id:d.id,text:'送往 '+d.destination}))})
})
const ticket=z.strictObject({entrance:z.string().trim().max(50).optional(),publicPhoto:z.boolean().optional(),body:line(500),image:jpeg.optional(),place:line(110).optional(),lng:z.number().optional(),lat:z.number().optional()})
const places=new Set(directory.flatMap((zones,c)=>zones.flatMap(z=>z.places.map(([name])=>campuses[c]+' · '+name))))
center.post('/tickets',busy,async(req,res)=>{
  const data=ticket.safeParse(req.body)
  if(!data.success)return res.status(400).json({message:'请填写说明，截图请重新选择'})
  const {place,lng,lat,image,body,entrance,publicPhoto}=data.data
  if(publicPhoto&&(!image||!place))return res.sendStatus(400)
  if(place){
    const box=bounds[campuses.indexOf(place.split(' · ')[0])]
    if(!box||!places.has(place)||lng==null||lat==null||lng<box[0]||lng>box[2]||lat<box[1]||lat>box[3])return res.status(400).json({message:'请在对应校区内选点'})
  }else if(lng!=null||lat!=null)return res.sendStatus(400)
  await prisma.ticket.create({data:{userId:res.locals.user.id,place,lng,lat,body,entrance,publicPhoto,image:image?await savePhoto(image):null}})
  res.sendStatus(204)
})
center.get('/tickets',async(_req,res)=>{
  res.json(await prisma.ticket.findMany({where:{userId:res.locals.user.id},orderBy:{createdAt:'desc'}}))
})
desk.get('/tickets',async(_req,res)=>{
  res.json(await prisma.ticket.findMany({include:{user:{select:{displayName:true}}},orderBy:{createdAt:'desc'}}))
})
desk.post('/tickets/:id',async(req,res)=>{
  const form=z.strictObject({status:z.enum(['处理中','已解决','已采纳','已退回']),reply:line(300)}).safeParse(req.body)
  if(!form.success)return res.status(400).json({message:'请填写处理意见'})
  const id=req.params.id
  const ok=await prisma.$transaction(async tx=>{
    const t=await tx.ticket.findUnique({where:{id}})
    if(!t||t.userId===res.locals.user.id||(t.place?form.data.status==='已解决':form.data.status==='已采纳'))return false
    const changed=await tx.ticket.updateMany({where:{id,status:{in:['待处理','处理中']},updatedAt:t.updatedAt},data:form.data})
    if(!changed.count)return false
    await notify(tx,t.userId,(t.place?'地点纠错':'意见反馈')+form.data.status+' · '+form.data.reply)
    return true
  })
  if(!ok)return res.status(409).json({message:'无法处理本人、已办结或类型不符的反馈'})
  res.sendStatus(204)
})
desk.get('/member/:id',async(req,res)=>{
  const id=req.params.id
  const user=await prisma.user.findUnique({where:{id},select:{displayName:true,campus:true,verification:true,createdAt:true,activeAt:true,presentAt:true,closedAt:true,emailVerified:true,
    _count:{select:{listings:true,buyerAppointments:{where:{status:'COMPLETED'}},sellerAppointments:{where:{status:'COMPLETED'}}}}}})
  if(!user)return res.sendStatus(404)
  res.json(user)
})
desk.get('/pulse',async(_req,res)=>{
  const [online,days]=await Promise.all([
    prisma.user.count({where:{presentAt:{gt:cutoff(75000)},banned:false,sessions:{some:{expiresAt:{gt:new Date()}}}}}),
    prisma.$queryRaw`SELECT to_char(d,'YYYY-MM-DD') AS day, coalesce(s.visits,0) AS visits,
      (SELECT count(*)::int FROM users WHERE (created_at AT TIME ZONE 'Asia/Shanghai')::date=d::date AND (email IS NOT NULL OR "closedAt" IS NOT NULL)) AS joins,
      (SELECT count(*)::int FROM appointments WHERE status='COMPLETED' AND (updated_at AT TIME ZONE 'Asia/Shanghai')::date=d::date) AS deals
      FROM generate_series((now() AT TIME ZONE 'Asia/Shanghai')::date-6,(now() AT TIME ZONE 'Asia/Shanghai')::date,interval '1 day') d
      LEFT JOIN "SiteDay" s ON s.day=d::date ORDER BY d`
  ])
  res.json({online,days,server:Math.round(process.uptime()),database:true,mode:'Render',
    smtp:configured(),trial:'公网访问 · 未启用邀请码'})
})
desk.post('/smtp',busy,async(_req,res)=>{
  if(!configured())return res.status(503).json({message:'请先填写发信邮箱配置'})
  try{await smtp().verify();res.json({ok:true})}
  catch{res.status(503).json({message:'连接或认证失败，请检查发信服务和授权码'})}
})
desk.get('/backups',async(_req,res)=>{
  const [usage]=await prisma.$queryRaw<{bytes:number}[]>`SELECT pg_database_size(current_database())::float8 AS bytes`
  return res.json({storage:'postgres',bytes:usage.bytes,rows:[],running:false,metrics:snapshot()})
})
desk.post('/backups',(_req,res)=>res.status(409).json({message:'请在数据库服务中管理备份'}))
desk.use('/invites',(_req,res)=>res.status(409).json({message:'Render 站点未使用本机好友网关'}))

export async function idleListings(now=new Date()){
  await prisma.interest.deleteMany({where:{usedAt:{lt:new Date(+now-30*day)}}})
  await prisma.$transaction(async tx=>{
    const eligible={status:'AVAILABLE' as const,zone:{in:['SALE','GRAD']},confirmedAt:{lte:new Date(+now-23*day)},
      appointments:{none:{status:{in:['PENDING','ACCEPTED'] as ('PENDING'|'ACCEPTED')[]}}}}
    const select={id:true,sellerId:true,title:true}
    const warn=await tx.listing.updateManyAndReturn({where:{...eligible,staleNoticeAt:null},data:{staleNoticeAt:now},select})
    const expired=await tx.listing.updateManyAndReturn({where:{...eligible,staleNoticeAt:{lte:new Date(+now-7*day)}},data:{status:'OFFLINE'},select})
    for(const row of expired)await listingClosed(tx,row.id)
    const notices=[...warn.map(i=>({userId:i.sellerId,listingId:i.id,body:'「'+i.title+'」请在 7 天内确认仍在出售，逾期自动下架。'})),
      ...expired.map(i=>({userId:i.sellerId,listingId:i.id,body:'「'+i.title+'」逾期未确认，已自动下架，可在我的发布重新上架。'}))]
    if(notices.length)await tx.notice.createMany({data:notices})
  })
  const rows=await prisma.listing.findMany({where:{status:'AVAILABLE',zone:{in:['SALE','GRAD']},seller:{banned:false},
    updatedAt:{lt:new Date(+now-7*day)},appointments:{none:{status:'PENDING'}},conversations:{none:{updatedAt:{gte:new Date(+now-7*day)}}}},
    select:{id:true,title:true,sellerId:true,updatedAt:true}})
  if(rows.length)await prisma.notice.createMany({skipDuplicates:true,data:rows.map(i=>({userId:i.sellerId,listingId:i.id,
    matchKey:'idle:'+i.id+':'+i.updatedAt.getTime(),body:'定价建议 · 「'+i.title+'」一周没有新咨询，可以参考同类价格，调整标价或补充照片。'}))})
}
