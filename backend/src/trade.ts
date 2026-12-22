import {canBook} from './plus.js'
import {isCampusPlace} from './qduPlaces.js'
import {randomUUID} from 'node:crypto'
import {check} from './trips.js'
import {courierStats} from './courierStats.js'
import { Router } from 'express'
import { z } from 'zod'
import { nextInLine,restricted,blocked } from './rules.js'
import { award,counters } from './heat.js'
import { prisma } from './db/prisma.js'
import { requireUser } from './auth.js'
import { closeDelivery, delivery, lockListing } from './delivery.js'

import { cancelOthers,notify,money,line,jpeg } from './community.js'
export const trade = Router()
trade.use(requireUser)
trade.use('/delivery', delivery)

const note = (max: number) => z.string().trim().max(max).refine(s => !s.includes('\0')).optional()
const booking = z.strictObject({
  listingId: z.string().min(1).max(100),
  scheduledAt: z.iso.datetime({ offset: true }).transform(s => new Date(s)).refine(date => date.getTime() > Date.now()),
  message: note(500),
  returnAt:z.iso.datetime({offset:true}).transform(s=>new Date(s)).optional(),
  terms:note(500),
  waitlist:z.boolean().default(false),
  expectedPrice:money.optional(),
})
const action = z.strictObject({meetingVersion:z.number().int().nonnegative().optional(),code:z.string().regex(/^\d{6}$/).optional(), action: z.enum(['accept', 'cancel', 'confirm']) })
const review = z.strictObject({ rating: z.number().int().min(1).max(5), content: note(1000) })
const person = { select: { id: true, displayName: true, campus: true } }
const unavailable={message:'不在卖家可约时段内，请重新选择时间'}
const conflict = { message: '状态已变化，请刷新后重试' }

trade.put('/favorites/:id/target',async(req,res)=>{
  const parsed=z.strictObject({targetPrice:money.refine(v=>Number(v)>0).nullable()}).safeParse(req.body)
  if(!parsed.success)return res.status(400).json({message:'期望价须大于零，最多两位小数'})
  const {targetPrice}=parsed.data
  const userId=res.locals.user.id, listingId=req.params.id
  const saved=await prisma.$transaction(async tx=>{
    await lockListing(tx,listingId)
    const result=await tx.favorite.updateMany({where:{userId,listingId,
      ...(targetPrice?{listing:{zone:{in:['SALE','GRAD','RENT']},status:'AVAILABLE',price:{gt:targetPrice}}}:{})},
      data:{targetPrice}})
    return result.count
  })
  if(!saved)return res.status(409).json({message:'请确认已收藏且仍在售，期望价须低于现价'})
  res.json({targetPrice})
})

trade.post('/favorites/:id', async (req, res) => {
  const userId = res.locals.user.id
  const listingId = req.params.id
  const parsed = z.strictObject({ favorite: z.boolean(),targetPrice:money.refine(v=>Number(v)>0).optional(),folder:z.string().trim().max(24).refine(s=>!s.includes('\0')).optional() }).safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: '请指定收藏状态' })
  const { favorite,folder,targetPrice } = parsed.data
  const result=await prisma.$transaction(async tx=>{
    await lockListing(tx,listingId)
    if(favorite){
      const listing=await tx.listing.findUnique({where:{id:listingId},select:{sellerId:true,status:true,zone:true,price:true}})
      if(!listing||listing.status!=='AVAILABLE')return {error:'商品已不在售',status:409} as const
      if(listing.sellerId===userId)return {error:'不能收藏自己发布的商品',status:400} as const
      const added=await tx.favorite.createMany({data:[{userId,listingId,folder,
        targetPrice:targetPrice&&['SALE','GRAD','RENT'].includes(listing.zone)&&listing.price.gt(targetPrice)?targetPrice:null}],skipDuplicates:true})
      if(added.count)await notify(tx,listing.sellerId,'有人收藏了你的商品。',listingId)
    }else{
      await tx.favorite.deleteMany({where:{userId,listingId}})
    }
    const saved=favorite?await tx.favorite.findUnique({where:{userId_listingId:{userId,listingId}},select:{targetPrice:true,folder:true}}):null
    const stats=await tx.listing.findFirst({where:{id:listingId,status:'AVAILABLE',seller:{banned:false}},select:counters})
    return {favorite,targetPrice:saved?.targetPrice??null,folder:saved?.folder??'',...stats}
  })
  if(result.error)return res.status(result.status).json({message:result.error})
  res.json(result)
})

