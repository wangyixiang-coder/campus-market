import {onRender} from './hosting.js'
import type {Prisma} from './generated/prisma/client.js'
import sharp from 'sharp'
import {randomUUID} from 'node:crypto'
import {mkdir,writeFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {Router} from 'express'
import {prisma} from './db/prisma.js'
export const media=Router()
export const root=resolve(process.env.CAMPUS_DATA||(process.env.CAMPUS_ROOT?resolve(process.env.CAMPUS_ROOT,'backend'):resolve(import.meta.dirname,'..')),'uploads')
export const stored=/^\/api\/media\/[a-f0-9-]{36}\.jpg$/
if(onRender){
  sharp.cache({memory:16,items:32})
  sharp.concurrency(1)
}
export async function savePhoto(value:string,db:Prisma.TransactionClient=prisma){
  if(stored.test(value))return value
  const file=randomUUID()+'.jpg'
  const source=sharp(Buffer.from(value.slice(23),'base64'),{limitInputPixels:20000000}).rotate()
  const full=await source.clone().resize(1400,1400,{fit:'inside',withoutEnlargement:true}).jpeg({quality:87}).toBuffer()
    .catch(()=>{throw Object.assign(new Error('图片无法解码'),{status:400})})
  const small=await sharp(full).resize(460,360,{fit:'inside',withoutEnlargement:true}).jpeg({quality:78}).toBuffer()
  if(onRender){
    const url='/api/media/'+file
    await db.mediaAsset.create({data:{url,full,small},select:{url:true}})
    return url
  }
  await mkdir(root,{recursive:true})
  await Promise.all([writeFile(join(root,file),full),writeFile(join(root,'small-'+file),small)])
  return '/api/media/'+file
}
// Bound peak memory for galleries and avoid parallel writes on one transaction.
export async function saveGallery(values:string[],tx:Prisma.TransactionClient){
  const gallery:string[]=[]
  for(const value of values)gallery.push(await savePhoto(value,tx))
  return gallery
}

export async function thumbnail(url:string){
  if(!onRender)return join(root,'small-'+url.slice('/api/media/'.length))
  const row=await prisma.mediaAsset.findUnique({where:{url},select:{small:true}})
  return row?Buffer.from(row.small):null
}

// All references use immutable URLs. Keep a grace period for recently edited content.
export async function clearUnusedMedia(){
  if(!onRender)return
  await prisma.$executeRaw`
    DELETE FROM "MediaAsset" a
    WHERE a."createdAt" < now() - interval '24 hours'
      AND NOT EXISTS (SELECT 1 FROM users WHERE avatar=a.url)
      AND NOT EXISTS (SELECT 1 FROM listings WHERE image=a.url OR a.url=ANY(gallery))
      AND NOT EXISTS (SELECT 1 FROM "ChatMessage" WHERE photo=a.url)
      AND NOT EXISTS (SELECT 1 FROM "Ticket" WHERE image=a.url)
  `
}

media.get('/:file',async(req,res)=>{
  const file=String(req.params.file)
  const url='/api/media/'+file
  if(!stored.test(url))return res.sendStatus(404)
  const id=res.locals.user?.id as string|undefined
  const visible=await prisma.listing.findFirst({where:{OR:[{image:url},{gallery:{has:url}}],AND:[{OR:[{status:'AVAILABLE'},...(id?[{sellerId:id}]:[])]}]},select:{id:true}})
    ||await prisma.ticket.findFirst({where:{image:url,publicPhoto:true,status:'已采纳',place:{not:null}},select:{id:true}})
    ||await prisma.user.findFirst({where:{avatar:url,OR:[{publicProfile:true},...(id?[{id}]:[])]},select:{id:true}})
    ||(id&&await prisma.chatMessage.findFirst({where:{photo:url,conversation:{OR:[{guestId:id},{listing:{sellerId:id}}]}},select:{id:true}}))
    ||(id&&await prisma.ticket.findFirst({where:{image:url,...(res.locals.user.role==='ADMIN'&&res.locals.user.adminScope==='ALL'&&process.env.CAMPUS_GATE!=='1'?{}:{userId:id})},select:{id:true}}))
  if(!visible)return res.sendStatus(404)
  res.set('X-Content-Type-Options','nosniff')
  const size=req.query.size
  if(!onRender&&size==='small')return res.sendFile('small-'+file,{root,cacheControl:false})
  if(size==='small'||size==='blur'){
    const source=await thumbnail(url)
    if(!source)return res.sendStatus(404)
    if(size==='small'){
      return res.type('image/jpeg').send(source)
    }
    const preview=await sharp(source).resize(26,20,{fit:'inside'}).blur(1).jpeg({quality:45}).toBuffer()
    return res.type('image/jpeg').send(preview)
  }
  if(onRender){
    const row=await prisma.mediaAsset.findUnique({where:{url},select:{full:true}})
    if(!row)return res.sendStatus(404)
    return res.type('image/jpeg').send(Buffer.from(row.full))
  }
  res.sendFile(file,{root,cacheControl:false})
})
