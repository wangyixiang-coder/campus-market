import express from 'express'
import {join} from 'node:path'
import {readFileSync,existsSync,writeFileSync,unlinkSync} from 'node:fs'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {loadBackend,version,dist} from './runtime.mjs'
import {releases,versions} from './snapshot.mjs'

const {app}=await loadBackend('app')
const {attach}=await loadBackend('live')
const check=!!process.env.CAMPUS_CHECK_VERSION
const {prisma}=await loadBackend('db/prisma')
await prisma.listing.findFirst()
if(prisma.trialInvite)await prisma.trialInvite.count()
const web=express()
web.disable('x-powered-by')
web.get('/__version',(_req,res)=>res.json({version}))
web.use(app)
web.use(express.static(dist,{cacheControl:false,dotfiles:'deny'}))
const server=createServer(web)
if(!check)attach(server)
server.listen(check?0:Number(process.env.CAMPUS_WEB_PORT||5173),'127.0.0.1')
await once(server,'listening')
if(check){
  const base='http://127.0.0.1:'+server.address().port
  for(const path of ['/','/api/ready','/api/listings',...(prisma.trialInvite?['/api/center/points']:[])]){
    const res=await fetch(base+path,{signal:AbortSignal.timeout(6000)})
    if(!res.ok||path==='/'&&!(await res.text()).includes('<title>校易集</title>'))throw Error('版本预检失败 '+path)
  }
  server.close()
  await prisma.$disconnect()
  console.log('版本预检通过',version)
}else{
  await loadBackend('server')
  const marker=join(releases,'local.pid')
  const me=String(process.pid)
  writeFileSync(marker,me)
  function current(){return existsSync(marker)&&readFileSync(marker,'utf8')===me}
  process.on('exit',()=>{if(current())unlinkSync(marker)})
  setInterval(()=>{
    if(!current()||versions().current!==version){
      server.close()
      setTimeout(()=>process.exit(0),250)
    }
  },500).unref()
}
