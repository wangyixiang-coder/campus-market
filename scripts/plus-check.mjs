import {chromium} from 'playwright-core'
import {randomUUID} from 'node:crypto'
import {prisma} from '../backend/src/db/prisma.ts'
import assert from 'node:assert/strict'
if(process.env.CAMPUS_MODE!=='dev')throw Error('请使用开发版')
const browser=await chromium.launch({channel:process.env.CAMPUS_BROWSER||'chrome'})
const base='http://127.0.0.1:'+process.env.CAMPUS_WEB_PORT
const ids=[],errors=[],tag=randomUUID().slice(0,6)
const button=(p,name)=>p.getByRole('button',{name,exact:true})
const click=(p,name)=>button(p,name).click()
const fit=async p=>assert.equal(await p.evaluate(()=>Math.max(document.documentElement.scrollWidth-innerWidth,...[...document.querySelectorAll('dialog[open]')].map(el=>el.scrollWidth-el.clientWidth))),0)
async function actor(width,name,admin=false){
  const p=await browser.newPage({viewport:{width,height:850},isMobile:width<600,hasTouch:width<600,reducedMotion:'reduce'})
  p.setDefaultTimeout(7500)
  p.on('pageerror',e=>errors.push(e.message))
  await p.route('https://www.amap.com/**',r=>r.abort())
  const r=await p.request.post(base+'/api/auth/register',{data:{displayName:name,campus:'浮山校区',email:randomUUID()+'@example.com',password:randomUUID()}})
  assert.equal(r.status(),201)
  const {user}=await r.json()
  ids.push(user.id)
  if(admin)await prisma.user.update({where:{id:user.id},data:{role:'ADMIN'}})
  await p.goto(base)
  await p.locator('.account').getByText(name).waitFor()
  return p
}
import {studentAddress} from '../backend/src/mail.ts'
import {idleListings} from '../backend/src/center.ts'
import sharp from 'sharp'
import {unlink} from 'node:fs/promises'
import {join,basename} from 'node:path'
const site=await prisma.marketSettings.findUniqueOrThrow({where:{id:1}})
let changed=false,file=''
async function get(p,path,data,code=200){
 const r=await p.request.fetch(base+'/api/'+path,{method:data?'POST':'GET',data})
 assert.equal(r.status(),code,path+' '+r.status())
 if(code!==204)return r.json()
}
const campus='浮山校区',place=campus+' · 图书馆'
const appointments=async p=>(await get(p,'trade/appointments')).appointments
try{
 const s=await actor(390,'卖甲'),o=await actor(390,'卖乙'),b=await actor(390,'买丙'),a=await actor(390,'管理员',true)
 const name='蓝牙耳机'+tag
 const image=await sharp({create:{width:240,height:340,channels:3,background:'#f41333'}}).jpeg().toBuffer()
 const photo='data:image/jpeg;base64,'+image.toString('base64')
 async function make(p,title,image){
   return (await get(p,'listings',{title,description:'验收',category:'ELECTRONICS',condition:'GOOD',location:place,price:'20',zone:'SALE',image},201)).item
 }
 await get(b,'plus/wishes',{name,budget:20,campus,condition:'GOOD'},204)
 const x=await make(s,name,photo)
 file=basename(x.image)
 const y=await make(o,'手机壳'+tag),z=await make(o,'确认'+tag)
 assert((await get(b,'community/inbox')).notices.some(n=>n.body.includes('心愿匹配')))
 assert.equal((await get(b,'listings?track=1&q='+encodeURIComponent('蓝牙耳几'+tag))).corrected,name)
 assert((await get(b,'listings?feed=suggest')).items.some(i=>i.reason))
 const thread='community/chat/'+(await get(b,'community/talk/'+x.id,{})).id
 await get(b,thread,{place},201)
 await get(b,thread,{place:'不存在'},400)
 const day=new Date(Date.now()+28800000).toISOString().slice(0,10)
 assert.equal((await get(s,thread+'?date='+day+'&q='+encodeURIComponent('图书馆'))).messages[0].place,place)
 assert.equal((await get(s,thread+'?images=1')).messages.length,0)
 await get(o,thread+'?q=test',undefined,404)
 const past=n=>new Date(Date.now()-n*86400000)
 await prisma.listing.update({where:{id:z.id},data:{confirmedAt:past(24)}})
 await idleListings()
 assert((await get(o,'listings/'+z.id)).item.staleNoticeAt)
 await get(b,'plus/confirm/'+z.id,{},409)
 await get(o,'plus/confirm/'+z.id,{},204)
 await prisma.listing.update({where:{id:z.id},data:{confirmedAt:past(31),staleNoticeAt:past(8)}})
 await idleListings()
 assert.equal((await get(o,'listings/'+z.id)).item.status,'OFFLINE')
 await get(s,'plus/slots',{slots:Array.from({length:7},(_,i)=>i+' 17:00-19:00')},204)
 const date=past(-2);date.setUTCHours(2,0,0,0)
 await get(b,'trade/appointments',{listingId:x.id,scheduledAt:date.toISOString()},409)
 console.log('心愿、纠错、推荐、会话搜索和隔离、在售确认与过期、时段校验通过')
 await b.locator('nav button').filter({hasText:'消息'}).click()
 await b.locator('.message-news summary').click()
 await b.waitForFunction(()=>!!localStorage.getItem('xyj:news'))
 await b.reload()
 await b.locator('.product').first().waitFor()
 assert.equal(await b.locator('.news-dot').count(),0)
 await b.locator('form[role=search] input[type=file]').setInputFiles({name:'sample.jpg',mimeType:'image/jpeg',buffer:image})
 await b.getByText('退出识图').waitFor()
 await b.locator('.product').filter({hasText:x.title}).click()
 await b.locator('.enlarge').first().click()
 await b.locator('.gesture').evaluate(el=>{
   const touch=(type,points)=>el.dispatchEvent(new TouchEvent(type,{touches:points.map((x,i)=>new Touch({identifier:i,target:el,clientX:x,clientY:40})),cancelable:true}))
   touch('touchstart',[10,70]);touch('touchmove',[10,160]);touch('touchend',[])
 })
 await b.waitForFunction(()=>document.querySelector('.gesture img').style.transform.includes('scale(2.5)'))
 await b.locator('.gesture img').dblclick()
 await b.waitForFunction(()=>document.querySelector('.gesture img').style.transform.includes('scale(1)'))
 await b.locator('.gesture').evaluate(el=>{
   const fire=(type,y)=>{
     const point=new Touch({identifier:6,target:el,clientX:120,clientY:y})
     el.dispatchEvent(new TouchEvent(type,{touches:type==='touchend'?[]:[point],changedTouches:[point],cancelable:true}))
   }
   fire('touchstart',80);fire('touchmove',180);fire('touchend',185)
 })
 await b.locator('dialog.zoom').waitFor({state:'hidden'})
 await click(b,'＋ 加入购物车')
 await click(b,'关闭')
 await click(b,'退出识图')
 await b.locator('.product').filter({hasText:y.title}).click()
 await click(b,'＋ 加入购物车')
 await click(b,'查看购物车 · 2')
 const cart=b.locator('dialog.pocket')
 await cart.locator('form').nth(1).waitFor()
 await fit(b)
 await cart.locator('select').selectOption({index:1})
 await button(cart,'预约这组商品').first().click()
 await b.locator('.success-toast').filter({hasText:/已向 卖甲/}).waitFor()
 await cart.locator('input[type=datetime-local]').fill(date.toISOString().slice(0,16))
 await click(cart,'预约这组商品')
 await b.locator('.success-toast').filter({hasText:/已向 卖乙/}).waitFor()
 const rows=await appointments(b)
 assert.equal(rows.length,2)
 const path='trade/appointments/'+rows.find(r=>r.listingId===x.id).id
 await get(s,path+'/action',{action:'accept'})
 await get(b,path+'/point',{place},204)
 assert.equal((await appointments(s))[0].buyerPoint,null)
 await get(s,path+'/point',{place:campus+' · 博学楼'},204)
 assert.equal((await appointments(s))[0].buyerPoint,place)
 await get(b,path+'/point',{place:null},204)
 assert.equal((await appointments(s))[0].buyerPoint,null)
 console.log('公告、拍照、双指缩放、跨卖家购物车、居中选点和撤回通过')
 await get(b,'admin/desk/settings',undefined,403)
 assert((await get(a,'admin/desk/metrics')).total>0)
 await a.locator('.account').click()
 await click(a,'管理后台')
 await click(a,'首页与维护')
 await button(a,'保存运营设置').waitFor()
 await fit(a)
 changed=true
 const update={...site,slides:[y.id],slideCount:1,activity:tag,entries:['books',''],version:tag}
 await get(a,'admin/desk/settings',update,204)
 assert.equal((await get(s,'discover')).spotlight[0].id,y.id)
 await get(a,'admin/desk/settings',{...update,maintenance:true,reason:'测试中',recovery:date.toISOString()},204)
 await get(b,'listings',undefined,503)
 await get(s,'plus/slots',{slots:[]},503)
 await b.reload()
 await b.getByText('校易集维护中').waitFor()
 await get(a,'admin/desk/settings',site,204)
 changed=false
 await click(b,'刷新状态')
 await b.locator('.product').first().waitFor()
 process.env.QDU_STUDENT_DOMAIN='students-test.qdu.edu.cn'
 assert(studentAddress('test@students-test.qdu.edu.cn'))
 assert(!studentAddress('test@qdu.edu.cn'))
 assert(!studentAddress('test@students-test.qdu.edu.cn.example.org'))
 assert.deepEqual(errors,[])
 console.log('运营权限、热榜配置、统计、维护开关和域名精确匹配通过')
}finally{
 if(changed)await prisma.marketSettings.update({where:{id:1},data:site})
 await browser.close()
 await prisma.appointment.deleteMany({where:{sellerId:{in:ids}}})
 await prisma.listing.deleteMany({where:{sellerId:{in:ids}}})
 await prisma.audit.deleteMany({where:{actor:{in:ids}}})
 await prisma.user.deleteMany({where:{id:{in:ids}}})
 if(file)for(const prefix of ['','small-'])await unlink(join(process.env.CAMPUS_DATA,'uploads',prefix+file)).catch(()=>{})
 await prisma.$disconnect()
}
