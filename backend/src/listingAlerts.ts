import type {Prisma} from './generated/prisma/client.js'
import {productRecipient} from './preferences.js'

// One notice per recipient and actual state transition, even with multiple subscriptions.
export async function listingClosed(tx:Prisma.TransactionClient, listingId:string, excluded:string[]=[]){
  const item=await tx.listing.findUniqueOrThrow({where:{id:listingId},select:{status:true,title:true,sellerId:true}})
  const sold=item.status==='SOLD'
  if(!sold&&item.status!=='OFFLINE')return
  const {sellerId,title}=item
  const recipients=await tx.user.findMany({where:{
    ...productRecipient(sellerId,listingId),id:{notIn:[sellerId,...excluded]},
    NOT:{preferences:{some:{peerId:sellerId,muted:true}}},
    OR:[{favorites:{some:{listingId}}},{watches:{some:{listingId}}},{inquiries:{some:{listingId}}}]
  },select:{id:true}})
  if(recipients.length)await tx.notice.createMany({data:recipients.map(({id})=>({
    userId:id,listingId:sold?listingId:null,body:'「'+title+'」已'+(sold?'售出':'下架')+'，无法再预约。'
  }))})
}
