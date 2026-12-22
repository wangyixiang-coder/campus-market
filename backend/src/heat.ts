import { createHash, randomUUID } from 'node:crypto'
import type { RequestHandler } from 'express'
import type { Prisma } from './generated/prisma/client.js'
import { prisma } from './db/prisma.js'

export const heatOrder: Prisma.ListingOrderByWithRelationInput[] = [
  {heat:'desc'}, {favoriteCount:'desc'}, {createdAt:'desc'}, {id:'desc'},
]
export const counters = {viewCount:true, favoriteCount:true, heat:true} as const
const guestCookie=process.env.CAMPUS_MODE==='dev'?'xyj_dev_reader':'campus_reader'
const dayMillis=86400000
export function campusDay(now=Date.now()) {
  return new Date(now+8*3600000).toISOString().slice(0,10)
}

export const recordVisit:RequestHandler = async(req,res)=>{
  const listingId=String(req.params.id)
  const userId:string|undefined=res.locals.user?.id
  const today=campusDay()
  let guest=req.cookies?.[guestCookie]
  if(!userId && (typeof guest!=='string'||!/^[a-f0-9-]{36}$/.test(guest))){
    guest=randomUUID()
    res.cookie(guestCookie,guest,{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',maxAge:dayMillis,path:'/api/community/visits'})
  }
  const viewer=createHash('sha256').update((userId?'user:'+userId:'guest:'+guest)+':'+listingId+':'+today).digest('hex')
  const stats=await prisma.$transaction(async tx=>{
    const item=await tx.listing.findFirst({where:{id:listingId,status:'AVAILABLE',seller:{banned:false}},select:{sellerId:true,price:true,...counters}})
    if(!item)return null
    if(item.sellerId===userId)return {heat:item.heat,viewCount:item.viewCount,favoriteCount:item.favoriteCount}
    const added=await tx.dailyView.createMany({data:[{listingId,viewer,day:new Date(today)}],skipDuplicates:true})
    if(userId)await tx.visit.upsert({
      where:{userId_listingId:{userId,listingId}},create:{userId,listingId,seenPrice:item.price},update:{seenPrice:item.price,seenAt:new Date(),clearedAt:null}
    })
    if(!added.count)return tx.listing.findUnique({where:{id:listingId},select:counters})
    // A view must not change the seller's edit timestamp.
    await tx.$executeRaw`UPDATE listings SET view_count=view_count+1 WHERE id=${listingId}`
    return tx.listing.findUnique({where:{id:listingId},select:counters})
  })
  if(!stats)return res.sendStatus(204)
  res.json(stats)
}

export function clearPastReaders(){
  return prisma.dailyView.deleteMany({where:{day:{lt:new Date(Date.parse(campusDay())-14*dayMillis)}}})
}

export function award(tx:Prisma.TransactionClient,listingId:string,userId:string,kind:'chat'|'share'|'book'){
  const points={chat:8,share:3,book:15}[kind]
  return tx.heatAction.createMany({data:[{listingId,userId,kind,points}],skipDuplicates:true})
}

// Personal history can be cleared. Only anonymous daily totals, active favorites and
// one action per account and listing contribute to the time windows.
export function diversify<T extends {sellerId:string;category:string}>(items:T[],prefix:T[]=[]){
  const rest=[...items],result=[...prefix]
  while(rest.length){
    const previous=result.at(-1)
    const best=rest.findIndex(i=>i.sellerId!==previous?.sellerId&&i.category!==previous?.category)
    const other=best>=0?best:rest.findIndex(i=>i.sellerId!==previous?.sellerId)
    const different=other>=0?other:rest.findIndex(i=>i.category!==previous?.category)
    result.push(...rest.splice(Math.max(different,0),1))
  }
  return result
}
export async function chart(period:string,userId?:string){
  const rows=await prisma.$queryRaw<{id:string;score:number}[]>`
    WITH clock AS (SELECT (now() AT TIME ZONE 'Asia/Shanghai')::date AS today),
    scores AS (
      SELECT listing_id AS id,day,count(*) AS points FROM daily_views,clock
      WHERE day>=today-6 GROUP BY listing_id,day
      UNION ALL SELECT listing_id,(created_at AT TIME ZONE 'Asia/Shanghai')::date,5 FROM favorites
        WHERE created_at>now()-interval '7 days'
      UNION ALL SELECT "listingId",("createdAt" AT TIME ZONE 'Asia/Shanghai')::date,points FROM "HeatAction"
        WHERE "createdAt">now()-interval '7 days'
    ), windows AS (
      SELECT id,sum(points) FILTER(WHERE day=today) AS fresh,sum(points) FILTER(WHERE day=today-1) AS prior,
        sum(points) FILTER(WHERE day>=today-(extract(isodow from today)::int-1)) AS week
      FROM scores,clock GROUP BY id
    )
    SELECT l.id, (CASE ${period}::text
      WHEN 'today' THEN coalesce(fresh,0)
      WHEN 'week' THEN coalesce(week,0)
      WHEN 'rising' THEN coalesce(fresh,0)-coalesce(prior,0)
      ELSE l.heat / (1+greatest(0,extract(epoch from now()-l.created_at))/259200)
        + 3 * greatest(0,1-greatest(0,extract(epoch from now()-l.created_at))/86400)
    END)::float8 AS score
    FROM listings l JOIN users u ON u.id=l.seller_id LEFT JOIN windows w ON w.id=l.id
    WHERE l.status='AVAILABLE' AND NOT u.banned AND l.zone IN ('SALE','GRAD','RENT','GIFT','SWAP')
    AND NOT EXISTS (SELECT 1 FROM "ContactPreference" p WHERE p."peerId"=l.seller_id AND p."userId"=${userId??''} AND p.hidden)
    AND NOT EXISTS (SELECT 1 FROM "HiddenListing" h WHERE h."listingId"=l.id AND h."userId"=${userId??''})
    ORDER BY (l.promoted AND ${period}::text='hot') DESC,score DESC,l.favorite_count DESC,l.created_at DESC,l.id DESC LIMIT 30`
  const items=await prisma.listing.findMany({where:{id:{in:rows.map(x=>x.id)},status:'AVAILABLE',seller:{banned:false}},
    select:{id:true,sellerId:true,title:true,price:true,zone:true,category:true,image:true,coverX:true,coverY:true,promoted:true,...counters}})
  return rows.flatMap(row=>{
    const i=items.find(item=>item.id===row.id)
    return i && (period==='hot'||row.score>0)?[{...i,score:Math.round(row.score*10)/10}]:[]
  })
}
