import {publicIdentity,productRecipient} from './preferences.js'
import {visualOrder,correction} from './visual.js'
import {countSearch,matchWishes} from './plus.js'
import {rateLimit} from 'express-rate-limit'
import {randomUUID} from 'node:crypto'
import { Router, type Request, type Response } from 'express'
import { z } from 'zod'
import { ListingCategory, ListingCondition, Prisma } from './generated/prisma/client.js'
import {restricted} from './rules.js'
import { award, counters, heatOrder } from './heat.js'
import { prisma } from './db/prisma.js'
import { identifyUser, requireUser } from './auth.js'

import { jpeg, money, cancelOthers } from './community.js'
import {saveGallery,savePhoto,stored} from './media.js'
const imageField=z.union([jpeg,z.string().regex(stored)])
const optional=(size:number)=>z.string().trim().max(size).refine(v=>!v.includes('\0')).optional()
const zero=(zone?:string)=>['GIFT','LOST','FOUND','SWAP'].includes(zone??'')
export const listings = Router()
const category = z.enum(ListingCategory)
const field = (max: number) => z.string().trim().min(1).max(max).refine(v => !v.includes('\0'))
const input = z.strictObject({
  semester:z.enum(['','春季','秋季']).optional(),
  purpose:z.enum(["","闲置赠送","爱心捐赠"]).optional(),
  deal:z.enum(['','可小刀','不议价','急出']).optional(),publisher:optional(90),isbn:z.string().regex(/^(?:97[89]\d{10})?$/).optional(),
  expiresAt:z.iso.datetime({offset:true}).transform(v=>new Date(v)).refine(d=>+d>Date.now()).nullable().optional(),
  title: field(100),
  description: field(2000),
  price: money,
  zone: z.enum(['SALE','GRAD','GIFT','WANTED','LOST','FOUND','SWAP','RENT']).optional(),
  major:optional(60),grade:optional(40),course:optional(80),exchange:optional(120),bundle:optional(300),
  gallery:z.array(imageField).max(4).optional(),
  coverX:z.number().int().min(0).max(100).optional(),
  coverY:z.number().int().min(0).max(100).optional(),
  location: field(120),
  category,
  condition: z.enum(ListingCondition),
  image: imageField.nullable().optional(),
})
const changes = input.partial().refine(v => Object.keys(v).length > 0)
const filters = z.strictObject({
  state:z.enum(['AVAILABLE','RESERVED','SOLD','OFFLINE']).optional(),
  track:z.literal('1').optional(),shelf:z.literal('1').optional(),exact:z.literal('1').optional(),
  semester:input.shape.semester,place:optional(120),folder:optional(24),quick:z.enum(['drops','near','donate']).optional(),
  q: z.string().trim().max(100).refine(v => !v.includes('\0')).optional(),
  category: category.optional(),
  zone:input.shape.zone,school:optional(100),campaign:z.enum(['LIVING','START','GRAD','SPORTS','TEXTBOOK','ALL']).optional(),
  feed:z.enum(['history','suggest']).optional(),
  min:money.optional(),max:money.optional(),campus:optional(80),condition:input.shape.condition.optional(),
  major:optional(60),grade:optional(40),course:optional(80),following:z.literal('1').optional(),
  sort: z.enum(['new', 'low', 'high','hot','picks','local','study','drops']).default('new'),
  page: z.coerce.number().int().min(1).max(100000).default(1),
})
const include = { seller: { select: { id: true, displayName: true, campus: true,avatar:true,publicProfile:true } } }
const galleryCount=(item:{gallery:string[];image:string|null})=>item.image?item.gallery.length+1:0
const listingCard=<T extends {gallery:string[];image:string|null;seller:{avatar:string|null;publicProfile:boolean}}>({gallery,...i}:T)=>({
  ...i,seller:publicIdentity(i.seller),imageCount:galleryCount({image:i.image,gallery})
})
async function seenPrices<T extends object>(userId:string|undefined,items:T[]){
  if(!userId||!items.length)return items
  const visits=await prisma.visit.findMany({where:{userId,clearedAt:null,listingId:{in:items.map(i=>(i as {id:string}).id)}},select:{listingId:true,seenPrice:true}})
  const prices=new Map(visits.map(v=>[v.listingId,v.seenPrice]))
  return items.map(i=>({...i,viewed:prices.has((i as {id:string}).id),seenPrice:prices.get((i as {id:string}).id)}))
}
const pageSize = 12
const invalid = (res: Response) => res.status(400).json({ message: '请检查商品信息，请核对专区、金额和图片。' })
const missing = (res: Response) => res.status(404).json({ message: '商品不存在或已下架' })

