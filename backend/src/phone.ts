import {onRender,publicUrl} from './hosting.js'
import {resolve} from 'node:path'
import {createRequire} from 'node:module'
import {readFile} from 'node:fs/promises'
import {networkInterfaces} from 'node:os'
import type {RequestHandler} from 'express'
import type {BlockList} from 'node:net'
export const name='xiaoyiji.local'
export const fixed='http://'+name+':5173/'
export const marker=resolve(process.env.CAMPUS_ROOT||resolve(import.meta.dirname,'../..'),'.campus-phone')

export function announce(host:string,subnet:BlockList){
  const dns=createRequire(import.meta.url)('multicast-dns')({interface:host,bind:'0.0.0.0'})
  dns.on('error',()=>console.log('当前网络不支持本地名称，请扫码使用 IP 地址'))
  dns.on('query',(packet:{questions:{name:string;type:string}[]},remote:{address:string})=>{
    if(subnet.check(remote.address)&&packet.questions.some(q=>q.name.toLowerCase()===name&&['A','ANY'].includes(q.type))){
      dns.respond([{name,type:'A',data:host,ttl:30,flush:true}])
    }
  })
}
export const phoneInfo:RequestHandler=async(req,res)=>{
  res.set('Cache-Control','no-store')
  if(!onRender&&process.env.CAMPUS_MODE==='dev')return res.json({url:null})
  const configured=publicUrl()
  if(configured&&/^https:\/\/[a-z\d.-]+(:\d+)?\/?$/i.test(configured)){
    return res.json({url:new URL(configured).origin+'/'})
  }
  if(onRender)return res.json({url:null})
  if(!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host||'')||req.socket.remoteAddress!=='127.0.0.1'){
    return res.json({url:null})
  }
  try{
    const {pid,host}=JSON.parse(await readFile(marker,'utf8'))
    if(!Number.isInteger(pid)||pid<=0||!Object.values(networkInterfaces()).flat().some(addr=>addr?.family==='IPv4'&&!addr.internal&&addr.address===host))throw Error()
    process.kill(pid,0)
    const url='http://'+host+':5173/'
    const result=await fetch(url+'api/ready',{signal:AbortSignal.timeout(2000),redirect:'error'})
    if(!result.ok||(await result.json()).status!=='ready')throw Error()
    res.json({url,fixed})
  }catch{res.json({url:null})}
}
