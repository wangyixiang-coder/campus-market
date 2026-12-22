import {Router} from 'express'
import {z} from 'zod'
import {prisma} from './db/prisma.js'
import {ListingCondition,type Prisma} from './generated/prisma/client.js'
import {requireUser} from './auth.js'
import {line,money} from './community.js'
import {productRecipient} from './preferences.js'
import {campusDay} from './heat.js'

export const plus=Router(), control=Router()
const settings=()=>prisma.marketSettings.findUniqueOrThrow({where:{id:1}})
const config=z.object({
  slideCount:z.number().int().min(0).max(6),slides:z.array(line(100)).max(6),
  entries:z.array(z.enum(['','suggest','WANTED','GRAD','GIFT','books','FOUND','SWAP','RENT','history'])).max(10),
  activity:z.string().trim().max(150),announcement:z.string().trim().max(500),version:line(32),
  maintenance:z.boolean(),reason:z.string().trim().max(160),recovery:z.iso.datetime().nullable()
})
control.get('/settings',async(_req,res)=>{
  const choices=await prisma.listing.findMany({where:{status:'AVAILABLE',seller:{banned:false},zone:{in:['SALE','GRAD','RENT','GIFT','SWAP']}},select:{id:true,title:true},orderBy:{createdAt:'desc'}})
  res.json({settings:await settings(),choices})
})
control.post('/settings',async(req,res)=>{
  const form=config.safeParse(req.body)
  if(!form.success)return res.status(400).json({message:'请核对运营设置'})
  const data=form.data
  if(data.maintenance&&(!data.reason||!data.recovery||Date.parse(data.recovery)<=Date.now()))
    return res.status(400).json({message:'开启维护需要说明原因和预计恢复时间'})
  if(new Set(data.entries).size!==data.entries.length||new Set(data.slides).size!==data.slides.length)
    return res.status(400).json({message:'入口或商品重复'})
  await prisma.marketSettings.update({where:{id:1},data})
  res.sendStatus(204)
})
control.get('/metrics',async(_req,res)=>{
  const [stats,goods,duration,top]=await Promise.all([
    prisma.searchStats.aggregate({_sum:{searches:true,misses:true}}),
    prisma.listing.groupBy({by:['status'],where:{zone:{in:['SALE','GRAD']}},_count:true}),
    prisma.$queryRaw<{hours:number|null}[]>`SELECT avg(extract(epoch FROM (sold.finished-l.created_at))/3600)::float8 AS hours
      FROM listings l JOIN (SELECT a.listing_id,min(coalesce(e."createdAt",a.updated_at)) AS finished
        FROM appointments a LEFT JOIN "TradeEvent" e ON e."appointmentId"=a.id AND e.label IN ('交易完成，可评价对方','买家已签收 · 校园配送完成')
        WHERE a.status='COMPLETED' GROUP BY a.listing_id) sold ON sold.listing_id=l.id
      WHERE l.zone IN ('SALE','GRAD') AND l.status='SOLD'`,
    prisma.listing.groupBy({by:['category'],where:{zone:{in:['SALE','GRAD']}},_sum:{viewCount:true},_count:true,orderBy:{_sum:{viewCount:'desc'}}})
  ])
  res.json({...stats._sum,total:goods.reduce((s,g)=>s+g._count,0),sold:goods.find(g=>g.status==='SOLD')?._count??0,hours:duration[0].hours,top})
})
plus.use(requireUser)
const wish=z.strictObject({name:line(60),budget:money,condition:z.enum(ListingCondition).nullable(),campus:z.string().trim().max(80)})
plus.get('/wishes',async(_req,res)=>res.json(await prisma.wish.findMany({where:{userId:res.locals.user.id},orderBy:{id:'desc'}})))
plus.post('/wishes',async(req,res)=>{
  const f=wish.safeParse(req.body)
  if(!f.success)return res.status(400).json({message:'请填写商品名和最高预算'})
  const userId=res.locals.user.id as string
  const ok=await prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM users WHERE id=${userId} FOR UPDATE`
    if(await tx.wish.count({where:{userId}})>=30||await tx.wish.findFirst({where:{userId,...f.data}}))return false
    const w=await tx.wish.create({data:{...f.data,userId}})
    const rows=await tx.listing.findMany({where:{sellerId:{not:userId},hiddenBy:{none:{userId}},
      seller:{banned:false,peers:{none:{userId,OR:[{hidden:true},{blocked:true}]}},preferences:{none:{peerId:userId,blocked:true}},...(w.campus?{campus:w.campus}:{})},status:'AVAILABLE',
      condition:w.condition??undefined,price:{lte:w.budget},zone:{in:['SALE','GRAD','GIFT']},
      title:{contains:w.name.replace(/[\\%_]/g,'\\$&'),mode:'insensitive'}},orderBy:{createdAt:'desc'},take:5,select:{id:true,title:true}})
    if(rows.length)await tx.notice.createMany({data:rows.map(i=>wishNotice(w,i)),skipDuplicates:true})
    return true
  })
  if(!ok)return res.status(409).json({message:'心愿已存在或已达到 30 条上限'})
  res.sendStatus(204)
})
plus.post('/wishes/:id/remove',async(req,res)=>{
  await prisma.wish.deleteMany({where:{id:req.params.id,userId:res.locals.user.id}})
  res.sendStatus(204)
})
function wishNotice(w:{id:string;userId:string},item:{id:string;title:string}){
  return {kind:'wish',userId:w.userId,listingId:item.id,matchKey:'wish:'+w.id+':'+item.id,body:'心愿匹配 · 「'+item.title+'」符合你的预算和偏好'}
}
export async function matchWishes(tx:Prisma.TransactionClient,item:{id:string;title:string;sellerId:string;condition:ListingCondition;price:Prisma.Decimal}){
  const {campus}=await tx.user.findUniqueOrThrow({where:{id:item.sellerId},select:{campus:true}})
  const wishes=await tx.wish.findMany({where:{userId:{not:item.sellerId},user:productRecipient(item.sellerId,item.id),budget:{gte:item.price},
    OR:[{condition:null},{condition:item.condition}],campus:{in:['',campus]}}})
  const data=wishes.filter(w=>item.title.toLowerCase().includes(w.name.toLowerCase())).map(w=>wishNotice(w,item))
  if(data.length)await tx.notice.createMany({data,skipDuplicates:true})
}

const slot=z.string().regex(/^[0-6] (?:[01]\d|2[0-3]):[0-5]\d-(?:[01]\d|2[0-3]):[0-5]\d$/).refine(s=>s.slice(2,7)<s.slice(8))
plus.get('/slots',async(_req,res)=>res.json((await prisma.user.findUniqueOrThrow({where:{id:res.locals.user.id},select:{tradeSlots:true}})).tradeSlots))
plus.post('/slots',async(req,res)=>{
  const f=z.array(slot).max(28).safeParse(req.body?.slots)
  if(!f.success)return res.status(400).json({message:'请检查时段，同一天结束时间应晚于开始时间，最多 28 段'})
  await prisma.user.update({where:{id:res.locals.user.id},data:{tradeSlots:[...new Set(f.data)].sort()}})
  res.sendStatus(204)
})
export async function canBook(tx:Prisma.TransactionClient,id:string,when:Date){
  const {tradeSlots}=await tx.user.findUniqueOrThrow({where:{id},select:{tradeSlots:true}})
  const local=new Date(+when+28800000),hhmm=local.toISOString().slice(11,16)
  return !tradeSlots.length||tradeSlots.some(s=>+s[0]===local.getUTCDay()&&s.slice(2,7)<=hhmm&&s.slice(8)>hhmm)
}
plus.post('/confirm/:id',async(req,res)=>{
  const r=await prisma.listing.updateMany({where:{id:req.params.id,sellerId:res.locals.user.id,status:'AVAILABLE',zone:{in:['SALE','GRAD']}},data:{confirmedAt:new Date(),staleNoticeAt:null}})
  if(!r.count)return res.status(409).json({message:'商品状态已变化'})
  res.sendStatus(204)
})
plus.post('/clear-search',async(_req,res)=>{
  await prisma.interest.deleteMany({where:{userId:res.locals.user.id}})
  res.sendStatus(204)
})
export async function countSearch(term:string,hits:number,userId?:string){
  const day=new Date(campusDay()),misses=hits?0:1
  await prisma.searchStats.upsert({where:{day},create:{day,misses},update:{searches:{increment:1},misses:{increment:misses}}})
  if(userId&&hits&&/^[\p{Script=Han}A-Za-z0-9 ]{2,40}$/u.test(term)&&!/[0-9]{5}/.test(term)){
    await prisma.interest.upsert({where:{userId_term:{userId,term}},create:{userId,term},update:{usedAt:new Date()}})
  }
}
