import {bindAddress,onRender} from './hosting.js'
import {prisma} from './db/prisma.js'
import {schedule} from './monitor.js'
import {clearUnusedMedia} from './media.js'
import {idleListings} from './center.js'
import express from 'express'
import {clearPastReaders} from './heat.js'
import {attach} from './live.js'
import {remindTrips} from './trips.js'
import {expire,remind} from './expiry.js'
import {spawn} from 'node:child_process'
import {resolve} from 'node:path'
import { app } from './app.js'

const port = Number(process.env.PORT ?? 3000)
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT 必须是 1 到 65535 之间的整数')
}

if(onRender && process.env.NODE_ENV!=='production')throw Error('Render 请设置 NODE_ENV=production')
if(process.env.NODE_ENV==='production'){
  // Public TLS terminates at the reverse proxy on the same machine.
  if(!onRender&&process.env.CAMPUS_PUBLIC_URL?.startsWith('https://'))app.set('trust proxy','loopback')
  const dist=resolve(import.meta.dirname,'../../frontend/dist')
  app.use('/assets',express.static(resolve(dist,'assets'),{immutable:true,maxAge:'1y',index:false}))
  app.use(express.static(dist,{dotfiles:'deny',index:'index.html',setHeaders:res=>res.set('Cache-Control','no-cache')}))
}
const server=app.listen(port, bindAddress, (error) => {
  if (error) throw error
  console.log(`校易集 API 已启动 http://${bindAddress}:${port}`)
})
const stopLive=attach(server)
const stopAppointments=schedule('appointments',30000,[expire,remind,remindTrips])
const stopCleanup=schedule('cleanup',3600000,[clearPastReaders,idleListings,...(onRender?[clearUnusedMedia]:[])])
function daily(){
  const program=resolve(import.meta.dirname,'../../scripts/backup.mjs')
  const child=spawn(process.execPath,[program,'daily'],{windowsHide:true,stdio:'inherit'})
  child.on('error',()=>console.error('请检查数据库备份工具'))
}
if(!onRender&&process.env.CAMPUS_BACKUP!=='off'){daily();setInterval(daily,86400000).unref()}

if(onRender){
  process.once('SIGTERM',()=>{
    const timeout=setTimeout(()=>process.exit(1),25000).unref()
    stopAppointments()
    stopCleanup()
    stopLive()
    server.close(async()=>{
      await prisma.$disconnect()
      clearTimeout(timeout)
    })
  })
}
