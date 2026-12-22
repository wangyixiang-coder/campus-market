import {z} from 'zod'
import {prisma} from './db/prisma.js'

const clock=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
const alerts=z.strictObject({
  chat:z.boolean().default(true),drop:z.boolean().default(true),wish:z.boolean().default(true),
  trade:z.boolean().default(true),delivery:z.boolean().default(true),
  quiet:z.boolean().default(false),start:clock.default('22:00'),end:clock.default('07:00')
}).refine(x=>!x.quiet||x.start!==x.end)
export const settings=z.strictObject({
  publicProfile:z.boolean(),shareMajor:z.boolean(),shareGrade:z.boolean(),shareOnline:z.boolean(),alerts
})
export async function preferences(id:string){
  return settings.parse(await prisma.user.findUniqueOrThrow({where:{id},select:{
    publicProfile:true,shareMajor:true,shareGrade:true,shareOnline:true,alerts:true
  }}))
}
export function reminderFlags(a:z.infer<typeof alerts>,now=Date.now()){
  const t=new Date(now+8*3600000).toISOString().slice(11,16)
  const silent=a.quiet&&(a.start<a.end?t>=a.start&&t<a.end:t>=a.start||t<a.end)
  return {silent,chat:a.chat&&!silent,trade:a.trade&&!silent,delivery:a.delivery&&!silent,
    excluded:[...(!a.drop?['drop']:[]),...(!a.wish?['wish']:[]),...(!a.trade?['trade']:[]),...(!a.delivery?['delivery','courier']:[])]}
}
// This applies only to product alerts. It keeps existing follows, favorites and trade messages intact.
export function productRecipient(sellerId:string,listingId:string){
  return {
    banned:false,
    preferences:{none:{peerId:sellerId,OR:[{hidden:true},{blocked:true}]}},
    peers:{none:{userId:sellerId,blocked:true}},
    hidden:{none:{listingId}},
  }
}
export function publicIdentity<T extends {avatar:string|null;publicProfile:boolean}>(user:T){
  const {publicProfile, ...other}=user
  return {...other,avatar:publicProfile?user.avatar:null}
}
