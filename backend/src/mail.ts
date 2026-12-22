import {Router} from 'express'
import {randomBytes,createHash} from 'node:crypto'
import {createTransport} from 'nodemailer'
import {rateLimit} from 'express-rate-limit'
import {argon2id,hash} from 'argon2'
import {z} from 'zod'
import {prisma} from './db/prisma.js'
import {identifyUser} from './auth.js'
// Only enable a student-only subdomain after the school confirms its audience.
export function studentAddress(email:string){
  const domain=process.env.QDU_STUDENT_DOMAIN?.toLowerCase().trim()
  return !!domain&&/^[a-z0-9-]+(\.[a-z0-9-]+)*\.qdu\.edu\.cn$/.test(domain)&&email.toLowerCase().split('@')[1]===domain
}
export const configured=()=>!!(process.env.SMTP_HOST&&process.env.SMTP_FROM&&(!process.env.SMTP_USER||process.env.SMTP_PASS))
export function smtp(){
  const {SMTP_HOST,SMTP_PORT,SMTP_USER,SMTP_PASS}=process.env
  const port=Number(SMTP_PORT||465)
  return createTransport({host:SMTP_HOST,port,secure:port===465,requireTLS:true,
    connectionTimeout:7500,greetingTimeout:7500,socketTimeout:10000,auth:SMTP_USER?{user:SMTP_USER,pass:SMTP_PASS}:undefined})
}
export const mail=Router()
mail.get('/status',(_req,res)=>res.json({configured:configured()}))
mail.use(identifyUser,rateLimit({windowMs:600000,limit:15}))
const query=z.object({email:z.email().max(254).toLowerCase(),purpose:z.enum(['reset','verify'])})
const digest=(s:string)=>createHash('sha256').update(s).digest('hex')
export const testMailbox=new Map<string,string>()
mail.post('/code',async(req,res)=>{
  const data=query.safeParse(req.body)
  if(!data.success)return res.status(400).json({message:'请检查邮箱'})
  const {email,purpose}=data.data
  if(purpose==='verify'&&email!==res.locals.user?.email)return res.sendStatus(403)
  const test=process.env.NODE_ENV==='test'&&process.env.MAIL_TEST==='1'
  const {SMTP_FROM}=process.env
  if(!test&&!configured())return res.status(503).json({message:'尚未配置发信邮箱，请联系管理员。'})
  const account=await prisma.user.findUnique({where:{email}})
  if(account?.passwordHash&&!account.banned){
    const code=randomBytes(8).toString('hex')
    const userId=account.id
    const data={digest:digest(code),expiresAt:new Date(Date.now()+600000),retries:0}
    const send=await prisma.$transaction(async tx=>{
      await tx.$queryRaw`SELECT id FROM users WHERE id=${userId} FOR UPDATE`
      const where={userId_purpose:{userId,purpose}}
      const prev=await tx.mailCode.findUnique({where})
      if(prev&&+prev.expiresAt>Date.now()+540000)return false
      await tx.mailCode.upsert({where,create:{userId,purpose,...data},update:data})
      return true
    })
    if(send){
      if(test)testMailbox.set(email,code)
      else try{
        const transport=smtp()
        await transport.sendMail({from:SMTP_FROM,to:email,subject:purpose==='reset'?'校易集 · 重置密码':'校易集 · 验证邮箱',
          text:'你的验证码为 '+code+'，10 分钟有效。请勿告诉他人。'})
      }catch{
        await prisma.mailCode.deleteMany({where:{userId,purpose,digest:data.digest}})
        return res.status(503).json({message:'发信服务异常，请稍后再试'})
      }
    }
  }
  res.sendStatus(204)
})
mail.post('/confirm',async(req,res)=>{
  const fields=query.extend({code:z.string().trim().toLowerCase().regex(/^[0-9a-f]{16}$/),password:z.string().min(8).max(128).optional()}).safeParse(req.body)
  if(!fields.success)return res.status(400).json({message:'请检查验证码或新密码'})
  const {email,purpose,code,password}=fields.data
  if(purpose==='verify'&&email!==res.locals.user?.email)return res.sendStatus(403)
  if(purpose==='reset'&&!password)return res.sendStatus(400)
  const ok=await prisma.$transaction(async tx=>{
    const user=await tx.user.findUnique({where:{email,banned:false}})
    if(!user)return false
    const userId=user.id
    await tx.$queryRaw`SELECT id FROM users WHERE id=${userId} FOR UPDATE`
    const valid={userId,purpose,retries:{lt:5},expiresAt:{gt:new Date()}}
    const removed=await tx.mailCode.deleteMany({where:{...valid,digest:digest(code)}})
    if(!removed.count){await tx.mailCode.updateMany({where:valid,data:{retries:{increment:1}}});return false}
    if(studentAddress(email)&&['NONE','PENDING'].includes(user.verification)&&['浮山校区','金家岭校区','松山校区'].includes(user.campus)){
      await tx.user.updateMany({where:{id:userId,email,campus:user.campus,verification:user.verification},
        data:{verification:'VERIFIED',school:'青岛大学',checkNote:'学生邮箱验证通过'}})
    }
    if(purpose==='reset'){
      await tx.user.update({where:{id:userId},data:{passwordHash:await hash(password!,{type:argon2id}),emailVerified:true}})
      await tx.session.deleteMany({where:{userId}})
    }else await tx.user.update({where:{id:userId},data:{emailVerified:true}})
    return true
  })
  if(!ok)return res.status(400).json({message:'验证码错误或已过期'})
  res.sendStatus(204)
})
