// Exercise the built site on a temporary loopback port, independent of both running sites.
import {once} from 'node:events'
import {existsSync} from 'node:fs'
import express from 'express'
import {app} from '../backend/src/app.ts'
import {attach} from '../backend/src/live.ts'
import {prisma} from '../backend/src/db/prisma.ts'
const db=new URL(process.env.DATABASE_URL)
if(process.env.CAMPUS_MODE!=='dev'||db.pathname!=='/campus_market_dev'||!['localhost','127.0.0.1'].includes(db.hostname))throw Error('仅限独立开发环境')
if(!existsSync('frontend/dist/index.html'))throw Error('请先构建前端')
const check=process.argv[2]||'experience'
if(!['motion','flow','experience','details','community','plus','trial','map','acceptance','controls','liquid','mobile'].includes(check))throw Error('未知测试')
app.use(express.static('frontend/dist'))
// Windows may allocate an ephemeral port reserved by browser network stacks.
async function openLocal(){
  for(let attempt=0;attempt<12;attempt++){
    const port=20000+Math.floor(Math.random()*25000)
    const server=app.listen(port,'127.0.0.1')
    try{await once(server,'listening');return server}
    catch(e){if(!['EADDRINUSE','EACCES'].includes(e.code))throw e}
  }
  throw Error('未分配到浏览器可用的本地测试端口')
}
const server=await openLocal()
attach(server)
process.env.CAMPUS_WEB_PORT=String(server.address().port)
process.env.CAMPUS_CHECK_PORT=process.env.CAMPUS_WEB_PORT
try{
 await import(check==='acceptance'?'./acceptance.mjs':'./'+check+'-check.mjs')
}finally{
 server.close()
 await prisma.$disconnect()
}
