import {listingClosed} from './listingAlerts.js'
import {prisma} from './db/prisma.js'
import type {Prisma} from './generated/prisma/client.js'

export async function nextInLine(tx:Prisma.TransactionClient,listingId:string){
  const next=await tx.appointment.findFirst({where:{listingId,waitlist:true,status:'PENDING',scheduledAt:{gt:new Date()},
    buyer:{banned:false},listing:{status:'AVAILABLE'}},orderBy:[{createdAt:'asc'},{id:'asc'}],
    select:{buyerId:true,sellerId:true,listing:{select:{title:true}}}})
  if(!next)return
  const title='候补递补 · 「'+next.listing.title+'」'
  await tx.notice.createMany({data:[
    {kind:'trade',userId:next.buyerId,body:title+'已轮到你，请与卖家确认见面时间。',listingId},
    {kind:'trade',userId:next.sellerId,body:title+'已有候补买家，请前往我的交易处理。',listingId}
  ]})
}
export async function restricted(tx:Prisma.TransactionClient,userId:string){
  return await tx.appointment.count({where:{noShowId:userId,updatedAt:{gte:new Date(Date.now()-30*86400000)}}})>=3
}
export async function expireWanted(){
  await prisma.$transaction(async tx=>{
    const rows=await tx.listing.updateManyAndReturn({where:{zone:'WANTED',status:'AVAILABLE',expiresAt:{lte:new Date()}},
      data:{status:'OFFLINE'},select:{id:true,sellerId:true,title:true}})
    for(const row of rows)await listingClosed(tx,row.id)
    if(rows.length)await tx.notice.createMany({data:rows.map(i=>({userId:i.sellerId,body:'求购已到期 · 「'+i.title+'」已自动下架。'}))})
  })
}
export async function blocked(tx:Prisma.TransactionClient,one:string,two:string){
  return !!await tx.contactPreference.findFirst({where:{blocked:true,OR:[{userId:one,peerId:two},{userId:two,peerId:one}]}})
}
