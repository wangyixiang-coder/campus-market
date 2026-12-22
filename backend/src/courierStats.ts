import {prisma} from './db/prisma.js'
export async function courierStats(userId:string){
  const rows=await prisma.delivery.findMany({where:{courierId:userId,status:'DONE'},select:{pickupAt:true,rating:true,appointment:{select:{scheduledAt:true}}}})
  const timed=rows.filter(r=>r.pickupAt),rated=rows.filter(r=>r.rating)
  const punctual=timed.length?Math.round(100*timed.filter(r=>+r.pickupAt!<=+r.appointment.scheduledAt+600000).length/timed.length):null
  const positive=rated.length?Math.round(100*rated.filter(r=>r.rating!>=4).length/rated.length):null
  const score=rated.length&&timed.length?Math.round((punctual!+positive!)/2):null
  return {count:rows.length,punctual,positive,score,reviews:rated.length,excellent:rated.length>=5&&(score??0)>=90}
}
