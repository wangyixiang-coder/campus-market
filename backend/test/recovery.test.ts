import {test} from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {setTimeout as sleep} from 'node:timers/promises'
import express from 'express'
import {measure,schedule,snapshot} from '../src/monitor.js'
import {api} from '../../frontend/src/api.js'

test('服务探测失败与恢复只记录状态和耗时',async t=>{
 const logs:string[]=[]
 t.mock.method(console,'error',(s:string)=>logs.push(s))
 t.mock.method(console,'info',(s:string)=>logs.push(s))
 const app=express()
 let ok=false
 app.use(measure)
 app.get('/ready',(_,res)=>res.sendStatus(ok?200:503))
 const server=app.listen(0,'127.0.0.1')
 t.after(()=>server.close())
 await once(server,'listening')
 const address=server.address()
 assert(address&&typeof address!=='string')
 const probe=()=>fetch('http://127.0.0.1:'+address.port+'/ready?private=example')
 assert.equal((await probe()).status,503)
 ok=true
 assert.equal((await probe()).status,200)
 assert.equal(snapshot().failed,1)
 assert(snapshot().recovered)
 assert.deepEqual(logs.map(l=>JSON.parse(l).event),['ready_failed','ready_recovered'])
 assert(!logs.join('').includes('private'))
})
test('周期任务失败后自动恢复且慢任务不重叠',async t=>{
 let calls=0,active=0,max=0
 const events:string[]=[]
 t.mock.method(console,'info',(s:string)=>events.push(JSON.parse(s).event))
 const stop=schedule('test',5,[async()=>{if(!calls++)throw Error()},async()=>{
   max=Math.max(max,++active)
   await sleep(20)
   active--
 }])
 try{
   for(let n=0;n<50&&events.length<2;n++)await sleep(10)
   assert.equal(max,1)
   assert.deepEqual(events,['job_failed','job_recovered'])
 }finally{stop()}
})
test('弱网只重试安全读取，合并在途计数，写入、搜索统计和权限错误只发一次',async t=>{
 Object.defineProperty(globalThis,'window',{value:globalThis,configurable:true})
 Object.defineProperty(navigator,'onLine',{value:true,configurable:true})
 t.after(()=>{Reflect.deleteProperty(globalThis,'window');Reflect.deleteProperty(navigator,'onLine')})
 let requests=0,status=503
 t.mock.method(globalThis,'fetch',async()=>{
   requests++
   return Response.json({messages:1},{status:requests===2?200:status})
 })
 const responses=await Promise.all(Array.from({length:6},()=>api('community/unread')))
 assert.equal(responses.length,6)
 assert.equal(requests,2)
 await assert.rejects(api('trade/appointments','POST',{}))
 await assert.rejects(api('listings?q=课本&track=1'))
 status=401
 await assert.rejects(api('community/unread'))
 assert.equal(requests,5)
})