trade.get('/calendar',async(_req,res)=>{
  const id=res.locals.user.id
  const [orders,jobs]=await prisma.$transaction([
    prisma.appointment.findMany({where:{OR:[{buyerId:id},{sellerId:id}],status:{in:['PENDING','ACCEPTED']}},
      select:{id:true,status:true,scheduledAt:true,returnAt:true,buyerId:true,buyerConfirmed:true,sellerConfirmed:true,
        meetingPlace:true,listing:{select:{location:true,title:true}},delivery:{select:{destination:true}}}}),
    prisma.delivery.findMany({where:{courierId:id,status:{not:'DONE'}},select:{id:true,destination:true,appointment:{
      select:{scheduledAt:true,meetingPlace:true,listing:{select:{title:true,location:true}}}
    }}})
  ])
  const events=orders.flatMap(a=>{
    const location=a.meetingPlace||a.listing.location
    const base={id:a.id,title:a.listing.title,location,pending:a.status==='PENDING'}
    const rows=[]
    if(!a.buyerConfirmed||!a.sellerConfirmed)rows.push({...base,at:a.scheduledAt,
      kind:a.delivery?a.buyerId===id?'配送收货':'配送交件':'面交',
      location:a.delivery&&a.buyerId===id?a.delivery.destination:location})
    if(a.returnAt)rows.push({...base,at:a.returnAt,kind:'租赁归还'})
    return rows
  })
  for(const {id,appointment:a,destination} of jobs)events.push({id,title:a.listing.title,pending:false,
    location:(a.meetingPlace||a.listing.location)+' → '+destination,at:a.scheduledAt,kind:'配送取件'})
  res.json(events.sort((a,b)=>+a.at-+b.at))
})
trade.get('/appointments', async (_req, res) => {
  const id = res.locals.user.id
  const appointments = await prisma.appointment.findMany({
    where: { OR: [{ sellerId: id }, { buyerId: id }] },
    include: {
      listing: { select: { id: true, title: true,zone:true, price: true, location: true, category: true, status: true } },
      events:{orderBy:{id:'asc'}},
      delivery:{omit:{settledAt:true},include:{courier:{select:{user:{select:{displayName:true}}}}}},
      buyer: person, seller: person,
      reviews: { select: { authorId: true, rating: true, content: true }, orderBy: { createdAt: 'asc' } },
    },
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
  })
  const ids=[...new Set(appointments.flatMap(a=>a.delivery?.courierId?[a.delivery.courierId]:[]))]
  const stats=new Map(await Promise.all(ids.map(async uid=>[uid,await courierStats(uid)] as const)))
  res.json({appointments:appointments.map(a=>({...a,
    buyerPoint:a.status==='ACCEPTED'&&(a.buyerId===res.locals.user.id||a.sellerPoint)?a.buyerPoint:null,
    sellerPoint:a.status==='ACCEPTED'&&(a.sellerId===res.locals.user.id||a.buyerPoint)?a.sellerPoint:null,
    delivery:a.delivery?{...a.delivery,stats:stats.get(a.delivery.courierId??'')}:null}))})
})

