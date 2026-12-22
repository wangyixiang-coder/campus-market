import {listingClosed} from './listingAlerts.js'
import { createHash, randomBytes } from 'node:crypto'
import { Router, type Request, type RequestHandler, type Response } from 'express'
import { rateLimit } from 'express-rate-limit'
import cookieParser from 'cookie-parser'
import { argon2id, hash, verify } from 'argon2'
import { z } from 'zod'
import { prisma } from './db/prisma.js'
import { Prisma } from './generated/prisma/client.js'

import {savePhoto,stored} from './media.js'
const publicUser = {semester:true,adminScope:true,emailVerified:true, id: true, displayName: true, campus: true, email: true, role: true,
  studyMajor:true,studyGrade:true,studyCourse:true,bio:true, avatar:true, verification:true, school:true, checkNote:true } as const
const login = z.strictObject({
  email: z.string().trim().max(254).toLowerCase().pipe(z.email()),
  password: z.string().min(8).max(128),
})
const registration = login.extend({
  displayName: z.string().trim().min(1).max(40),
  campus: z.string().trim().min(1).max(80),
})
const cookieName = process.env.CAMPUS_COOKIE||'campus_session'
const cookieOptions = {
  httpOnly: true, sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production', path: '/',
}
const lifetime = 7 * 24 * 60 * 60 * 1000
const digest = (token: string) => createHash('sha256').update(token).digest('hex')
function currentToken(req: Request) {
  const value = req.cookies?.[cookieName]
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value) ? digest(value) : undefined
}

function newSession(req:Request) {
  const token = randomBytes(32).toString('hex')
  const data = {device:(req.get('user-agent')||'未知设备').slice(0,200), tokenHash: digest(token), expiresAt: new Date(Date.now() + lifetime) }
  return { data, setCookie: (res: Response) => res.cookie(cookieName, token, { ...cookieOptions, maxAge: lifetime }) }
}

async function identify(req: Request, res: Response) {
  const tokenHash = currentToken(req)
  const session = tokenHash && await prisma.session.findUnique({
    where: { tokenHash,user:{banned:false} }, select: { expiresAt: true, user: { select: publicUser } },
  })
  if (!session || session.expiresAt.getTime() <= Date.now()) {
    if (tokenHash) res.clearCookie(cookieName, cookieOptions)
    return
  }
  await prisma.$executeRaw`UPDATE users SET "activeAt"=now() WHERE id=${session.user.id}
    AND ("activeAt" IS NULL OR "activeAt"<now()-interval '5 minutes')`
  res.locals.user = session.user
  res.locals.tokenHash = tokenHash
}

export const identifyUser: RequestHandler = async (req, res, next) => {
  await identify(req, res)
  next()
}

export const requireUser: RequestHandler = async (req, res, next) => {
  await identify(req, res)
  if (!res.locals.user) {
    res.status(401).json({ message: '请先登录' })
    return
  }
  next()
}

export const requireAdmin: RequestHandler = (_req, res, next) => {
  if (res.locals.user?.role !== 'ADMIN') {
    res.status(403).json({ message: '需要管理员权限' })
    return
  }
  next()
}

const limit = rateLimit({
  windowMs: 15 * 60_000, limit: 20, standardHeaders: true, legacyHeaders: false,
  message: { message: '尝试次数过多，请稍后再试' },
})
export const auth = Router()
auth.use(cookieParser())
auth.use((req, res, next) => {
  res.set('Cache-Control', 'no-store')
  if (!['GET','HEAD','OPTIONS'].includes(req.method)) {
    const origin = req.get('origin')
    if ((origin && origin !== req.protocol + '://' + req.get('host')) || ((req.method === 'POST' || req.method === 'PATCH') && !req.is('application/json'))) {
      res.status(403).json({ message: '请从本站提交请求' })
      return
    }
  }
  next()
})

auth.use(async(req,res,next)=>{
  const site=await prisma.marketSettings.findUniqueOrThrow({where:{id:1}})
  res.locals.site=site
  const {version,announcement,maintenance,reason,recovery}=site
  if(req.path==='/site'&&req.method==='GET')return res.json({version,announcement,maintenance,reason,recovery})
  if(!maintenance||['/auth/login','/auth/logout','/auth/me'].includes(req.path))return next()
  await identify(req,res)
  if(res.locals.user?.role==='ADMIN'&&res.locals.user.adminScope==='ALL')return next()
  return res.status(503).json({message:'维护中 · '+reason,recovery})
})
auth.post('/auth/register', limit, async (req, res) => {
  const parsed = registration.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ message: '请填写昵称、校区、有效邮箱及 8 至 128 位密码' })
    return
  }
  const { password, ...profile } = parsed.data
  const passwordHash = await hash(password, { type: argon2id })
  const session = newSession(req)
  try {
    const user = await prisma.user.create({
      data: { ...profile, passwordHash, role: 'STUDENT',logins:{create:{device:session.data.device,kind:'注册登录'}}, sessions: { create: session.data } },
      select: publicUser,
    })
    session.setCookie(res).status(201).json({ user })
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) throw error
    res.status(409).json({ message: '该邮箱已注册，请直接登录' })
  }
})