export function visibleSeller(userId?:string){
  return {banned:false,...(userId?{peers:{none:{userId,hidden:true}}}:{})}
}
// Expand familiar campus terms only in the public catalog. An exact search stays literal.
const names=[
  ['自行车','单车','脚踏车'],['移动电源','充电宝'],['耳机','耳麦'],['课本','教材','教科书'],
  ['高数','高等数学'],['线代','线性代数'],['四级','CET4'],['六级','CET6'],['U盘','优盘'],
  ['笔记本电脑','笔电'],['台灯','阅读灯'],['风扇','电扇']
]
function alternatives(q:string){
  const terms=new Set<string>()
  const normalized=q.normalize('NFKC').toLowerCase().replace(/建盘|耳几|蓝芽|自形车|羽毛球怕|冲电宝/g,
    word=>({建盘:'键盘',耳几:'耳机',蓝芽:'蓝牙',自形车:'自行车',羽毛球怕:'羽毛球拍',冲电宝:'充电宝'}[word]??word))
  if(/[\\%_]/.test(normalized))return []
  if(normalized!==q.toLowerCase())terms.add(normalized)
  for(const group of names){
    const from=group.find(word=>normalized.includes(word.toLowerCase()))
    if(from)for(const word of group)if(from!==word)terms.add(normalized.replace(from.toLowerCase(),word))
  }
  return [...terms].slice(0,5)
}
function listingScope(query:z.infer<typeof filters>,path:string,userId?:string,home?:string){
  const {q,category}=query
  const where: Prisma.ListingWhereInput = path.startsWith('/mine')
    ? { sellerId: userId } : { status: 'AVAILABLE' }
  if (path.startsWith('/favorites')) where.favorites = { some: { userId } }
  const {zone,feed,quick,place,folder}=query
  if(userId&&path==='/'&&(feed!=='history'||query.shelf))where.hiddenBy={none:{userId}}
  if(place)where.location={startsWith:place.replace(/[\\%_]/g,'\\$&')}
  if(path.startsWith('/favorites')&&folder)where.favorites={some:{userId,folder}}
  if(quick==='drops'){where.previousPrice={not:null};where.zone={in:['SALE','GRAD','RENT']}}
  if(quick==='donate'){where.zone='GIFT';where.purpose='爱心捐赠'}
  const {min,max,campus,condition,major,grade,course,following}=query
  if(!path.startsWith('/mine'))where.seller={...visibleSeller(path==='/'?userId:undefined),...(campus?{campus:{contains:campus}}:{}),...(following?{fans:{some:{userId}}}:{})}
  else if(campus)where.seller={campus:{contains:campus}}
  if(query.school)where.seller={...where.seller as Prisma.UserWhereInput,verification:'VERIFIED',school:{contains:query.school}}
  if(quick==='near'){
    where.seller={...where.seller as Prisma.UserWhereInput,campus:home}
  }
  const topic=query.campaign
  if(topic&&topic!=='ALL')where.AND=[topic==='GRAD'?{zone:'GRAD'}:
    {category:{in:topic==='START'?['TEXTBOOK','ELECTRONICS','LIVING']:[topic]},zone:{in:['SALE','GRAD','GIFT']}}]
  if(condition)where.condition=condition
  if(min||max)where.price={gte:min,lte:max}
  if(query.semester)where.semester=query.semester
  if(major)where.major={contains:major,mode:'insensitive'}
  if(grade)where.grade={contains:grade}
  if(course)where.course={contains:course,mode:'insensitive'}
  if(zone)where.zone=zone
  if (category) where.category = category
  if (q) {
    const contains = q.replace(/[\\%_]/g, '\\$&')
    const match = { contains, mode: 'insensitive' as const }
    where.OR = [{isbn:match},{publisher:match},{ title: match }, { description: match }, { location: match },{course:match},{major:match},{bundle:match},{exchange:match}]
  }
  if(query.sort==='study'&&!query.feed)where.category='TEXTBOOK'
  return where
}