const saleZones=['SALE','GRAD','GIFT']
trade.get('/together/:id',async(req,res)=>{
  const me:string=res.locals.user.id
  const item=await prisma.listing.findFirst({where:{id:req.params.id,status:'AVAILABLE',sellerId:{not:me},seller:{banned:false},zone:{in:saleZones}}})
  if(!item)return res.json([])
  const options=await prisma.listing.findMany({where:{sellerId:item.sellerId,id:{not:item.id},zone:{in:saleZones},status:'AVAILABLE',
    appointments:{none:{buyerId:me,status:'PENDING'}}},select:{title:true,id:true,price:true,packId:true,location:true,
      conversations:{where:{guestId:me},select:{price:true}}},orderBy:{createdAt:'desc'}})
  res.json(options.map(({conversations,packId,...row})=>({...row,price:conversations[0]?.price?.lt(row.price)?conversations[0].price:row.price,
    sibling:!!item.packId&&item.packId===packId})).sort((a,b)=>Number(b.sibling)-Number(a.sibling)))
})
const together=booking.pick({message:true,scheduledAt:true}).extend({items:z.array(z.strictObject({id:line(100),price:money})).min(2).max(12)})
trade.post('/together',async(req,res)=>{
  const form=together.safeParse(req.body)
  if(!form.success)return res.status(400).json({message:'请选 2 至 12 件商品并填写未来时间'})
  const {items,message,scheduledAt}=form.data
  const ids=items.map(i=>i.id).sort()
  const buyerId:string=res.locals.user.id
  const result=await prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM users WHERE id=${buyerId} FOR UPDATE`
    if(!await tx.user.findFirst({where:{id:buyerId,banned:false}}))return conflict
    for(const id of ids)await lockListing(tx,id)
    const rows=await tx.listing.findMany({where:{id:{in:ids},status:'AVAILABLE',zone:{in:saleZones},seller:{banned:false},
      appointments:{none:{buyerId,status:'PENDING'}}},include:{conversations:{where:{guestId:buyerId},select:{id:true,price:true}}}})
    if(rows.length!==ids.length)return {message:'商品状态已变化或有重复预约，请刷新核对'}
    const sellerId=rows[0].sellerId
    if(buyerId===sellerId||rows.some(r=>r.sellerId!==sellerId)||await blocked(tx,buyerId,sellerId)||await restricted(tx,buyerId))
      return {message:'仅支持合并同一位可交易卖家的商品'}
    if(!await canBook(tx,sellerId,scheduledAt))return unavailable
    const groupId=randomUUID()
    const priced=rows.map(row=>({...row,due:row.conversations[0]?.price?.lt(row.price)?row.conversations[0].price:row.price}))
    if(priced.some(r=>!r.due.eq(items.find(i=>i.id===r.id)!.price)))return {message:'价格已变化，请刷新核对整单'}
    for(const row of priced){
      const a=await tx.appointment.create({data:{groupId,buyerId,sellerId,scheduledAt,message,listingId:row.id,originalPrice:row.price,agreedPrice:row.due}})
      await tx.tradeEvent.create({data:{appointmentId:a.id,label:'合并预约 · 共 '+items.length+' 件 · '+row.title+' ¥'+row.due}})
      if(row.conversations.length)await tx.chatMessage.updateMany({where:{conversationId:row.conversations[0].id,decision:'PENDING'},data:{decision:'EXPIRED'}})
    }
    await notify(tx,sellerId,'收到 '+items.length+' 件商品的合并预约，可在我的交易整组接受。',undefined,'trade')
    return {groupId}
  })
  res.status('message' in result?409:201).json(result)
})
trade.post('/together/:id/accept',async(req,res)=>{
  const sellerId:string=res.locals.user.id,groupId=req.params.id
  const result=await prisma.$transaction(async tx=>{
    const rows=await tx.appointment.findMany({where:{groupId,sellerId},orderBy:{listingId:'asc'}})
    if(rows.length<2||rows.some(a=>a.status!=='PENDING'||+a.scheduledAt<=Date.now()))return conflict
    if(!await canBook(tx,sellerId,rows[0].scheduledAt))return unavailable
    const buyerId=rows[0].buyerId
    for(const row of rows)await lockListing(tx,row.listingId)
    if(await blocked(tx,buyerId,sellerId)||await restricted(tx,buyerId)||await restricted(tx,sellerId))return conflict
    if(rows.length!==await tx.appointment.count({where:{groupId,sellerId,buyerId,buyer:{banned:false},status:'PENDING',listing:{status:'AVAILABLE'}}}))return conflict
    for(const row of rows){
      await tx.listing.update({where:{id:row.listingId},data:{status:'RESERVED'}})
      await award(tx,row.listingId,buyerId,'book')
      await cancelOthers(tx,row.listingId,row.id)
      await tx.appointment.update({where:{id:row.id},data:{status:'ACCEPTED'}})
    }
    await notify(tx,buyerId,rows.length+' 件合并预约已接受，请逐件验货并确认。',undefined,'trade',rows[0].id)
    return {ok:true}
  })
  res.status('message' in result?409:200).json(result)
})
trade.post('/appointments/:id/meeting',async(req,res)=>{
  const input=z.strictObject({version:z.number().int().nonnegative(),place:line(120)}).safeParse(req.body)
  if(!input.success)return res.status(400).json({message:'请选择交接地点'})
  const id=req.params.id,me:string=res.locals.user.id
  const {version,place}=input.data
  const target=await prisma.appointment.findFirst({where:{id,OR:[{sellerId:me},{buyerId:me}]},select:{listingId:true}})
  if(!target)return res.status(404).json({message:'找不到预约'})
  const result=await prisma.$transaction(async tx=>{
    await lockListing(tx,target.listingId)
    const a=await tx.appointment.findFirst({where:{id,status:'ACCEPTED',delivery:null,meetingVersion:version,
      buyerConfirmed:false,sellerConfirmed:false,OR:[{dispute:null},{ruling:{not:null}}]},include:{listing:{select:{location:true}}}})
    if(!a||(!a.dispute&&+a.scheduledAt+7200000<=Date.now()))return conflict
    if(place!==a.listing.location&&!isCampusPlace(place))return {message:'请从青大地图选择公共交接点'}
    const seller=me===a.sellerId,changed=place!==a.meetingPlace
    if(!changed&&(seller?a.sellerAgreed:a.buyerAgreed))return {message:'你已确认这个地点'}
    const buyerAgreed=!seller||(!changed&&a.buyerAgreed)
    const sellerAgreed=seller||(!changed&&a.sellerAgreed)
    const label=(buyerAgreed&&sellerAgreed?'双方已锁定交接点':(seller?'卖家':'买家')+'提议交接点，待对方确认')+' · '+place
    await tx.appointment.update({where:{id},data:{meetingPlace:place,buyerAgreed,sellerAgreed,meetingVersion:{increment:1}}})
    await tx.tradeEvent.create({data:{appointmentId:id,label}})
    await notify(tx,seller?a.buyerId:a.sellerId,label,undefined,'trade',id)
    return {ok:true}
  })
  res.status('message' in result?409:200).json(result)
})
trade.post('/appointments/:id/point',async(req,res)=>{
  const place=z.union([line(110).refine(isCampusPlace),z.null()]).safeParse(req.body?.place)
  if(!place.success)return res.status(400).json({message:'请在校区内选点'})
  const id=req.params.id,me=res.locals.user.id
  const ok=await prisma.$transaction(async tx=>{
    const a=await tx.appointment.findFirst({where:{id,OR:[{buyerId:me},{sellerId:me}]}})
    if(!a)return false
    const seller=me===a.sellerId
    const r=await tx.appointment.updateMany({where:{id,status:'ACCEPTED',delivery:null,OR:[{dispute:null},{ruling:{not:null}}]},
      data:seller?{sellerPoint:place.data}:{buyerPoint:place.data}})
    if(r.count)await notify(tx,seller?a.buyerId:a.sellerId,place.data?'对方已选择出发点，双方选好后可查看居中交接建议。':'对方撤回了出发点。',undefined,'trade',id)
    return !!r.count
  })
  if(!ok)return res.status(409).json(conflict)
  res.sendStatus(204)
})
trade.post('/appointments/:id/signal',async(req,res)=>{
  const parsed=z.enum(['我已出发','我已到达','稍晚几分钟']).safeParse(req.body?.message)
  if(!parsed.success)return res.status(400).json({message:'请选择快捷消息'})
  const id=req.params.id,me=res.locals.user.id
  const ok=await prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM appointments WHERE id=${id} FOR UPDATE`
    const a=await tx.appointment.findFirst({where:{id,OR:[{sellerId:me},{buyerId:me}],status:'ACCEPTED',delivery:null,
      buyerConfirmed:false,sellerConfirmed:false,scheduledAt:{gt:new Date(Date.now()-7200000)}},include:{listing:{select:{title:true}}}})
    if(!a||(a.dispute&&!a.ruling))return false
    const label=(me===a.sellerId?'卖家':'买家')+' · '+parsed.data
    if(await tx.tradeEvent.count({where:{appointmentId:id,label,createdAt:{gte:new Date(Date.now()-60000)}}}))return false
    await tx.tradeEvent.create({data:{appointmentId:id,label}})
    await notify(tx,me===a.sellerId?a.buyerId:a.sellerId,'「'+a.listing.title+'」'+label,undefined,'trade',id)
    return true
  })
  if(!ok)return res.status(409).json({message:'当前不可发送，请勿在一分钟内重复提醒'})
  res.sendStatus(204)
})

