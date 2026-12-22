import {onRender} from './hosting.js'
import { WebSocketServer,WebSocket } from 'ws'
import { Client } from 'pg'
import type { IncomingMessage, Server } from 'node:http'
import { createHash } from 'node:crypto'
import { prisma } from './db/prisma.js'

export function attach(server:Server,allowUpgrade?:(request:IncomingMessage)=>boolean|Promise<boolean>){
  const hub=new WebSocketServer({noServer:true,maxPayload:512})
  const sockets=new Map<WebSocket,{userId:string;tokenHash:string;request:IncomingMessage}>()
  let listening=false,closed=false,subscriber:Client|undefined
  function stop(){
    if(closed)return
    listening=false
    closed=true
    clearInterval(heartbeat)
    for(const ws of sockets.keys())ws.terminate()
    hub.close()
    void subscriber?.end().catch(()=>{})
  }
  server.once('close',stop)
  server.on('upgrade',async(req,socket,head)=>{
    const key=(process.env.CAMPUS_COOKIE||'campus_session')+'='
    const token=req.headers.cookie?.split(';').map(s=>s.trim()).find(s=>s.startsWith(key))?.slice(key.length)
    const origin=req.headers.origin
    const sameOrigin=origin==='https://'+req.headers.host||(!onRender&&origin==='http://'+req.headers.host)
    if(!listening||req.url!=='/api/live'||!token||!/^[a-f0-9]{64}$/.test(token)||!sameOrigin){
      socket.destroy()
      return
    }
    try{
      if(allowUpgrade&&!await allowUpgrade(req)){socket.destroy();return}
      const tokenHash=createHash('sha256').update(token).digest('hex')
      const session=await prisma.session.findFirst({where:{tokenHash,expiresAt:{gt:new Date()},user:{banned:false}},select:{userId:true,tokenHash:true}})
      if(closed||!session){socket.destroy();return}
      hub.handleUpgrade(req,socket,head,ws=>{
        sockets.set(ws,{...session,request:req})
        ws.on('close',()=>sockets.delete(ws))
        ws.on('error',()=>ws.terminate())
        ws.on('message',()=>ws.close(1008))
        ws.send('ready')
      })
    }catch{socket.destroy()}
  })
  // PostgreSQL delivers notifications after commit. The browser always fetches data through authenticated HTTP.
  async function listen(){
    if(closed)return
    const client=subscriber=new Client({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:5000})
    let failed=false
    const reconnect=()=>{
      if(failed||closed)return
      failed=true
      listening=false
      for(const ws of sockets.keys())ws.terminate()
      void client.end().catch(()=>{})
      setTimeout(listen,5000).unref()
    }
    client.on('error',reconnect)
    client.on('end',reconnect)
    client.on('notification',event=>{
      if(event.channel==='market_typing'){
        try{
          const {to,id,active}=JSON.parse(event.payload||'')
          const message=JSON.stringify({type:'typing',id,active})
          for(const [ws,s] of sockets)if(s.userId===to&&ws.readyState===WebSocket.OPEN)ws.send(message)
        }catch{/* ignore malformed events */}
        return
      }
      for(const [ws,s] of sockets)if(s.userId===event.payload&&ws.readyState===WebSocket.OPEN)ws.send('refresh')
    })
    try{await client.connect();await client.query('LISTEN market_updates');await client.query('LISTEN market_typing');listening=true}
    catch{reconnect()}
  }
  void listen()
  const heartbeat=setInterval(async()=>{
    if(!sockets.size)return
    try{
      const valid=await prisma.session.findMany({where:{tokenHash:{in:[...sockets.values()].map(s=>s.tokenHash)},expiresAt:{gt:new Date()}},select:{tokenHash:true}})
      const active=new Set(valid.map(s=>s.tokenHash))
      for(const [ws,s] of sockets){
        if(!active.has(s.tokenHash)||(allowUpgrade&&!await allowUpgrade(s.request)))ws.close(4001)
        else if(ws.readyState===WebSocket.OPEN)ws.ping()
      }
    }catch{for(const ws of sockets.keys())ws.terminate()}
  },25000).unref()
  return stop
}
