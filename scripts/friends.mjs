import {brotliCompressSync} from 'node:zlib'
import {readdirSync} from 'node:fs'
import {spawn} from 'node:child_process'
import {createServer} from 'node:http'
import {randomBytes} from 'node:crypto'
import {mkdirSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {root,loadBackend,dist,resource} from './runtime.mjs'
import {readFileSync,writeFileSync,existsSync,unlinkSync} from 'node:fs'
import {resolve} from 'node:path'
import express from 'express'
import QR from 'qrcode-generator'
import sharp from 'sharp'

process.chdir(root)
const marker='.campus-friends',info='校易集好友邀请.txt',picture='校易集好友扫码.png'
const readOwner=()=>{try{return readFileSync(marker,'utf8')}catch{return ''}}
const owner=readOwner()
if(process.argv.includes('--stop')){
  if(owner)unlinkSync(marker)
  console.log('已通知好友入口关闭。')
  process.exit()
}
if(owner){
  const pid=Number(owner.split(':')[0])
  if(Number.isSafeInteger(pid)&&pid>0){
    let alive=true
    try{process.kill(pid,0)}catch{alive=false}
    if(alive){
      console.log('好友试用正在运行。请打开项目目录的「校易集好友邀请.txt」。')

      process.exit()
    }
  }
  unlinkSync(marker)
}
const mine=process.pid+':'+randomBytes(12).toString('hex')
writeFileSync(marker,mine,{flag:'wx'})
let tunnel,host='',closing=false
function remove(file){if(existsSync(file))unlinkSync(file)}
function finish(status){
  if(closing)return
  closing=true
  if(tunnel&&!tunnel.killed)tunnel.kill()
  if(!readOwner()||readOwner()===mine){
    remove('.campus-ops/gateway')
    remove(picture)
    remove(info)
    remove(marker)
  }
  process.exit(status)
}
process.on('SIGINT',()=>finish(0))
process.on('SIGTERM',()=>finish(0))
process.on('uncaughtException',err=>{console.error('好友入口启动或运行失败',err.message);finish(1)})
setInterval(()=>{if(readOwner()!==mine)finish(0)},600)
remove(info)
remove(picture)
if(process.env.CAMPUS_MODE==='dev')throw Error('开发版不开放好友入口')
process.env.NODE_ENV='production'
process.env.CAMPUS_GATE='1'
const {app}=await loadBackend('app')
const {attach}=await loadBackend('live')
const {prisma}=await loadBackend('db/prisma')
if(!prisma.trialInvite)throw Error('此旧版本仅供本机恢复，请先发布支持独立邀请码的版本')
await prisma.listing.findFirst({select:{id:true}})
if(!existsSync(resolve(dist,'index.html')))throw Error('请先构建前端。')
const {invitations,cookie}=await import(pathToFileURL(resource('scripts/invitations.mjs')).href)
const logo=readFileSync(resource('frontend/src/brand.svg'),'utf8').replace('<svg ','<svg width="40" height="40" ')
const page=readFileSync(resource('scripts/friends-gate.html'),'utf8').replace('LOGO',logo)
const gate=invitations(prisma)
const {code}=await gate.issue()
const probe=randomBytes(16).toString('hex')
mkdirSync('.campus-ops',{recursive:true})
async function health(){
  const domain=host
  if(!domain||closing)return
  let ok=false
  try{
    const response=await fetch('https://'+domain+'/trial-ready',{signal:AbortSignal.timeout(8000),redirect:'error'})
    ok=response.ok&&await response.text()===probe
  }catch{}
  if(domain===host&&readOwner()===mine)writeFileSync('.campus-ops/gateway',ok?'ok':'down')
}
setInterval(health,20000).unref()
const rightHost=req=>host!==''&&req.headers.host===host
const invited=req=>rightHost(req)&&gate.check(req)
const edge=express()
edge.disable('x-powered-by')
edge.use((req,res,next)=>{
  res.set({'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff',
    'X-Frame-Options':'DENY','Referrer-Policy':'same-origin','Strict-Transport-Security':'max-age=3600'})
  if(!rightHost(req))return res.sendStatus(403)
  // The pinned tunnel terminates HTTPS. Do not use forwarded client headers as identities.
  delete req.headers['x-forwarded-host']
  delete req.headers['x-forwarded-for']
  req.headers['x-forwarded-proto']='https'
  if(!['GET','HEAD'].includes(req.method)&&req.headers.origin!=='https://'+host)return res.sendStatus(403)
  next()
})
function challenge(res,status=200,message=''){
  res.set('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'")
  res.status(status).type('html').send(page.replace('ERROR_MESSAGE',message?'<p role="alert">'+message+'</p>':''))
}
edge.get('/trial-ready',async(_req,res)=>{
  try{await prisma.$queryRaw`SELECT 1`;res.type('text').send(probe)}catch{res.sendStatus(503)}
})
const errors=[]
edge.post('/invite',express.urlencoded({extended:false,limit:'1kb',parameterLimit:2}),async(req,res)=>{
  const now=Date.now()
  while(errors.length&&errors[0]<now-60000)errors.shift()
  if(errors.length>=20)return challenge(res,429,'尝试次数过多，请一分钟后重试。')
  const session=await gate.redeem(req.body?.code)
  if(!session){
    errors.push(now)
    return challenge(res,403,'邀请码不正确，请向朋友确认最新的邀请。')
  }
  res.cookie(cookie,session.token,{secure:true,httpOnly:true,sameSite:'lax',path:'/',maxAge:session.maxAge})
  res.redirect(303,'/')
})
edge.use(async(req,res,next)=>{
  if(await invited(req))return next()
  if(req.path==='/'&&['GET','HEAD'].includes(req.method))return challenge(res)
  res.status(403).json({message:'请先从首页输入好友邀请码。'})
})
edge.get('/api/phone',(_req,res)=>res.json({url:'https://'+host+'/'}))
edge.use('/api/admin',(_req,res)=>res.sendStatus(403))
app.set('trust proxy','loopback')
edge.use(app)
// Cache compressed build assets only. Never cache account or marketplace responses.
const assets=resolve(dist,'assets')
for(const name of readdirSync(assets)){
  if(!/^[a-zA-Z0-9_-]+\.(js|css|svg)$/.test(name))continue
  const br=brotliCompressSync(readFileSync(resolve(assets,name)))
  edge.get('/assets/'+name,(req,res,next)=>{
    if(!req.acceptsEncodings('br'))return next()
    res.type(name.split('.').pop()).set({'Content-Encoding':'br','Vary':'Accept-Encoding',
      'Cache-Control':'private, max-age=86400, immutable'}).send(br)
  })
}
edge.get('/sw.js',(_req,res)=>res.type('js').send('// No offline cache on the temporary trial domain.'))
edge.use(express.static(dist,{dotfiles:'deny',cacheControl:false}))
const server=createServer(edge)
attach(server,req=>req.headers.origin==='https://'+host&&invited(req))
let generation=0
async function publish(nextHost){
  if(host===nextHost)return
  const turn=++generation
  host=nextHost
  void health()
  const url='https://'+host+'/'
  const qr=QR(0,'M')
  qr.addData(url)
  qr.make()
  const png=await sharp(Buffer.from(qr.createSvgTag(10,40))).png().toBuffer()
  if(turn!==generation||readOwner()!==mine)return
  const msg='校易集 · 好友试用\r\n'+url+'\r\n邀请码（24 小时有效）  '+code+'\r\n\r\n请在浏览器打开，输入邀请码后点击「登录 / 注册」，用独立密码注册。请勿公开转发。\r\n'
  writeFileSync(picture,png)
  writeFileSync(info,'\uFEFF'+msg,'utf8')
  console.log('已生成好友邀请，请在项目目录打开「校易集好友邀请.txt」。')

}
server.listen(0,'127.0.0.1',()=>{
  const opts=['ConnectTimeout=12','UserKnownHostsFile='+resource('scripts/friends-hosts').replaceAll('\\','/'),'StrictHostKeyChecking=yes',
    'GlobalKnownHostsFile=none','BatchMode=yes','IdentityAgent=none','IdentityFile=none','IdentitiesOnly=yes',
    'PubkeyAuthentication=no','ExitOnForwardFailure=yes','ServerAliveInterval=25','ServerAliveCountMax=3']
  const args=['-F','none','-T',...opts.flatMap(o=>['-o',o]),'-R','80:127.0.0.1:'+server.address().port,'nokey@localhost.run']
  tunnel=spawn('ssh.exe',args,{windowsHide:true,stdio:['ignore','pipe','pipe']})
  let buffer=''
  tunnel.stdout.on('data',data=>{
    buffer=(buffer+data.toString()).slice(-32768)
    const matches=[...buffer.matchAll(/https:\/\/([a-z0-9-]+\.(?:app\.)?lhr\.life)(?=\s|\/|\x1b)/g)]
    if(matches.length)void publish(matches.at(-1)[1])
  })
  tunnel.stderr.on('data',data=>{
    if(/failed|refused|timed out|unreachable|connection closed|error:/i.test(data.toString()))console.error(data.toString().slice(0,300))
  })
  tunnel.on('error',err=>{console.error('无法启动 OpenSSH',err.message);finish(1)})
  tunnel.on('exit',()=>{console.error('好友连接已断开。请重新启动好友试用。');finish(1)})
  setTimeout(()=>{if(!host){console.error('未能取得试用网址。');finish(1)}},35000).unref()
})
