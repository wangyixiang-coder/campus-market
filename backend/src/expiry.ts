import {expireWanted,nextInLine} from './rules.js'
import {prisma} from './db/prisma.js'
import {closeDelivery} from './delivery.js'
import {notify} from './community.js'
export const grace=2*3600_000
export async function remind(now=new Date()){
  await prisma.$transaction(async tx=>{
    const due=await tx.appointment.updateManyAndReturn({
      where:{status:'ACCEPTED',delivery:null,reminded:false,scheduledAt:{gt:now,lte:new Date(+now+1800000)},
        buyerConfirmed:false,sellerConfirmed:false,OR:[{dispute:null},{ruling:{not:null}}]},
      data:{reminded:true},select:{id:true,buyerId:true,sellerId:true,scheduledAt:true,listing:{select:{title:true,location:true}}}
    })
    const data=due.flatMap(a=>[a.buyerId,a.sellerId].map(userId=>({userId,kind:'trade',target:a.id,
      body:'见面提醒 · 「'+a.listing.title+'」将于 '+a.scheduledAt.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Shanghai'})+' 在'+a.listing.location+'交接，请先联系对方确认。'
    })))
    if(data.length)await tx.notice.createMany({data})
  })
}
export async function expire(now=new Date(),onlyListing?:string){
  if(!onlyListing){
    await expireWanted()
    await prisma.visit.deleteMany({where:{clearedAt:{lt:new Date(Date.now()-10000)}}})
  }
  const due=await prisma.appointment.findMany({where:{listingId:onlyListing,OR:[
    {status:'PENDING',scheduledAt:{lte:now}},
    {status:'ACCEPTED',scheduledAt:{lte:new Date(+now-grace)},buyerConfirmed:false,sellerConfirmed:false,dispute:null},
  ]},select:{id:true,listingId:true},take:100,orderBy:{scheduledAt:'asc'}})
  for(const {id,listingId} of due)await prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM listings WHERE id=${listingId} FOR UPDATE`
    const a=await tx.appointment.findUnique({where:{id},include:{listing:{select:{title:true}}}})
    if(!a||a.buyerConfirmed||a.sellerConfirmed||a.dispute||!['PENDING','ACCEPTED'].includes(a.status))return
    if(+a.scheduledAt+(a.status==='ACCEPTED'?grace:0)>+now)return
    if(a.status==='ACCEPTED')await closeDelivery(tx,id,'预约已超时，配送结束')
    if(a.status==='ACCEPTED')await tx.listing.updateMany({where:{id:listingId,status:'RESERVED'},data:{status:'AVAILABLE'}})
    await tx.appointment.update({where:{id},data:{status:'CANCELLED',proposedAt:null,proposedBy:null}})
    await nextInLine(tx,listingId)
    await tx.tradeEvent.create({data:{appointmentId:id,label:'预约超时自动取消'}})
    for(const uid of [a.buyerId,a.sellerId])await notify(tx,uid,'「'+a.listing.title+'」已超时，预约自动取消。',undefined,'trade',id)
  })
}
