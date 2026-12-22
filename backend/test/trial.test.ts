import {test} from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import {unlink} from 'node:fs/promises'
import {basename,join} from 'node:path'
import sharp from 'sharp'
import {app} from '../src/app.js'
import {prisma} from '../src/db/prisma.js'
import {idleListings} from '../src/center.js'
import {testMailbox} from '../src/mail.js'
import {invitations,cookie} from '../../scripts/invitations.mjs'
import {detour} from '../../frontend/src/geo.js'

test('顺路算法区分方向与绕行',()=>{
  const a:[number,number]=[120.417,36.07],b:[number,number]=[120.420,36.07]
  assert.deepEqual(detour(a,b,a,b),{forward:true,extra:0,recommended:true})
  assert.equal(detour(a,b,b,a).recommended,false)
  assert.equal(detour(a,b,a,[120.421,36.075]).recommended,false)
})

test('账号、反馈、邀请码、交易与运营流程',{skip:process.env.CAMPUS_MODE!=='dev'},async t=>{
  process.env.MAIL_TEST='1'
  process.env.NODE_ENV='test'
  const server=app.listen(0,'127.0.0.1')
  const accounts:string[]=[],cookies:string[]=[],emails:string[]=[],pass=randomUUID()
  const tag=randomUUID()
  let file=''
  t.after(async()=>{
    server.close()
    await prisma.appointment.deleteMany({where:{sellerId:{in:accounts}}})
    await prisma.listing.deleteMany({where:{sellerId:{in:accounts}}})
    await prisma.trialInvite.deleteMany({where:{label:tag}})
    await prisma.audit.deleteMany({where:{actor:{in:accounts}}})
    await prisma.user.deleteMany({where:{id:{in:accounts}}})
    if(file)for(const prefix of ['','small-'])await unlink(join(process.env.CAMPUS_DATA!,'uploads',prefix+file)).catch(()=>{})
    await prisma.$disconnect()
  })
  await once(server,'listening')
  const addr=server.address()
  assert(addr&&typeof addr!=='string')
  const base='http://127.0.0.1:'+addr.port
  async function call(i:number,path:string,data?:object,status=200,method=data?'POST':'GET',device='standard'){
    const r=await fetch(base+'/api/'+path,{method,headers:{'Content-Type':'application/json',cookie:cookies[i]||'','User-Agent':device},body:JSON.stringify(data)})
    assert.equal(r.status,status,method+' '+path+' '+r.status)
    if(r.ok&&r.headers.has('set-cookie'))cookies[i]=r.headers.get('set-cookie')!.split(';')[0]
    return r.headers.get('content-type')?.includes('json')?r.json():null
  }
  const campus='浮山校区'
  for(let i=0;i<4;i++){
    const email=randomUUID()+'@example.com'
    emails.push(email)
    const {user}=await call(i,'auth/register',{email,password:pass,displayName:'校易集测试'+i,campus},201)
    accounts.push(user.id)
  }
  const [seller,buyer,admin,other]=accounts
  await prisma.user.update({where:{id:admin},data:{role:'ADMIN'}})
  await t.test('新设备、登录失败提醒和密码重置使旧会话退出',async()=>{
    const email=emails[3],purpose='reset',password=randomUUID()
    for(let n=0;n<3;n++)await call(3,'auth/login',{email,password},401,'POST','phone')
    await call(3,'auth/login',{email,password:pass},200,'POST','phone')
    assert.equal((await call(3,'auth/history'))[0].kind,'新设备登录')
    assert.equal(await prisma.notice.count({where:{userId:other,body:{startsWith:'安全提醒'}}}),2)
    await call(3,'mail/code',{email,purpose},204)
    const code=testMailbox.get(email)!.toUpperCase()
    await call(3,'mail/confirm',{email,purpose,code,password},204)
    await call(3,'mail/confirm',{email,purpose,code,password},400)
    await call(3,'auth/me',undefined,401)
    await call(3,'auth/login',{email,password})
    await call(3,'auth/close',{password,confirm:'确认注销'},204)
    await call(3,'auth/me',undefined,401)
    assert.ok((await call(2,'admin/desk/member/'+other)).closedAt)
    await call(2,'admin/users/'+other+'/ban',{enabled:false,note:'测试'},409)
  })
  await t.test('反馈截图、同校区纠错与独立审核',async()=>{
    const image='data:image/jpeg;base64,'+(await sharp({create:{width:45,height:30,channels:3,background:'yellow'}}).jpeg().toBuffer()).toString('base64')
    await call(0,'center/tickets',{body:'页面问题',image},204)
    const [ticket]=await call(0,'center/tickets')
    file=basename(ticket.image)
    await call(0,'media/'+file)
    await call(1,'media/'+file,undefined,404)
    await call(2,'media/'+file)
    await call(2,'admin/desk/tickets/'+ticket.id,{reply:'正在核实',status:'处理中'},204)
    await call(2,'admin/desk/tickets/'+ticket.id,{reply:'已修正',status:'已解决'},204)
    assert.equal((await call(0,'center/tickets'))[0].status,'已解决')
    const data={body:'图书馆公共入口',place:'浮山校区 · 图书馆',lng:120.419519,lat:36.072801}
    await call(0,'center/tickets',{...data,lat:32},400)
    await call(0,'center/tickets',{...data,place:'浮山校区 · 非目录地点'},400)
    await call(0,'center/tickets',data,204)
    const map=(await call(0,'center/tickets'))[0]
    const review={status:'已采纳',reply:'坐标已核对'}
    await call(2,'admin/desk/tickets/'+map.id,review,204)
    assert((await call(1,'center/points')).some((p:any)=>p.lng===data.lng&&p.place===data.place))
    await call(2,'center/tickets',data,204)
    const [mine]=await call(2,'center/tickets')
    await call(2,'admin/desk/tickets/'+mine.id,review,409)
  })
  await t.test('访客统计、在线、用户详情和邀请时效',async()=>{
    await call(1,'center/visit',{},204)
    await call(1,'center/presence',{},204)
    await call(1,'admin/desk/pulse',undefined,403)
    const pulse=await call(2,'admin/desk/pulse')
    assert.equal(pulse.days.length,7)
    assert(pulse.online>0&&pulse.days.at(-1).visits>0)
    assert.equal((await call(2,'admin/desk/member/'+seller)).campus,campus)
    assert.ok((await call(2,'admin/desk/backups')).rows)
    const gate=invitations(prisma)
    for(const action of ['revoke','expire']){
      const {code}=await call(2,'admin/desk/invites',{label:tag,hours:2},201)
      const {token}=await gate.redeem(code)
      const req={headers:{cookie:cookie+'='+token}}
      assert(await gate.check(req))
      const invite=(await call(2,'admin/desk/invites')).find((r:any)=>r.label===tag&&!r.revoked)
      assert.equal(invite.uses,1)
      assert(!invite.digest)
      if(action==='revoke')await call(2,'admin/desk/invites/'+invite.id,{},204)
      else await prisma.trialInvite.update({where:{id:invite.id},data:{expiresAt:new Date(Date.now()-1)}})
      assert.equal(await gate.check(req),false)
      assert.equal(await gate.redeem(code),undefined)
    }
  })
  await t.test('搬宿舍拆卖、学期匹配、订阅、整组预约、见面和注销保护',async()=>{
    const parts=[{title:'高数'+tag,price:'7.2'},{title:'英语'+tag,price:'12.8'}]
    const fields={title:tag,price:'20',semester:'春季',location:'浮山校区 · 图书馆',zone:'GRAD',description:'无笔记',category:'TEXTBOOK',condition:'GOOD'}
    const {item}=await call(0,'listings',{...fields,parts},201)
    const [second]=await call(1,'trade/together/'+item.id)
    assert.equal(second.sibling,true)
    await call(1,'auth/profile',{displayName:'买家',campus,avatar:null,bio:'',semester:'春季'},200,'PATCH')
    assert.equal((await call(1,'listings?sort=study&q='+tag)).total,2)
    assert.equal((await call(1,'listings?semester=秋季&q='+tag)).total,0)
    const path='listings/'+item.id
    await call(1,path+'/watch',{enabled:true},204)
    await call(0,path+'/offline',{})
    await call(0,path+'/relist',{})
    assert.equal(await prisma.notice.count({where:{userId:buyer,listingId:item.id,body:{contains:'上架提醒'}}}),1)
    await prisma.listing.update({where:{id:item.id},data:{updatedAt:new Date(Date.now()-8*86400000)}})
    await idleListings()
    await idleListings()
    assert.equal(await prisma.notice.count({where:{listingId:item.id,body:{startsWith:'定价建议'}}}),1)
    const items=[item,second].map(({id,price})=>({id,price}))
    const scheduledAt=new Date(Date.now()+3600000).toISOString()
    await call(1,'trade/together',{items:[items[0],{...items[1],price:'1'}],scheduledAt},409)
    assert.equal(await prisma.appointment.count({where:{buyerId:buyer}}),0)
    const {groupId}=await call(1,'trade/together',{items,scheduledAt},201)
    await call(1,'trade/together',{items,scheduledAt},409)
    assert.equal((await call(0,'center/todo')).arrange.length,2)
    await call(2,'trade/together/'+groupId+'/accept',{},409)
    await call(0,'trade/together/'+groupId+'/accept',{})
    const rows=await prisma.appointment.findMany({where:{groupId,status:'ACCEPTED'}})
    assert.equal(rows.length,2)
    assert.equal(Number(rows[0].agreedPrice)+Number(rows[1].agreedPrice),20)
    await call(1,'auth/close',{password:pass,confirm:'确认注销'},409)
    const signal='trade/appointments/'+rows[0].id+'/signal'
    for(const message of ['我已出发','我已到达','稍晚几分钟'])await call(1,signal,{message},204)
    await call(1,signal,{message:'我已到达'},409)
  })
})
