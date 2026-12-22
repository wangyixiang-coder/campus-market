import { randomInt } from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'
import { prisma } from './db/prisma.js'
import type { Prisma } from './generated/prisma/client.js'
import { line,notify } from './community.js'

type Tx=Prisma.TransactionClient
export const trips=Router()
export async function issue(tx:Tx,deliveryId:string) {
  const code=String(randomInt(1000000)).padStart(6,'0')
  await tx.handoff.upsert({where:{deliveryId},create:{deliveryId,code},update:{code,attempts:0}})
}
export async function check(tx:Tx,deliveryId:string,code?:string){
  const row=await tx.handoff.findUnique({where:{deliveryId}})
  if(!row||row.attempts>=5)return '请让配送员刷新交接码'
  if(!code)return '请填写配送员出示的六位交接码'
  if(row.code!==code){
    await tx.handoff.update({where:{deliveryId},data:{attempts:{increment:1}}})
    return '交接码不正确，请当面核对'
  }
  await tx.handoff.delete({where:{deliveryId}})
}
const post=z.discriminatedUnion('action',[
  z.strictObject({action:z.literal('say'),body:line(300)}),
  z.strictObject({action:z.literal('rate'),rating:z.number().int().min(1).max(5),comment:z.string().trim().max(200).refine(x=>!x.includes('\0'))}),
  z.strictObject({action:z.literal('fee'),fee:z.string().regex(/^(0|[1-9]\d{0,2})(\.\d{1,2})?$/)}),
  z.strictObject({action:z.literal('refresh')})
])
trips.get('/:id',async(req,res)=>{
  const me=res.locals.user.id
  const trip=await prisma.delivery.findFirst({where:{id:req.params.id,status:{not:'DONE'},OR:[
    {courierId:me},{appointment:{buyerId:me}},{appointment:{sellerId:me}}
  ]},select:{courierId:true,messages:{orderBy:{id:'desc'},take:80,select:{id:true,sender:true,body:true,createdAt:true}}}})
  if(!trip?.courierId)return res.status(404).json({message:'群聊已结束'})
  res.json({messages:trip.messages.reverse()})
})
trips.post('/:id',async(req,res)=>{
  const parsed=post.safeParse(req.body)
  if(!parsed.success)return res.status(400).json({message:'请检查消息、金额或评价内容'})
  const me=res.locals.user.id,id=req.params.id,data=parsed.data
  const t=await prisma.delivery.findUnique({where:{id},select:{appointment:{select:{listingId:true}}}})
  if(!t)return res.status(404).json({message:'配送已结束'})
  const ok=await prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM listings WHERE id=${t.appointment.listingId} FOR UPDATE`
    const d=await tx.delivery.findUnique({where:{id},include:{appointment:true}})
    if(!d)return false
    const a=d.appointment,buyer=a.buyerId===me,rider=d.courierId===me
    const sender=buyer?'买家':rider?'配送员':a.sellerId===me?'卖家':''
    if(!sender)return false
    if(data.action==='rate'&&d.status==='DONE'&&buyer&&!d.rating){
      await tx.delivery.update({where:{id},data:{rating:data.rating,comment:data.comment}})
      await notify(tx,d.courierId!,'收到一条配送评价，请查看已完成订单。',undefined,'courier',id)
      return true
    }
    if(a.status!=='ACCEPTED'||(a.dispute&&!a.ruling))return false
    if(data.action==='refresh'&&rider&&['PICKUP','ARRIVED'].includes(d.status)){
      await issue(tx,id)
    }else if(data.action==='fee'&&buyer&&d.status==='OPEN'&&d.fee.lt(data.fee)){
      await tx.delivery.update({where:{id},data:{fee:data.fee,version:{increment:1}}})
      await tx.tradeEvent.create({data:{appointmentId:a.id,label:'配送费已提高至 ¥'+data.fee}})
      await notify(tx,a.sellerId,'买家已提高配送费，等待接单。',undefined,'delivery',a.id)
    }else if(data.action==='say'&&d.courierId){
      await tx.tripMessage.create({data:{deliveryId:id,senderId:me,sender,body:data.body}})
      for(const userId of [a.sellerId,a.buyerId,d.courierId])if(userId!==me){
        const rider=userId===d.courierId
        await notify(tx,userId,'配送群聊 · '+sender+' 发来新消息',undefined,rider?'courier':'delivery',rider?id:a.id)
      }
    }else return false
    return true
  })
  if(!ok)return res.status(409).json({message:'当前不能这样操作，请检查配送状态或金额'})
  res.json({ok})
})
export async function remindTrips(){
  const late=await prisma.delivery.findMany({where:{status:'OPEN',updatedAt:{lt:new Date(Date.now()-15*60000)},
    appointment:{status:'ACCEPTED',OR:[{dispute:null},{ruling:{not:null}}]}},select:{id:true,version:true,appointmentId:true,appointment:{select:{buyerId:true}}}})
  if(late.length)await prisma.notice.createMany({skipDuplicates:true,data:late.map(d=>({userId:d.appointment.buyerId,
    kind:'delivery',target:d.appointmentId,matchKey:'late:'+d.id+':'+d.version,body:'配送单已等待 15 分钟，可以加价或取消配送改为自取。'}))})
}

