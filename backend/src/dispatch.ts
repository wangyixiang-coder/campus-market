import { Router } from 'express'
import { prisma } from './db/prisma.js'
import { courierStats } from './courierStats.js'
import { notify } from './community.js'
import { z } from 'zod'
export const dispatch=Router()
dispatch.get('/',async(_req,res)=>{
  const [jobs,couriers]=await Promise.all([
    prisma.delivery.findMany({where:{status:{not:'DONE'}},select:{id:true,status:true,campus:true,updatedAt:true,fee:true,appointment:{select:{scheduledAt:true,listing:{select:{title:true}},dispute:true,ruling:true}},courier:{select:{user:{select:{displayName:true}}}}},orderBy:{updatedAt:'asc'}}),
    prisma.courier.findMany({where:{status:'APPROVED'},select:{userId:true,user:{select:{displayName:true}}}})
  ])
  const ranking=await Promise.all(couriers.map(async c=>({id:c.userId,name:c.user.displayName,...await courierStats(c.userId)})))
  res.json({ranking:ranking.sort((a,b)=>b.count-a.count||(b.score??0)-(a.score??0)),jobs:jobs.map(({appointment:a,courier,...d})=>({
    ...d,title:a.listing.title,name:courier?.user.displayName,alert:a.dispute&&!a.ruling?'申诉暂停':
    d.status==='OPEN'&&Date.now()-+d.updatedAt>900000?'等待接单超时':
    ['CLAIMED','PICKUP'].includes(d.status)&&Date.now()-+a.scheduledAt>600000?'取件延迟':
    ['TRANSIT','ARRIVED'].includes(d.status)&&Date.now()-+d.updatedAt>3600000?'交接延迟':''
  }))})
})
dispatch.post('/:id',async(req,res)=>{
  const d=await prisma.delivery.findFirst({where:{id:req.params.id,status:{not:'DONE'}},include:{appointment:true}})
  if(!d)return res.status(409).json({message:'订单已结束'})
  const a=d.appointment
  await prisma.$transaction(async tx=>{
    for(const uid of [a.buyerId,a.sellerId,d.courierId])if(uid)await notify(tx,uid,'管理员提醒 · 请核对配送进度，有异常请及时联系交易方。',undefined,uid===d.courierId?'courier':'delivery',uid===d.courierId?d.id:a.id)
  })
  res.json({ok:true})
})
export const scope=z.enum(['ALL','REVIEW','DELIVERY'])