trade.post('/appointments', async (req, res) => {
  const fields = booking.safeParse(req.body)
  if (!fields.success) return res.status(400).json({ message: '请选择未来的见面时间，留言最多 500 字' })
  const buyerId = res.locals.user.id
  const { listingId } = fields.data
  const result = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM users WHERE id=${buyerId} FOR UPDATE`
    if(!await tx.user.findFirst({where:{id:buyerId,banned:false}}))return conflict
    await lockListing(tx, listingId)
    const listing = await tx.listing.findUnique({ where: { id: listingId }, select: { sellerId: true, status: true,price:true,zone:true,title:true,exchange:true,seller:{select:{banned:true}} } })
    if(listing&&(['WANTED','LOST','FOUND'].includes(listing.zone)||listing.seller.banned))return {message:'当前仅支持私聊联系发布者'}
    if(listing&&['SWAP','RENT'].includes(listing.zone)&&!fields.data.terms)return {message:'请填写交换物品或租期及归还约定'}
    if (!listing || listing.status !== 'AVAILABLE') return { message: '商品当前不可预约' }
    if(!await canBook(tx,listing.sellerId,fields.data.scheduledAt))return unavailable
    if(await blocked(tx,buyerId,listing.sellerId))return {message:'当前无法与该用户交易'}
    if(await restricted(tx,buyerId))return {message:'近 30 天已有三次核实爽约，暂时无法发起新预约'}
    if (listing.sellerId === buyerId) return { message: '不能预约自己的商品' }
    if(listing.zone==='RENT'?(!fields.data.returnAt||+fields.data.returnAt<=+fields.data.scheduledAt):!!fields.data.returnAt)return {message:'请检查租赁归还时间，需晚于交接时间'}
    const existing = await tx.appointment.findFirst({ where: { listingId, buyerId, status: 'PENDING' } })
    if (existing) return { message: '你已提交预约，请到「我的交易」查看' }
    const chat=await tx.conversation.findUnique({where:{listingId_guestId:{listingId,guestId:buyerId}}})
    const daily=chat?.price&&chat.price.lt(listing.price)?chat.price:listing.price
    const days=fields.data.returnAt?Math.ceil((+fields.data.returnAt-+fields.data.scheduledAt)/86400000):1
    const agreedPrice=daily.mul(days)
    if(agreedPrice.gt(99999999.99))return {message:'租金合计过高，请缩短租期'}
    const {expectedPrice,...data}=fields.data
    if(expectedPrice!==undefined&&!daily.equals(expectedPrice))return {message:'价格有变动，请重新打开商品核对'}
    const appointment=await tx.appointment.create({data:{...data,originalPrice:listing.price.mul(days),agreedPrice,buyerId,sellerId:listing.sellerId}})
    await tx.tradeEvent.create({data:{appointmentId:appointment.id,label:(listing.zone==='RENT'?'租金合计 · '+days+' 天':chat?.price?'议价达成':'预约金额')+' ¥'+agreedPrice+' · '+listing.title+(data.terms?' · '+data.terms:'')}})
    if(chat)await tx.chatMessage.updateMany({where:{conversationId:chat.id,decision:'PENDING'},data:{decision:'EXPIRED'}})
    await notify(tx,listing.sellerId,'收到「'+listing.title+'」的预约，约定价 ¥'+agreedPrice+'。请到我的交易处理。',undefined,'trade',appointment.id)
    return { appointment }
  })
  res.status('message' in result ? 409 : 201).json(result)
})

const changeTime=z.strictObject({
  action:z.enum(['propose','approve','decline','withdraw']),
  version:z.number().int().nonnegative(),
  time:z.iso.datetime({offset:true}).transform(value=>new Date(value)).optional()
})
trade.post('/appointments/:id/reschedule',async(req,res)=>{
  const fields=changeTime.safeParse(req.body)
  if(!fields.success)return res.status(400).json({message:'请检查改期操作和时间'})
  const {action,version,time}=fields.data
  const id=req.params.id, me:string=res.locals.user.id
  const target=await prisma.appointment.findFirst({where:{id,OR:[{sellerId:me},{buyerId:me}]},select:{listingId:true}})
  if(!target)return res.status(404).json({message:'找不到预约'})
  const result=await prisma.$transaction(async tx=>{
    await lockListing(tx,target.listingId)
    const a=await tx.appointment.findUnique({where:{id},include:{delivery:true,listing:{select:{title:true,status:true}}}})
    if(!a||a.status!=='ACCEPTED'||a.listing.status!=='RESERVED'||a.delivery||a.proposalVersion!==version||
       a.sellerConfirmed||a.buyerConfirmed||(a.dispute&&!a.ruling)||+a.scheduledAt+7200000<=Date.now())return conflict
    const proposing=action==='propose', approving=action==='approve'
    if(proposing?a.proposedAt!==null:(!a.proposedAt||(action==='withdraw')!==(a.proposedBy===me)))return conflict
    const next=proposing?time:a.proposedAt
    if(!next||((proposing||approving)&&(+next<=Date.now()||+next===+a.scheduledAt)))
      return {message:'请指定不同于原预约的未来时间'}
    if((proposing||approving)&&!await canBook(tx,a.sellerId,next))return unavailable
    const label=({propose:'申请改期至 ',approve:'双方同意改期至 ',decline:'拒绝改期，保留原时间。提议时间 ',withdraw:'撤回改期，保留原时间。提议时间 '})[action]+
      next.toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',dateStyle:'medium',timeStyle:'short'})
    await tx.appointment.update({where:{id},data:{
      proposedAt:proposing?next:null,proposedBy:proposing?me:null,proposalVersion:{increment:1},
      ...(approving?{scheduledAt:next,reminded:false,returnAt:a.returnAt?new Date(+next+(+a.returnAt-+a.scheduledAt)):null}:{})
    }})
    await tx.tradeEvent.create({data:{appointmentId:id,label}})
    await notify(tx,me===a.sellerId?a.buyerId:a.sellerId,'「'+a.listing.title+'」'+label+'。请查看我的交易。',undefined,'trade',id)
    return {ok:true}
  })
  res.status('message' in result?409:200).json(result)
})

trade.post('/appointments/:id/action', async (req, res) => {
  const parsed = action.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: '无效操作' })
  const { action: intent } = parsed.data
  const id = req.params.id
  const me = res.locals.user.id
  const target = await prisma.appointment.findUnique({ where: { id }, select: { sellerId: true, buyerId: true, listingId: true } })
  if (!target || (target.sellerId !== me && target.buyerId !== me)) return res.status(404).json({ message: '找不到预约' })
  const seller = target.sellerId === me
  if (intent === 'accept' && !seller) return res.status(403).json({ message: '只有卖家能接受预约' })
  const result = await prisma.$transaction(async tx => {
    const { listingId } = target
    await lockListing(tx, listingId)
    const appt = await tx.appointment.findUnique({ where: { id }, include: { delivery:true, listing: { select: { status: true,title:true } } } })
    if (!appt) return conflict
    if(appt.dispute && !appt.ruling)return {message:'纠纷处理中，已暂停交易操作'}
    const pending = appt.status === 'PENDING' && appt.listing.status === 'AVAILABLE'
    const accepted = appt.status === 'ACCEPTED' && appt.listing.status === 'RESERVED'
    if(accepted&&!appt.dispute&&!appt.sellerConfirmed&&!appt.buyerConfirmed&&Date.now()>+appt.scheduledAt+7200000)return {message:'预约已超时，请刷新查看'}
    const waiting=appt.waitlist&&appt.status==='PENDING'&&appt.listing.status==='RESERVED'
    if (!pending && !accepted && !(waiting&&intent==='cancel')) return conflict

    if (intent === 'accept') {
      if (!pending) return conflict
      if(!await canBook(tx,appt.sellerId,appt.scheduledAt))return unavailable
      if (appt.scheduledAt.getTime() <= Date.now()) return { message: '预约时间已过，请拒绝后让买家重新预约' }
      if(await restricted(tx,me)||await restricted(tx,appt.buyerId)||await blocked(tx,me,appt.buyerId))
        return {message:'当前双方无法建立新交易'}
      await tx.listing.update({ where: { id: listingId }, data: { status: 'RESERVED' } })
      await award(tx,listingId,appt.buyerId,'book')
      await cancelOthers(tx,listingId,id)
      await tx.appointment.update({ where: { id }, data: { status: 'ACCEPTED' } })
    } else if (intent === 'cancel') {
      if (appt.buyerConfirmed||appt.sellerConfirmed)return {message:'一方已交接，若有问题请发起申诉'}
      if (appt.delivery) await closeDelivery(tx,id,'预约已取消，配送结束')
      if (accepted) await tx.listing.update({ where: { id: listingId }, data: { status: 'AVAILABLE' } })
      await tx.appointment.update({ where: { id }, data: { status: 'CANCELLED',proposedAt:null,proposedBy:null } })
      if(!waiting)await nextInLine(tx,listingId)
    } else {
      if(!accepted)return conflict
      if(!appt.delivery&&appt.meetingPlace&&(!appt.buyerAgreed||!appt.sellerAgreed||parsed.data.meetingVersion!==appt.meetingVersion))
        return {message:'交接地点需要双方确认，请刷新并核对地点'}
      if (appt.delivery) {
        if (seller || appt.delivery.status !== 'ARRIVED' || !appt.sellerConfirmed || appt.buyerConfirmed || appt.returnAt)
          return {message:'请在配送员送达后由买家确认签收'}
        const message=await check(tx,appt.delivery.id,parsed.data.code)
        if(message)return {message}
        await tx.tripMessage.deleteMany({where:{deliveryId:appt.delivery.id}})
        await tx.delivery.update({where:{appointmentId:id},data:{status:'DONE',finishedAt:new Date(),version:{increment:1}}})
        await tx.tradeEvent.create({data:{appointmentId:id,label:'买家已签收 · 校园配送完成'}})
        await notify(tx,appt.delivery.courierId!,'「'+appt.listing.title+'」买家已签收，请核对线下配送费。',undefined,'courier',appt.delivery.id)
      }
      if(appt.returnAt&&appt.sellerConfirmed&&appt.buyerConfirmed){
        if(seller?appt.returnedBySeller:appt.returnedByBuyer)return conflict
        const returned=seller?appt.returnedByBuyer:appt.returnedBySeller
        await tx.appointment.update({where:{id},data:{...(seller?{returnedBySeller:true}:{returnedByBuyer:true}),status:returned?'COMPLETED':'ACCEPTED'}})
        await tx.tradeEvent.create({data:{appointmentId:id,label:seller?'出租方确认收回':'租用方确认归还'}})
        if(returned){
          await tx.listing.update({where:{id:listingId},data:{status:'AVAILABLE'}})
          await nextInLine(tx,listingId)
        }
        await notify(tx,seller?appt.buyerId:appt.sellerId,returned?'双方已确认归还，租赁结束。':'对方已确认归还，请核实物品。',undefined,'trade',id)
        return {ok:true}
      }
      if (seller ? appt.sellerConfirmed : appt.buyerConfirmed) return conflict
      const done = !appt.returnAt&&(seller ? appt.buyerConfirmed : appt.sellerConfirmed)
      await tx.appointment.update({ where: { id }, data: {
        ...(seller ? { sellerConfirmed: true } : { buyerConfirmed: true }),
        proposedAt:null,proposedBy:null,
        status: done ? 'COMPLETED' : 'ACCEPTED',
      } })
      if (done) {
        await tx.listing.update({ where: { id: listingId }, data: { status: 'SOLD' } })
        await cancelOthers(tx,listingId,undefined,appt.buyerId)
      }
    }
    const event=intent==='accept'?'预约已接受':intent==='cancel'?'预约已取消':
      appt.buyerConfirmed||appt.sellerConfirmed?appt.returnAt?'租赁开始，到期请确认归还':'交易完成，可评价对方':'对方已确认交接'
    if(event.startsWith('交易完成'))await tx.tradeEvent.create({data:{appointmentId:id,label:event}})
    await notify(tx,seller?appt.buyerId:appt.sellerId,'「'+appt.listing.title+'」'+event+'。请查看我的交易。',undefined,appt.delivery?'delivery':'trade',id)
    return { ok: true }
  })
  res.status('message' in result ? 409 : 200).json(result)
})

trade.post('/appointments/:id/reviews', async (req, res) => {
  const parsed = review.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: '请选择 1 至 5 星，评价最多 1000 字' })
  const authorId = res.locals.user.id
  const appointmentId = req.params.id
  const appt = await prisma.appointment.findFirst({
    where: { id: appointmentId, OR: [{ buyerId: authorId }, { sellerId: authorId }] },
  })
  if (!appt) return res.status(404).json({ message: '找不到预约' })
  if (appt.status !== 'COMPLETED') return res.status(409).json({ message: '双方确认交接后才能评价' })
  const recipientId = appt.buyerId === authorId ? appt.sellerId : appt.buyerId
  const count=await prisma.$transaction(async tx=>{
    const row=await tx.review.createMany({data:[{appointmentId,authorId,recipientId,...parsed.data}],skipDuplicates:true})
    if(row.count)await notify(tx,recipientId,'收到一条 '+parsed.data.rating+' 星交易评价，请查看我的交易。',undefined,'trade',appointmentId)
    return row.count
  })
  if (!count) return res.status(409).json({ message: '你已评价过这笔交易' })
  res.status(201).json({ ok: true })
})

trade.post('/appointments/:id/dispute',async(req,res)=>{
  const photo=jpeg.optional().safeParse(req.body?.photo)
  if(!photo.success)return res.status(400).json({message:'请重新选择一张照片'})
  const reason=line(500).safeParse(req.body?.reason)
  if(!reason.success)return res.status(400).json({message:'请说明交接问题'})
  const me=res.locals.user.id,id=req.params.id
  const appt=await prisma.appointment.findFirst({where:{id,OR:[{sellerId:me},{buyerId:me}]}})
  if(!appt)return res.status(404).json({message:'找不到交易'})
  const ok=await prisma.$transaction(async tx=>{
    await lockListing(tx,appt.listingId)
    const row=await tx.appointment.updateMany({where:{id,status:'ACCEPTED',dispute:null},data:{dispute:reason.data,raisedBy:me,proposedAt:null,proposedBy:null}})
    if (row.count) {
      if(photo.data)await tx.evidence.create({data:{appointmentId:id,photo:photo.data}})
      const trip = await tx.delivery.findUnique({where:{appointmentId:id}})
      if (trip?.courierId) await notify(tx,trip.courierId,'配送单 '+trip.id.slice(-8)+' 申诉处理中，请暂停交接。',undefined,'courier',trip.id)
    }
    if(row.count)await notify(tx,me===appt.sellerId?appt.buyerId:appt.sellerId,'交易已暂停，请在我的交易查看申诉信息。',undefined,'trade',id)
    return row.count
  })
  if(!ok)return res.status(409).json(conflict)
  res.json({ok:true})
})