auth.post('/auth/login', limit, async (req, res) => {
  const parsed = login.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ message: '请输入有效邮箱及 8 至 128 位密码' })
    return
  }
  const { email, password } = parsed.data
  const account = await prisma.user.findUnique({
    where: { email }, select: { ...publicUser,banned:true, passwordHash: true },
  })
  const valid = account?.passwordHash
    ? await verify(account.passwordHash, password)
    : await hash(password, { type: argon2id }).then(() => false)
  if (!account || !valid) {
    if(account?.passwordHash&&!account.banned){
      const userId=account.id
      await prisma.$transaction(async tx=>{
        await tx.$queryRaw`SELECT id FROM users WHERE id=${userId} FOR UPDATE`
        await tx.loginRecord.create({data:{userId,device:newSession(req).data.device,kind:'登录失败'}})
        const failures=await tx.loginRecord.count({where:{userId,kind:'登录失败',createdAt:{gte:new Date(Date.now()-600000)}}})
        if(failures===3)await tx.notice.create({data:{userId,body:'安全提醒 · 10 分钟内多次登录失败，请查看登录历史，若非本人操作请及时修改密码。'}})
      })
    }
    res.status(401).json({ message: '邮箱或密码错误，请重新输入' })
    return
  }
  if(account.banned)return res.status(403).json({message:'账号已被管理员停用'})
  if(res.locals.site.maintenance&&(account.role!=='ADMIN'||account.adminScope!=='ALL'))return res.status(503).json({message:'维护中 · '+res.locals.site.reason})
  const { passwordHash,banned, ...user } = account
  const session = newSession(req)
  const created=await prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM users WHERE id=${user.id} FOR UPDATE`
    if(!await tx.user.findFirst({where:{id:user.id,passwordHash,banned:false}}))return false
    await tx.session.deleteMany({where:{expiresAt:{lte:new Date()}}})
    const known=await tx.loginRecord.count({where:{userId:user.id,device:session.data.device,kind:{not:'登录失败'},createdAt:{gte:new Date(Date.now()-90*86400000)}}})
    await tx.loginRecord.create({data:{userId:user.id,device:session.data.device,kind:known?'正常登录':'新设备登录'}})
    if(!known)await tx.notice.create({data:{userId:user.id,body:'安全提醒 · 新设备登录，若非本人操作，请在个人中心修改密码。'}})
    await tx.session.create({data:{...session.data,userId:user.id}})
    return true
  })
  if(!created)return res.status(401).json({message:'账号状态已变更，请重试'})
  session.setCookie(res).json({ user })
})

auth.patch('/auth/profile',requireUser,async(req,res)=>{
  const {jpeg,line}=await import('./community.js')
  const preference=(max:number)=>z.string().trim().max(max).refine(v=>!v.includes('\0')).optional()
  const fields=z.strictObject({semester:z.enum(['','春季','秋季']).optional(),studyMajor:preference(60),studyGrade:preference(40),studyCourse:preference(80),displayName:line(40),campus:line(80),bio:z.string().trim().max(180).refine(v=>!v.includes('\0')),avatar:z.union([jpeg,z.string().regex(stored)]).nullable()}).safeParse(req.body)
  if(!fields.success)return res.status(400).json({message:'请检查个人资料或头像'})
  const me=res.locals.user
  if(fields.data.avatar&&fields.data.avatar!==me.avatar){
    if(stored.test(fields.data.avatar))return res.status(400).json({message:'请上传新头像'})
    fields.data.avatar=await savePhoto(fields.data.avatar)
  }
  const user=await prisma.user.update({where:{id:me.id},select:publicUser,data:{
    ...fields.data,...(me.campus!==fields.data.campus?{verification:'NONE',school:null,checkNote:null}:{})
  }})
  res.json({user})
})
auth.post('/auth/password',requireUser,limit,async(req,res)=>{
  const fields=z.strictObject({current:login.shape.password,password:login.shape.password}).safeParse(req.body)
  if(!fields.success||fields.data.current===fields.data.password)return res.status(400).json({message:'请输入不同的新密码，长度为 8 至 128 位'})
  const id=res.locals.user.id
  const account=await prisma.user.findUniqueOrThrow({where:{id}})
  if(!account.passwordHash||!await verify(account.passwordHash,fields.data.current))
    return res.status(400).json({message:'当前密码不正确'})
  const passwordHash=await hash(fields.data.password,{type:argon2id})
  const session=newSession(req)
  const changed=await prisma.$transaction(async tx=>{
    const row=await tx.user.updateMany({where:{id,passwordHash:account.passwordHash},data:{passwordHash}})
    if(!row.count)return false
    await tx.mailCode.deleteMany({where:{userId:id}})
    await tx.session.deleteMany({where:{userId:id}})
    await tx.session.create({data:{userId:id,...session.data}})
    return true
  })
  if(!changed)return res.status(409).json({message:'密码已变更，请重新登录'})
  session.setCookie(res).sendStatus(204)
})
auth.get('/auth/history',requireUser,async(_req,res)=>{
  res.json(await prisma.loginRecord.findMany({where:{userId:res.locals.user.id},select:{device:true,kind:true,createdAt:true},orderBy:{id:'desc'},take:30}))
})
auth.post('/auth/close',requireUser,limit,async(req,res)=>{
  const id:string=res.locals.user.id
  const form=z.strictObject({password:login.shape.password,confirm:z.literal('确认注销')}).safeParse(req.body)
  const user=await prisma.user.findUniqueOrThrow({where:{id}})
  if(!form.success||!user.passwordHash||!await verify(user.passwordHash,form.data.password))return res.status(400).json({message:'请核对当前密码并输入确认注销'})
  const result=await prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM users WHERE id=${id} FOR UPDATE`
    const current=await tx.user.findFirst({where:{id,passwordHash:user.passwordHash,role:'STUDENT',banned:false}})
    if(!current)return '管理员需先移交权限，账号状态改变后请重新登录'
    await tx.$queryRaw`SELECT id FROM listings WHERE seller_id=${id} ORDER BY id FOR UPDATE`
    if(await tx.appointment.count({where:{OR:[{sellerId:id},{buyerId:id}],status:{in:['PENDING','ACCEPTED']}}})||
       await tx.delivery.count({where:{courierId:id,status:{not:'DONE'}}}))return '请先结束待处理的预约、交易或配送'
    await tx.user.update({where:{id},data:{displayName:'已注销用户',email:null,emailVerified:false,passwordHash:null,avatar:null,
      campus:'',school:null,verification:'NONE',checkNote:null,bio:'',studyMajor:'',studyGrade:'',studyCourse:'',semester:'',
      activeAt:null,presentAt:null,banned:true,publishingPaused:true,closedAt:new Date()}})
    const retired=await tx.listing.updateManyAndReturn({where:{sellerId:id,status:'AVAILABLE'},data:{status:'OFFLINE'},select:{id:true}})
    for(const row of retired)await listingClosed(tx,row.id)
    await tx.courier.updateMany({where:{userId:id},data:{status:'PAUSED',statement:'',note:''}})
    const where={userId:id}
    await tx.mailCode.deleteMany({where})
    await tx.loginRecord.deleteMany({where})
    await tx.session.deleteMany({where})
    await tx.relistWatch.deleteMany({where})
    await tx.visit.deleteMany({where})
    await tx.favorite.deleteMany({where})
    await tx.keyword.deleteMany({where})
    await tx.wish.deleteMany({where})
    await tx.interest.deleteMany({where})
    await tx.user.update({where:{id},data:{tradeSlots:[],quickReplies:[]}})
    await tx.follow.deleteMany({where:{OR:[where,{sellerId:id}]}})
    await tx.notice.deleteMany({where})
    return ''
  },{isolationLevel:'Serializable'})
  if(result)return res.status(409).json({message:result})
  res.clearCookie(cookieName,cookieOptions).sendStatus(204)
})
auth.get('/auth/me', requireUser, (_req, res) => res.json({ user: res.locals.user }))
auth.post('/auth/logout', requireUser, async (_req, res) => {
  await prisma.session.deleteMany({ where: { tokenHash: res.locals.tokenHash } })
  res.clearCookie(cookieName, cookieOptions).sendStatus(204)
})
auth.get('/admin/check', requireUser, requireAdmin, (_req, res) => res.json({ allowed: true }))
auth.get('/auth/devices',requireUser,async(_req,res)=>{
  const rows=await prisma.session.findMany({where:{userId:res.locals.user.id,expiresAt:{gt:new Date()}},orderBy:{createdAt:'desc'}})
  res.json(rows.map(({id,createdAt,device,tokenHash})=>({id,createdAt,device,current:tokenHash===res.locals.tokenHash})))
})
auth.post('/auth/devices/:id',requireUser,async(req,res)=>{
  await prisma.session.deleteMany({where:{id:String(req.params.id),userId:res.locals.user.id,tokenHash:{not:res.locals.tokenHash}}})
  res.sendStatus(204)
})
