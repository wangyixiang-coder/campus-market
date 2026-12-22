import {onRender} from './hosting.js'
import {measure} from './monitor.js'
import {plus} from './plus.js'
import {center} from './center.js'
import {phoneInfo} from './phone.js'
import express, { type ErrorRequestHandler } from 'express'
import {mail} from './mail.js'
import {media} from './media.js'
import { community } from './community.js'
import { auth,identifyUser } from './auth.js'
import { listings,visibleSeller } from './listings.js'
import { trade } from './trade.js'
import { reports, admin } from './reports.js'
import { chart, campusDay, diversify } from './heat.js'
import { prisma } from './db/prisma.js'

export const app = express()
app.disable('x-powered-by')
if(onRender){
  // Render terminates TLS. Only trust the nearest proxy for client IP resolution.
  app.set('trust proxy',1)
  app.use((_req,res,next)=>{
    res.set({
      'X-Content-Type-Options':'nosniff',
      'X-Frame-Options':'DENY',
      'Referrer-Policy':'strict-origin-when-cross-origin',
      'Permissions-Policy':'geolocation=(self), microphone=()'
    })
    next()
  })
}
app.use('/api',measure)
app.get('/api/phone',phoneInfo)
app.get('/api/health', (_request, response) => {
  response.json({ status: 'ok' })
})
app.get('/api/ready', async (_request, response) => {
  response.set('Cache-Control', 'no-store')
  try {
    if (onRender) {
      const rows=await prisma.$queryRaw<unknown[]>`SELECT (SELECT id FROM listings LIMIT 1),
        (SELECT url FROM "MediaAsset" LIMIT 1) FROM "MarketSettings" WHERE id=1`
      if(!rows.length)throw Error('缺少站点设置')
    } else await prisma.listing.findFirst({ select: { id: true } })
    response.json({ status: 'ready', service: 'campus-market' })
  } catch {
    response.status(503).json({ message: '无法读取集市数据，请检查 PostgreSQL 服务和数据库迁移后重试。' })
  }
})
app.use('/api/listings', express.json({ limit: '1800kb' }))
app.use(['/api/center/tickets','/api/auth/profile','/api/community/chat','/api/trade/appointments/:id/dispute'], express.json({ limit: '370kb' }))
app.use('/api', express.json({ limit: '8kb' }), auth)
app.use('/api/mail',mail)
app.use('/api/plus',plus)
app.use('/api/center',center)
app.get('/api/discover',identifyUser,async(req,res)=>{
  const period=['today','week','rising'].includes(String(req.query.period))?String(req.query.period):'hot'
  const [bulletins,hot,terms,campaigns]=await Promise.all([
    prisma.bulletin.findMany({take:5,orderBy:{createdAt:'desc'}}),
    chart(period,res.locals.user?.id),
    prisma.searchTerm.findMany({where:{lastUsed:{gte:new Date(Date.now()-30*86400000)}},orderBy:[{hits:'desc'},{lastUsed:'desc'}],take:6}),
    prisma.campaign.findMany({where:{enabled:true},orderBy:[{createdAt:"desc"},{id:"asc"}],take:12}),
  ])
  const {slides,slideCount,entries,activity}=res.locals.site
  const picks=period==='hot'&&slides.length?await prisma.listing.findMany({where:{id:{in:slides},...(res.locals.user?{hiddenBy:{none:{userId:res.locals.user.id}}}:{}),status:'AVAILABLE',seller:visibleSeller(res.locals.user?.id),zone:{in:['SALE','GRAD','RENT','GIFT','SWAP']}},
    select:{id:true,sellerId:true,title:true,price:true,zone:true,category:true,image:true,coverX:true,coverY:true,heat:true,viewCount:true,favoriteCount:true,promoted:true}}):[]
  const first=picks.sort((a,b)=>slides.indexOf(a.id)-slides.indexOf(b.id)).map(i=>({...i,score:i.heat}))
  const ranked=diversify(hot.filter(i=>!first.some(p=>p.id===i.id)),first)
  if(req.query.full==='1')return res.json({items:ranked.slice(0,30)})
  const spotlight=ranked.slice(0,slideCount)
  res.json({campaigns,bulletins,spotlight,entries,activity,hot:[...new Set([...terms.map(t=>t.term),...hot.map(i=>i.title)])].slice(0,6)})
})
app.post('/api/search-term',async(req,res)=>{
  const term=req.body?.term
  if(typeof term==='string'&&/^[\p{Script=Han}A-Za-z0-9 ]{2,60}$/u.test(term)&&!/[0-9]{5}/.test(term)){
    const match=await prisma.listing.findFirst({where:{status:'AVAILABLE',seller:{banned:false},title:{contains:term}},select:{id:true}})
    if(match){
      const day=new Date(campusDay())
      await prisma.$transaction([
        prisma.searchTerm.upsert({where:{term},create:{term},update:{hits:{increment:1},lastUsed:new Date()}}),
        prisma.searchDay.upsert({where:{day_term:{day,term}},create:{day,term},update:{hits:{increment:1}}})
      ])
    }
  }
  res.sendStatus(204)
})
app.use('/api/media',identifyUser,media)
app.use('/api/listings', listings)
app.use('/api/trade', trade)
app.use('/api/community', community)
app.use('/api/reports', reports)
app.use('/api/admin', admin)
app.use('/api', (_req, res) => { res.status(404).json({ message: '找不到请求的接口' }) })
const handleError: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error)
  if (error.status === 400 || error.status === 413) {
    res.status(error.status).json({ message: error.status === 413 ? '提交内容过长，请缩短文字或更换照片。' : '提交的数据格式无效。' })
    return
  }
  if (['ECONNREFUSED', 'ETIMEDOUT', 'P1001', 'P1002', 'P2024'].includes(error.code)) {
    res.status(503).json({ message: '暂时无法连接数据库，请稍后重试。' })
    return
  }
  res.status(500).json({ message: '服务暂时不可用，请稍后重试' })
}
app.use(handleError)
