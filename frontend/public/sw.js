const cacheName='xiaoyiji-public-v3'
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(cacheName)
  const files=['/','/offline.html','/offline.js','/manifest.webmanifest','/icon-180.png?v=jibao','/icon-192.png?v=jibao','/icon-512.png?v=jibao','/icon-maskable-512.png?v=jibao']
  await cache.addAll(files.map(path=>new Request(path,{cache:'reload'})))
  const shell=await cache.match('/')
  if(shell){
    const assets=[...(await shell.text()).matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(m=>m[1])
    await cache.addAll([...new Set(assets)])
  }
  await self.skipWaiting()
})()))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  await Promise.all((await caches.keys()).filter(k=>k.startsWith('xiaoyiji-public-')&&k!==cacheName).map(k=>caches.delete(k)))
  await self.clients.claim()
})()))
// Only cache the public application shell. User data and uploaded media stay online.
self.addEventListener('fetch',event=>{
  const request=event.request
  const url=new URL(request.url)
  if(request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/'))return
  const navigation=request.mode==='navigate'&&url.pathname==='/'
  if(!navigation&&!['/offline.html','/offline.js'].includes(url.pathname)&&!url.pathname.startsWith('/assets/')&&!/^\/(icon-(?:maskable-)?\d+\.png|manifest\.webmanifest)$/.test(url.pathname))return
  event.respondWith((async()=>{
    const cache=await caches.open(cacheName)
    const key=navigation?'/':request
    const cached=await cache.match(key)
    if(!navigation&&cached)return cached
    try{
      const result=await fetch(request)
      if(result.ok&&!result.redirected)await cache.put(key,result.clone()).catch(()=>{})
      return result
     }catch{
      if(navigation)return (await cache.match('/offline.html'))||cached||Response.error()
      return cached||Response.error()
    }
  })())
})