async function browse(req: Request, res: Response) {
  const parsed = filters.safeParse(req.query)
  if (!parsed.success) return res.status(400).json({ message: '请检查搜索条件' })
  const {q,sort,page,feed,quick,min,max,following}=parsed.data
  const userId: string | undefined = res.locals.user?.id
  if(min&&max&&Number(min)>Number(max))return res.status(400).json({message:'最低价不能超过最高价'})
  if((following||quick==='near')&&!userId)return res.status(401).json({message:'请先登录'})
  const {state}=parsed.data
  if((state&&(req.path!=='/mine'||feed||sort==='local'||sort==='study'))||
     (sort==='drops'&&(req.path!=='/favorites'||feed)))return res.status(400).json({message:'该筛选条件不适用于当前列表'})
  const where=listingScope(parsed.data,req.path,userId,res.locals.user?.campus)
  let corrected:string|undefined
  if(q&&!/[\\%_]/.test(q)&&req.path==='/'&&!feed&&!parsed.data.exact&&q.length>=2&&q.length<=48&&!await prisma.listing.findFirst({where,select:{id:true}})){
    const variants=alternatives(q)
    if(variants.length){
      const found=await prisma.listing.findFirst({where:{...where,OR:variants.flatMap(term=>[{title:{contains:term,mode:'insensitive' as const}},{course:{contains:term,mode:'insensitive' as const}}])},
        select:{title:true,course:true},orderBy:[{heat:'desc'},{id:'asc'}]})
      if(found)corrected=variants.find(term=>[found.title,found.course].some(v=>v?.toLowerCase().includes(term.toLowerCase())))
    }
    if(!corrected&&q.length>=3&&q.length<=24){
      const available=await prisma.listing.findMany({where:{...where,OR:undefined},select:{title:true},orderBy:{heat:'desc'},take:3000})
      corrected=correction(q,available.map(i=>i.title))
    }
    if(corrected)where.OR=listingScope({...parsed.data,q:corrected},req.path,userId,res.locals.user?.campus).OR
  }
  async function related(total:number){
    if(total||!q||page!==1||req.path!=='/'||feed)return
    const words=[...new Set(q.match(/[a-z0-9]{2,}|[\u4e00-\u9fff]{2,}/gi)?.flatMap(w=>/^[a-z0-9]/i.test(w)?[w]:Array.from({length:w.length-1},(_,i)=>w.slice(i,i+2))))].slice(0,8)
    if(!words.length&&!where.category)return
    const query={...where,OR:undefined}
    const select={id:true,title:true,price:true,zone:true}
    const nearby=words.length?await prisma.listing.findMany({where:{...query,OR:words.map(contains=>({title:{contains,mode:'insensitive'}}))},select,orderBy:heatOrder,take:3}):[]
    return nearby.length||!where.category?nearby:prisma.listing.findMany({where:query,select,orderBy:heatOrder,take:3})
  }
  async function record(total:number){
    if(q&&parsed.data?.track&&page===1&&req.path==='/')await countSearch(corrected||q,total,userId)
  }
  const orderBy: Prisma.ListingOrderByWithRelationInput[] = sort==='hot' ? [...heatOrder] : [{ createdAt: 'desc' }, { id: 'desc' }]
  if(quick==='drops'&&sort==='new')orderBy.unshift({updatedAt:'desc'})
  if(sort==='picks')orderBy.unshift({featured:'desc'},{favoriteCount:'desc'})
  else if (sort === 'low'||sort==='high') orderBy.unshift({ price: sort === 'low' ? 'asc' : 'desc' })
  if(!feed && (sort==='local'||sort==='study'||sort==='drops')){
    if(!userId)return res.status(401).json({message:'请先登录'})
    const u=res.locals.user
    const local:Prisma.ListingWhereInput={seller:{campus:u.campus,...(u.verification==='VERIFIED'&&u.school?{school:u.school,verification:'VERIFIED'}:{})}}
    const bands:Prisma.ListingWhereInput[]=[]
    if(sort==='study'){
      where.category='TEXTBOOK'
      const preference={...(u.studyMajor?{major:u.studyMajor}:{}),...(u.studyGrade?{grade:u.studyGrade}:{}),...(u.semester?{semester:u.semester}:{})}
      if(u.semester){
        if(u.studyCourse)bands.push({...preference,course:u.studyCourse})
        bands.push(preference)
      }
      for(const [field,value] of [['course',u.studyCourse],['semester',u.semester],['major',u.studyMajor],['grade',u.studyGrade]] as const){
        if(value)bands.push({[field]:{equals:value,mode:'insensitive'}})
      }
    }
    if(sort==='drops'){
      bands.push({zone:{in:['SALE','GRAD','RENT']},previousPrice:{not:null,gt:prisma.listing.fields.price}})
      orderBy.unshift({updatedAt:'desc'})
    }else{
      bands.push(local)
      if(u.school&&u.verification==='VERIFIED')bands.push({seller:{school:u.school,verification:'VERIFIED'}})
    }
    const total=await prisma.listing.count({where})
    let skip=(page-1)*pageSize
    const items:object[]=[]
    // Disjoint priority groups keep the ranking stable across page boundaries.
    for(let i=0;i<=bands.length&&items.length<pageSize;i++){
      const query:Prisma.ListingWhereInput={AND:[where,bands[i]??{}],NOT:bands.slice(0,i)}
      if(skip){
        const size=await prisma.listing.count({where:query})
        if(size<=skip){skip-=size;continue}
      }
      const rows=await prisma.listing.findMany({where:query,orderBy,skip,take:pageSize-items.length,
        include:{...include,favorites:{where:{userId},select:{listingId:true}}}})
      items.push(...rows.map(({favorites,...row})=>({...listingCard(row),priorityBand:i,favorite:!!favorites.length})))
      skip=0
    }
    await record(total)
    return res.json({total,items:await seenPrices(userId,items),page,pageSize,corrected,related:await related(total)})
  }
  if(feed){
    if(!userId)return res.status(401).json({message:'请先登录'})
    where.sellerId={not:userId}
    const profile={listing:{select:{category:true}}}
    const [recent,saved,intent]=await prisma.$transaction([
      prisma.visit.findMany({where:{userId,clearedAt:null},orderBy:{seenAt:'desc'},take:100,select:{listingId:true,...profile}}),
      prisma.favorite.findMany({where:{userId},orderBy:{createdAt:'desc'},take:50,select:profile}),
      prisma.heatAction.findMany({where:{userId},orderBy:{createdAt:'desc'},take:50,select:{...profile,kind:true}}),
    ])
    const scores=new Map<string,number>()
    for(const r of recent.slice(0,30))scores.set(r.listing.category,(scores.get(r.listing.category)??0)+1)
    for(const r of saved)scores.set(r.listing.category,(scores.get(r.listing.category)??0)+3)
    for(const r of intent)scores.set(r.listing.category,(scores.get(r.listing.category)??0)+(r.kind==='book'?6:r.kind==='chat'?4:2))
    const ids=recent.map(r=>r.listingId)
    if(feed==='history')where.id={in:ids}
    const total=await prisma.listing.count({where})
    const offset=(page-1)*pageSize
    const reasons=new Map<string,string>()
    const order:string[]=[]
    if(feed==='history'){
      const visible=await prisma.listing.findMany({where,select:{id:true}})
      const valid=new Set(visible.map(i=>i.id))
      order.push(...ids.filter(id=>valid.has(id)).slice(offset,offset+pageSize))
    }else{
      const u=res.locals.user
      const terms=await prisma.interest.findMany({where:{userId,usedAt:{gt:new Date(Date.now()-30*86400000)}},orderBy:{usedAt:'desc'},take:20})
      const candidates=await prisma.listing.findMany({where,orderBy,select:{id:true,title:true,category:true,major:true,seller:{select:{campus:true}}}})
      const hidden=await prisma.hiddenListing.findMany({where:{userId},select:profile})
      const penalty=new Map<string,number>()
      for(const h of hidden)penalty.set(h.listing.category,(penalty.get(h.listing.category)??0)+6)
      const ranked=candidates.map(i=>{
        const why:string[]=[]
        let score=Math.min(18,scores.get(i.category)??0)
        if(terms.some(t=>i.title.toLowerCase().includes(t.term.toLowerCase()))){score+=12;why.push('近期搜过')}
        if(u.studyMajor&&i.major===u.studyMajor){score+=9;why.push('同专业')}
        if(saved.some(s=>s.listing.category===i.category))why.push('收藏过同类')
        else if(recent.some(s=>s.listing.category===i.category))why.push('浏览过同类')
        else if(score&&scores.has(i.category))why.push('互动过同类')
        if(i.seller.campus===u.campus){score+=4;why.push('同校区')}
        if(ids.includes(i.id))score-=2
        score-=Math.min(30,penalty.get(i.category)??0)
        reasons.set(i.id,why.slice(0,2).join(' · ')||'探索新分类')
        return {id:i.id,score}
      }).sort((a,b)=>b.score-a.score)
      order.push(...ranked.slice(offset,offset+pageSize).map(i=>i.id))
    }
    const items=await prisma.listing.findMany({where:{...where,id:{in:order}},
      include:{...include,favorites:{where:{userId},select:{listingId:true}}}})
    items.sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id))
    await record(total)
    return res.json({total,page,pageSize,items:await seenPrices(userId,items.map(({favorites,...i})=>({...listingCard(i),reason:reasons.get(i.id),favorite:!!favorites.length})))})
  }
  // Count every status under the same search criteria, before pagination.
  const mine=req.path==='/mine'
  const countByState=()=>prisma.listing.groupBy({by:['status'],where,_count:{_all:true}})
  const [counts, items] = await prisma.$transaction([
    mine ? countByState() : prisma.listing.count({where}),
    prisma.listing.findMany({
      where:state?{...where,status:state}:where, orderBy, take: pageSize, skip: (page - 1) * pageSize,
      include: { ...include, favorites: userId ? { where: { userId }, select: { listingId: true } } : false },
    }),
  ])
  const states=typeof counts==='number'?undefined:Object.fromEntries(counts.map(row=>[row.status,row._count._all]))
  const total=typeof counts==='number'?counts:counts.reduce((n,row)=>n+(!state||state===row.status?row._count._all:0),0)
  await record(total)
  res.json({ total, states, corrected, related:await related(total), items: await seenPrices(userId,items.map(({ favorites, ...item }) =>
    ({ ...listingCard(item), favorite: !!favorites?.length }))), page, pageSize })
}
// Alerts reuse the browse constraints without pagination or typo correction.
const watchFilters=filters.omit({state:true,track:true,shelf:true,exact:true,folder:true,feed:true,page:true,sort:true})
  .refine(c=>Object.values(c).some(Boolean)&&!(c.min&&c.max&&Number(c.min)>Number(c.max)))
const alertFields={id:true,criteria:true,name:true} as const
listings.get('/alerts',requireUser,async(_req,res)=>{
  res.json(await prisma.filterAlert.findMany({where:{userId:res.locals.user.id},select:alertFields,orderBy:{createdAt:'desc'}}))
})
listings.post('/alerts',requireUser,async(req,res)=>{
  const parsed=z.strictObject({name:field(80),criteria:watchFilters}).safeParse(req.body)
  if(!parsed.success)return res.status(400).json({message:'请至少选择一个有效筛选条件'})
  const userId:string=res.locals.user.id
  const {criteria,name}=parsed.data
  const saved=await prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM users WHERE id=${userId} FOR UPDATE`
    const existing=await tx.filterAlert.findFirst({where:{userId,criteria:{equals:criteria}},select:alertFields})
    if(existing)return existing
    if(await tx.filterAlert.count({where:{userId}})>=20)return null
    return tx.filterAlert.create({data:{userId,criteria,name},select:alertFields})
  })
  if(!saved)return res.status(409).json({message:'最多保留 20 条提醒，请先关闭不再使用的提醒'})
  res.json(saved)
})
listings.delete('/alerts/:id',requireUser,async(req,res)=>{
  await prisma.filterAlert.deleteMany({where:{userId:res.locals.user.id,id:String(req.params.id)}})
  res.sendStatus(204)
})
async function matchFilters(tx:Prisma.TransactionClient,item:{id:string;title:string;sellerId:string;category:ListingCategory;condition:ListingCondition;zone:string;price:Prisma.Decimal}){
  const alerts=await tx.filterAlert.findMany({where:{userId:{not:item.sellerId},user:productRecipient(item.sellerId,item.id)},select:{name:true,criteria:true,userId:true,user:{select:{campus:true}}}})
  const matched=new Map<string,string>()
  const checks=new Map<string,boolean>()
  for(const a of alerts){
    if(matched.has(a.userId))continue
    const c=watchFilters.safeParse(a.criteria).data
    if(!c||c.category&&c.category!==item.category||c.condition&&c.condition!==item.condition||c.zone&&c.zone!==item.zone||
      c.min&&item.price.lt(c.min)||c.max&&item.price.gt(c.max))continue
    // Visibility was checked above. Reuse one lookup per distinct matching scope.
    const scope=listingScope({...c,sort:'new',page:1},'/',c.following?a.userId:undefined,a.user.campus)
    const key=JSON.stringify(scope)
    if(!checks.has(key))checks.set(key,!!await tx.listing.findFirst({where:{...scope,id:item.id},select:{id:true}}))
    if(checks.get(key))matched.set(a.userId,a.name)
  }
  if(matched.size)await tx.notice.createMany({data:[...matched].map(([userId,name])=>({userId,kind:'wish',listingId:item.id,
    body:'筛选提醒 · '+name+' 匹配到「'+item.title+'」',matchKey:'filter:'+userId+':'+item.id})),skipDuplicates:true})
}
listings.get('/', identifyUser, browse)
listings.post('/visual',identifyUser,rateLimit({windowMs:60000,limit:12}),async(req,res)=>{
  const input=jpeg.safeParse(req.body?.photo)
  if(!input.success)return invalid(res)
  const where={...(res.locals.user?{hiddenBy:{none:{userId:res.locals.user.id}}}:{}),status:'AVAILABLE' as const,seller:visibleSeller(res.locals.user?.id),zone:{in:['SALE','GRAD','GIFT','SWAP','RENT']},image:{not:null}}
  const ids=await visualOrder(input.data,await prisma.listing.findMany({where,select:{id:true,image:true}}))
  if(!ids)return invalid(res)
  const userId=res.locals.user?.id
  const rows=await prisma.listing.findMany({where:{...where,id:{in:ids}},include:{...include,favorites:userId?{where:{userId},select:{listingId:true}}:false}})
  const items=rows.sort((a,b)=>ids.indexOf(a.id)-ids.indexOf(b.id)).map(({favorites,...row})=>({...listingCard(row),favorite:!!favorites?.length}))
  res.json({total:items.length,items:await seenPrices(userId,items),page:1,pageSize})
})
listings.get('/mine', requireUser, browse)
listings.get('/metrics',requireUser,async(_req,res)=>{
  const rows=await prisma.listing.findMany({where:{sellerId:res.locals.user.id},orderBy:{createdAt:'desc'},
    select:{id:true,title:true,viewCount:true,favoriteCount:true,_count:{select:{
      conversations:{where:{messages:{some:{withdrawn:false,senderId:{not:res.locals.user.id}}}}},appointments:true
    }}}})
  res.json(rows.map(({_count,...row})=>({...row,chats:_count.conversations,bookings:_count.appointments})))
})
listings.get('/hidden',requireUser,async(_req,res)=>{
  const rows=await prisma.hiddenListing.findMany({where:{userId:res.locals.user.id},select:{
    listingId:true,listing:{select:{title:true,status:true}}}})
  res.json(rows.map(({listingId,listing})=>({id:listingId,title:listing.status==='AVAILABLE'?listing.title:'暂不可见的商品'})))
})
listings.put('/:id/hidden',requireUser,async(req,res)=>{
  const userId=res.locals.user.id,listingId=String(req.params.id)
  if(typeof req.body?.hidden!=='boolean')return invalid(res)
  if(req.body.hidden){
    const item=await prisma.listing.findFirst({where:{id:listingId,status:'AVAILABLE',sellerId:{not:userId},seller:{banned:false}},select:{id:true}})
    if(!item)return missing(res)
    await prisma.hiddenListing.createMany({data:[{userId,listingId}],skipDuplicates:true})
  }else await prisma.hiddenListing.deleteMany({where:{userId,listingId}})
  res.sendStatus(204)
})
listings.get('/favorites', requireUser, browse)
listings.get('/suggestions',identifyUser,async(req,res)=>{
  const q=field(100).safeParse(req.query.q)
  if(!q.success)return res.json({titles:[]})
  const contains=q.data.replace(/[\\%_]/g,'\\$&')
  const rows=await prisma.listing.findMany({where:{...(res.locals.user?{hiddenBy:{none:{userId:res.locals.user.id}}}:{}),status:'AVAILABLE',seller:visibleSeller(res.locals.user?.id),title:{contains,mode:'insensitive'}},
    select:{id:true,title:true,category:true,image:true,price:true,zone:true,coverX:true,coverY:true},orderBy:{createdAt:'desc'},take:24})
  const items=rows.filter((r,i)=>rows.findIndex(v=>v.title===r.title)===i).slice(0,5)
  res.json({titles:items.map(r=>r.title),items})
})
const localBooks:Record<string,{title:string;publisher:string}>={
  '9787111213826':{title:'Java 编程思想（第4版）',publisher:'机械工业出版社'},
  '9787111407010':{title:'算法导论（原书第3版）',publisher:'机械工业出版社'},
  '9780131103627':{title:'The C Programming Language',publisher:'Prentice Hall'}
}
listings.get('/book/:isbn',requireUser,async(req,res)=>{
  const isbn=String(req.params.isbn)
  if(!/^97[89]\d{10}$/.test(isbn)||[...isbn].reduce((n,c,i)=>n+Number(c)*(i%2?3:1),0)%10)return invalid(res)
  if(localBooks[isbn])return res.json(localBooks[isbn])
  try{
    const response=await fetch('https://openlibrary.org/isbn/'+isbn+'.json',{signal:AbortSignal.timeout(4500)})
    if(response.ok){
      const row=await response.json()
      if(typeof row?.title==='string')return res.json({title:row.title.slice(0,100),publisher:String(row.publishers?.[0]??'').slice(0,90)})
    }
  }catch{}
  res.json({title:'',publisher:''})
})
listings.get('/reference',async(req,res)=>{
  const cat=category.safeParse(req.query.category)
  if(!cat.success)return invalid(res)
  const rows=await prisma.listing.findMany({where:{category:cat.data,status:'AVAILABLE',seller:{banned:false},
    zone:{in:['SALE','GRAD']},id:{not:typeof req.query.exclude==='string'?req.query.exclude:undefined}},
    select:{price:true},orderBy:{createdAt:'desc'},take:100})
  const p=rows.map(r=>Number(r.price)).sort((a,b)=>a-b)
  const mid=Math.floor(p.length/2)
  const sold=await prisma.appointment.findMany({where:{status:'COMPLETED',agreedPrice:{not:null},listing:{category:cat.data,zone:{in:['SALE','GRAD']},status:'SOLD'}},select:{agreedPrice:true},orderBy:{updatedAt:'desc'},take:100})
  const prices=sold.map(r=>Number(r.agreedPrice)).sort((a,b)=>a-b)
  const n=prices.length,soldMedian=n>=5?(prices[Math.floor(n/2)]+prices[Math.floor((n-1)/2)])/2:null
  res.json({sold:n,soldMedian,n:p.length,low:p[0],high:p.at(-1),median:p.length?(p[mid]+p[Math.floor((p.length-1)/2)])/2:null})
})
listings.get('/similar/:id',identifyUser,async(req,res)=>{
  const source=await prisma.listing.findFirst({where:{id:String(req.params.id),status:{in:['AVAILABLE','SOLD']},seller:{banned:false}},select:{category:true}})
  const items=source?await prisma.listing.findMany({where:{...(res.locals.user?{hiddenBy:{none:{userId:res.locals.user.id}}}:{}),status:'AVAILABLE',seller:visibleSeller(res.locals.user?.id),category:source.category,id:{not:String(req.params.id)},...(res.locals.user?{sellerId:{not:res.locals.user.id}}:{}),
    zone:{in:['SALE','GRAD','GIFT','RENT','SWAP']}},select:{id:true,title:true,price:true,zone:true},orderBy:heatOrder,take:4}):[]
  res.json({items})
})
listings.post('/:id/share',requireUser,async(req,res)=>{
  const userId=res.locals.user.id
  const item=await prisma.listing.findFirst({where:{id:String(req.params.id),status:'AVAILABLE',seller:{banned:false}}})
  if(!item)return missing(res)
  if(item.sellerId!==userId)await award(prisma,item.id,userId,'share')
  res.json(await prisma.listing.findUnique({where:{id:item.id},select:counters}))
})
export function warnings(item:{title:string,description:string}){
  const content=item.title+' '+item.description
  return [/先款|先转账|付定金|垫付|保证金|扫码付款|站外支付|刷单/.test(content)?'涉及预付或站外付款，请核对交易信息':'',
    /代考|替考|出售证件|代写论文|考试答案|校园卡出售/.test(content)?'存在可疑服务或证件交易，请谨慎核实并举报':''].filter(Boolean)
}
listings.get('/places',identifyUser,async(_req,res)=>{
  const userId=res.locals.user?.id
  const where:Prisma.ListingWhereInput={status:'AVAILABLE',seller:visibleSeller(userId),...(userId?{hiddenBy:{none:{userId}}}:{}),OR:['浮山校区','金家岭校区','松山校区'].map(startsWith=>({location:{startsWith}}))}
  const [rows,priced]=await Promise.all([
    prisma.listing.groupBy({by:['location'],where,_count:true}),
    prisma.listing.groupBy({by:['location'],where:{...where,zone:{in:['SALE','GRAD','GIFT']}},_min:{price:true}})
  ])
  const minimum=new Map(priced.map(r=>[r.location,r._min.price]))
  res.json(rows.map(r=>({location:r.location,count:r._count,minimum:minimum.get(r.location)??null})))
})
// An already-open detail may outlive an available listing. Never return private listing fields here.
listings.get('/:id/availability',identifyUser,async(req,res)=>{
  const item=await prisma.listing.findFirst({
    where:{id:String(req.params.id),moderated:false,seller:visibleSeller(res.locals.user?.id),status:{in:['AVAILABLE','RESERVED','SOLD']}},
    select:{status:true},
  })
  res.set('Cache-Control','no-store').json({status:item?.status??'OFFLINE'})
})
listings.get('/:id', identifyUser, async (req, res) => {
  const item = await prisma.listing.findUnique({ where: { id: req.params.id as string }, include })
  if (!item || (await prisma.user.findUnique({where:{id:item.sellerId},select:{banned:true}}))?.banned || (item.status !== 'AVAILABLE' && item.sellerId !== res.locals.user?.id)) return missing(res)
  const userId = res.locals.user?.id
  const [favorite, feedback] = await Promise.all([
    userId && prisma.favorite.findUnique({ where: { userId_listingId: { userId, listingId: item.id } } }),
    prisma.review.aggregate({ where: { recipientId: item.sellerId }, _avg: { rating: true }, _count: true }),
  ])
  const following=userId&&await prisma.follow.findUnique({where:{userId_sellerId:{userId,sellerId:item.sellerId}}})
  const chat=userId && await prisma.conversation.findUnique({where:{listingId_guestId:{listingId:item.id,guestId:userId}},select:{price:true}})
  const agreedPrice=chat?.price && chat.price.lt(item.price)?chat.price:null
  const prices=await prisma.pricePoint.findMany({where:{listingId:item.id},orderBy:{id:'asc'},select:{price:true,createdAt:true}})
  const risk=warnings(item)
  if(['SALE','GRAD'].includes(item.zone)){
    const peers=await prisma.listing.findMany({where:{id:{not:item.id},category:item.category,status:'AVAILABLE',zone:'SALE',seller:{banned:false}},select:{price:true},take:100,orderBy:{createdAt:'desc'}})
    const sorted=peers.map(p=>Number(p.price)).sort((a,b)=>a-b)
    if(sorted.length>=5&&Number(item.price)<sorted[Math.floor(sorted.length/2)]*.2)risk.push('价格低于近期同类在售商品中位数的两成，请先验货再付款')
  }
  const watching=!!userId&&!!await prisma.relistWatch.findUnique({where:{userId_listingId:{userId,listingId:item.id}}})
  const contact=userId?await prisma.contactPreference.findUnique({where:{userId_peerId:{userId,peerId:item.sellerId}},select:{hidden:true,blocked:true}}):null
  const {tradeSlots}=await prisma.user.findUniqueOrThrow({where:{id:item.sellerId},select:{tradeSlots:true}})
  const [detail]=await seenPrices(userId,[item])
  res.json({ item: { ...detail,seller:publicIdentity(item.seller),contact,tradeSlots,watching,prices,risk,following:!!following, agreedPrice,targetPrice:favorite?.targetPrice, favorite: !!favorite, rating: feedback._avg.rating, reviewCount: feedback._count } })
})

async function matchWanted(tx:Prisma.TransactionClient,item:{id:string;zone:string;sellerId:string;category:ListingCategory;title:string;price:Prisma.Decimal;bundle:string;condition:ListingCondition}){
  await matchFilters(tx,item)
  if(!['SALE','GRAD','GIFT','RENT','SWAP'].includes(item.zone))return
  const recipient=productRecipient(item.sellerId,item.id)
  const subscriptions=await tx.keyword.findMany({where:{userId:{not:item.sellerId},user:recipient}})
  const recipients=new Set(subscriptions.filter(s=>item.title.toLowerCase().includes(s.term)).map(s=>s.userId))
  if(recipients.size)await tx.notice.createMany({data:[...recipients].map(userId=>({
    userId,listingId:item.id,matchKey:'keyword:'+userId+':'+item.id,body:'关键词订阅 · 「'+item.title+'」已上架'
  })),skipDuplicates:true})
  if(!['SALE','GRAD','GIFT'].includes(item.zone))return
  await matchWishes(tx,item)
  const wants=await tx.listing.findMany({where:{zone:'WANTED',OR:[{expiresAt:null},{expiresAt:{gt:new Date()}}],category:item.category,status:'AVAILABLE',sellerId:{not:item.sellerId},
    price:{gte:item.price},seller:recipient},select:{sellerId:true,title:true}})
  const normalize=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/^(求购|求收|想买|出手|出售|闲置|出)\s*/,'').replace(/[\s，。！、·]/g,'')
  const title=normalize(item.title),bundle=normalize(item.bundle)
  const data=wants.filter(w=>{
    const key=normalize(w.title)
    return key.length>0&&(title.includes(key)||bundle.includes(key)||(title.length>=2&&key.includes(title)))
  }).map(w=>({userId:w.sellerId,listingId:item.id,matchKey:w.sellerId+':'+item.id,
    body:'求购匹配 · 你求购的「'+w.title+'」有新商品「'+item.title+'」，标价 ¥'+item.price}))
  if(data.length)await tx.notice.createMany({data,skipDuplicates:true})
}

const parts=z.array(z.strictObject({title:field(100),price:money.refine(p=>Number(p)>0)})).min(2).max(12)
const createInput=input.extend({parts:parts.optional()})
listings.post('/', requireUser, async (req, res) => {
  const seller = await prisma.user.findUniqueOrThrow({
    where: { id: res.locals.user.id }, select: { publishingPaused: true },
  })
  if (seller.publishingPaused) return res.status(403).json({ message: '管理员已暂停此账号发布新商品' })
  const fields = createInput.safeParse(req.body)
  if (!fields.success || zero(fields.data.zone) !== (Number(fields.data.price)===0) || (fields.data.gallery?.length && !fields.data.image)) return invalid(res)
  const {parts,...data}=fields.data
  if(parts&&(data.zone!=='GRAD'||new Set(parts.map(p=>p.title.toLowerCase())).size!==parts.length))return invalid(res)
  if(data.purpose&&data.zone!=='GIFT')return invalid(res)
  if(data.expiresAt&&data.zone!=='WANTED')return invalid(res)
  if(data.zone==='SWAP'&&!data.exchange)return res.status(400).json({message:'请写明想交换的物品'})
  if([data.image,...data.gallery??[]].some(v=>v&&stored.test(v)))return invalid(res)
  const item=await prisma.$transaction(async tx=>{
    const sellerId:string=res.locals.user.id
    await tx.$queryRaw`SELECT id FROM users WHERE id=${sellerId} FOR UPDATE`
    if(!await tx.user.findFirst({where:{id:sellerId,banned:false,publishingPaused:false}}))return '账号状态已变更，请刷新'
    if(await restricted(tx,sellerId))return '近 30 天有三次核实爽约，暂时无法发布'
    const items=parts||[{title:data.title,price:data.price}]
    for(const part of items){
      const duplicate=await tx.listing.count({where:{sellerId,zone:data.zone??'SALE',description:data.description,title:{equals:part.title,mode:'insensitive'},
        createdAt:{gte:new Date(Date.now()-86400000)}}})
      if(duplicate>=2)return '24 小时内相同商品已发布两次，请编辑已有商品'
    }
    if(data.image)data.image=await savePhoto(data.image,tx)
    if(data.gallery)data.gallery=await saveGallery(data.gallery,tx)
    const packId=parts?randomUUID():null
    const rows=[]
    for(const part of items){
      const row=await tx.listing.create({data:{...data,...part,bundle:parts?'':data.bundle,packId,sellerId},include})
      await matchWanted(tx,row)
      rows.push(row)
    }
    const row=rows[0]
    const fans=await tx.follow.findMany({where:{sellerId:row.sellerId,user:productRecipient(row.sellerId,row.id)},select:{userId:true}})
    if(fans.length)await tx.notice.createMany({data:fans.map(({userId})=>({userId,listingId:row.id,body:row.seller.displayName+(parts?' 发布了 '+rows.length+' 件毕业季单品':' 发布了「'+row.title+'」')}))})
    return row
  })
  if(typeof item==='string')return res.status(409).json({message:item})
  res.status(201).json({ item })
})

listings.post('/:id/watch',requireUser,async(req,res)=>{
  const userId:string=res.locals.user.id, listingId=String(req.params.id)
  if(typeof req.body?.enabled!=='boolean')return invalid(res)
  if(req.body.enabled){
    const item=await prisma.listing.findFirst({where:{id:listingId,sellerId:{not:userId},seller:{banned:false},moderated:false,status:{in:['AVAILABLE','OFFLINE','RESERVED']}}})
    if(!item)return missing(res)
    await prisma.relistWatch.createMany({data:[{userId,listingId}],skipDuplicates:true})
  }else await prisma.relistWatch.deleteMany({where:{userId,listingId}})
  res.sendStatus(204)
})
async function relisted(tx:Prisma.TransactionClient,id:string,title:string,sellerId:string){
  const watchers=await tx.relistWatch.findMany({where:{listingId:id,user:productRecipient(sellerId,id)},select:{userId:true}})
  const favorites=new Set((await tx.favorite.findMany({where:{listingId:id},select:{userId:true}})).map(f=>f.userId))
  const data=watchers.filter(w=>!favorites.has(w.userId)).map(({userId})=>({userId,listingId:id,body:'上架提醒 · 「'+title+'」已恢复在售'}))
  if(data.length)await tx.notice.createMany({data})
}
async function update(req: Request, res: Response, offline: boolean, relisting=false) {
  const id = req.params.id as string
  const sellerId = res.locals.user.id as string
  if(relisting&&await restricted(prisma,sellerId))return res.status(409).json({message:'近 30 天有三次核实爽约，暂时无法重新上架'})
  const fields = changes.safeParse(req.body)
  if (!offline && !fields.success) return invalid(res)
  // Match owner and state in the write itself, even when a second tab changed the item.
  const item = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM listings WHERE id=${id} FOR UPDATE`
    const old=await tx.listing.findUnique({where:{id},select:{price:true,zone:true,exchange:true,image:true,gallery:true,sellerId:true}})
    if(!offline&&old?.sellerId===sellerId){
      const next=fields.data!
      if(next.purpose&&old.zone!=='GIFT')return 'invalid' as const
      if(next.expiresAt&&old.zone!=='WANTED')return 'invalid' as const
      if(old.zone==='SWAP'&&!(next.exchange??old.exchange))return 'invalid' as const
      const valid=[old.image,...old.gallery]
      if([next.image,...next.gallery??[]].some(v=>v&&stored.test(v)&&!valid.includes(v)))return 'invalid' as const
      if(next.image)next.image=await savePhoto(next.image,tx)
      if(next.gallery)next.gallery=await saveGallery(next.gallery,tx)
      if((next.zone && next.zone!==old.zone) || zero(old.zone)!==(Number(next.price??old.price)===0) ||
        ((next.gallery??old.gallery).length && !(next.image===undefined?old.image:next.image)))return 'invalid' as const
    }
    const [updated] = await tx.listing.updateManyAndReturn({
      where: { id, sellerId,...(relisting?{status:'OFFLINE' as const,moderated:false,seller:{publishingPaused:false,banned:false}}:{status:'AVAILABLE' as const}) },
      data: offline ? { status: 'OFFLINE' } : {...fields.data!,confirmedAt:new Date(),staleNoticeAt:null,...(relisting?{status:"AVAILABLE" as const}:{}),reviewed:false,promoted:false,
        ...(old&&fields.data?.price&&!old.price.eq(fields.data.price)?{previousPrice:old.price.gt(fields.data.price)?old.price:null}:{})},
      include,
    })
    if(updated && !offline)await matchWanted(tx,updated)
    if(updated && relisting)await relisted(tx,id,updated.title,sellerId)
    if(updated && relisting && old && !updated.price.lt(old.price)){
      const watchers=await tx.favorite.findMany({where:{listingId:id,user:productRecipient(sellerId,id)},select:{userId:true}})
      if(watchers.length)await tx.notice.createMany({data:watchers.map(({userId})=>({userId,listingId:id,body:'收藏重新上架 · 「'+updated.title+'」已恢复在售'}))})
    }
    if(updated && offline) await cancelOthers(tx,id)
    if(updated && old && updated.price.lt(old.price)){
      await tx.chatMessage.updateMany({where:{conversation:{listingId:id},decision:'PENDING',offer:{gte:updated.price}},data:{decision:'EXPIRED'}})
      await tx.conversation.updateMany({where:{listingId:id,price:{gte:updated.price}},data:{price:null}})
      if(updated.zone!=='WANTED'){
        // The listing lock serializes price changes and target edits. Notify once per crossing.
        const watchers=await tx.favorite.findMany({where:{listingId:id,user:productRecipient(sellerId,id),
          OR:[{targetPrice:null},{targetPrice:{gte:updated.price,lt:old.price}}]},select:{userId:true,targetPrice:true}})
        if(watchers.length)await tx.notice.createMany({data:watchers.map(({userId,targetPrice})=>({
          userId,kind:'drop',listingId:id,body:targetPrice
            ? '收藏到价 · 「'+updated.title+'」现价 ¥'+updated.price+'，已达到期望价 ¥'+targetPrice
            : '收藏降价 · 「'+updated.title+'」从 ¥'+old.price+' 降至 ¥'+updated.price
        }))})
      }
    }
    return updated
  })
  if(item==='invalid')return invalid(res)
  if (item) return res.json({ item })
  const current = await prisma.listing.findUnique({ where: { id }, select: { sellerId: true } })
  if (!current) return missing(res)
  if (current.sellerId !== sellerId) return res.status(403).json({ message: '只有发布者可以管理商品' })
  res.status(409).json({ message: '该商品已不在售，请刷新查看' })
}
listings.post('/:id/revise',requireUser,(req,res)=>update(req,res,false,true))
listings.patch('/:id', requireUser, (req, res) => update(req, res, false))
listings.post('/:id/offline', requireUser, (req, res) => update(req, res, true))
listings.post('/:id/relist',requireUser,async(req,res)=>{
  if(await restricted(prisma,res.locals.user.id))return res.status(409).json({message:'近 30 天有三次核实爽约，暂时无法重新上架'})
  const result=await prisma.$transaction(async tx=>{
    const result=await tx.listing.updateMany({
    where:{id:req.params.id as string,sellerId:res.locals.user.id,status:'OFFLINE',moderated:false,seller:{publishingPaused:false,banned:false}},
    data:{status:'AVAILABLE',confirmedAt:new Date(),staleNoticeAt:null,expiresAt:null,reviewed:false,promoted:false},
  })
    if(result.count){
      const row=await tx.listing.findUniqueOrThrow({where:{id:req.params.id as string},include:{favorites:{where:{user:productRecipient(res.locals.user.id,req.params.id as string)}}}})
      await relisted(tx,row.id,row.title,row.sellerId)
      if(row.favorites.length)await tx.notice.createMany({data:row.favorites.map(f=>({userId:f.userId,listingId:row.id,body:'收藏重新上架 · 「'+row.title+'」已恢复在售'}))})
      await matchWanted(tx,row)
    }
    return result
  })
  if(!result.count)return res.status(409).json({message:'仅能重新上架自行下架的商品，请确认发布权限'})
  res.json({ok:true})
})
