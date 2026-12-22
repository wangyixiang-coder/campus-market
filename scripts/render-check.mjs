// Simulate TLS termination on loopback, with a disposable empty database.
import assert from 'node:assert/strict'
import {fork,spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {setTimeout as sleep} from 'node:timers/promises'
import {Client} from 'pg'
import sharp from 'sharp'
import {WebSocket} from 'ws'

const source=new URL(process.env.DATABASE_URL)
if(!['127.0.0.1','localhost'].includes(source.hostname))
  throw Error('只允许在本机开发环境演练')
if(process.argv[2]==='server'){
  assert.match(source.pathname,/^\/xyj_render_[a-f0-9]{32}$/)
  assert.equal(process.env.CAMPUS_BIND,'127.0.0.1')
  process.once('message',()=>{process.disconnect();process.emit('SIGTERM')})
  await import('../backend/dist/server.js')
}else{
  assert.equal(process.env.CAMPUS_MODE,'dev')
  assert.equal(source.pathname,'/campus_market_dev')
  await run()
}

async function run(){
  const name='xyj_render_'+randomUUID().replaceAll('-','')
  const admin=new Client({connectionString:source.href})
  source.pathname='/'+name
  const db=new Client({connectionString:source.href})
  const env={...process.env,DATABASE_URL:source.href,RENDER:'true',NODE_ENV:'production',
    RENDER_EXTERNAL_URL:'https://market.example.com',CAMPUS_BIND:'127.0.0.1',CAMPUS_COOKIE:'campus_session'}
  delete env.CAMPUS_MODE
  delete env.CAMPUS_BACKUP
  let child,exit,base,created=false
  const headers={'x-forwarded-proto':'https','x-forwarded-for':'192.0.2.10'}
  const request=(path,cookie='',data,method=data?'POST':'GET')=>fetch(base+path,{
    method,headers:{...headers,cookie,origin:base.replace('http:','https:'),'content-type':'application/json'},
    body:JSON.stringify(data),signal:AbortSignal.timeout(10000)
  })
  async function start(){
    const portProbe=createServer()
    portProbe.listen(0,'127.0.0.1')
    await once(portProbe,'listening')
    const port=portProbe.address().port
    await new Promise(resolve=>portProbe.close(resolve))
    base='http://127.0.0.1:'+port
    child=fork(import.meta.filename,['server'],{env:{...env,PORT:String(port)},windowsHide:true})
    exit=once(child,'exit')
    for(let i=0;i<100&&child.exitCode===null;i++){
      const ready=await request('/api/ready').catch(()=>null)
      if(ready?.ok)return
      await sleep(100)
    }
    throw Error('未通过就绪检查')
  }
  async function stop(){
    if(!child||child.exitCode!==null)return
    child.send('stop')
    const timer=setTimeout(()=>child.kill(),8000)
    const [code]=await exit
    clearTimeout(timer)
    assert.equal(code,0,'SIGTERM 应正常退出')
  }
  await admin.connect()
  try{
    await admin.query('CREATE DATABASE '+name)
    created=true
    for(let turn=0;turn<2;turn++){
      const job=spawn(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy','--config','backend/prisma.config.ts'],
        {env,windowsHide:true,stdio:['ignore','ignore','inherit']})
      assert.equal((await once(job,'exit'))[0],0,'迁移应可重复执行')
    }
    await db.connect()
    assert.equal((await db.query('SELECT * FROM users')).rowCount,0)
    console.log('空库迁移和重复部署通过，未导入用户')
    await start()
    const home=await request('/')
    assert.match(home.headers.get('cache-control'),/no-cache/)
    const html=await home.text()
    assert.match(html,/校易集/)
    const asset=html.match(/src="(\/assets\/[^"]+\.js)"/)[1]
    assert.match((await request(asset)).headers.get('cache-control'),/immutable/)
    assert.equal((await (await request('/api/phone')).json()).url,env.RENDER_EXTERNAL_URL+'/')
    assert.equal((await request('/api/discover')).status,200)
    const account={email:'trial@example.com',password:randomUUID()}
    const register=await request('/api/auth/register','',{...account,campus:'浮山校区',displayName:'测试同学'})
    assert.equal(register.status,201)
    const login=await request('/api/auth/login','',account)
    assert.equal(login.status,200)
    const header=login.headers.get('set-cookie')
    assert(header.includes('Secure')&&header.includes('HttpOnly')&&header.includes('SameSite=Lax'))
    let cookie=header.split(';')[0]
    const ws=new WebSocket(base.replace('http:','ws:')+'/api/live',{
      headers:{cookie,origin:base.replace('http:','https:')},handshakeTimeout:4000
    })
    const [msg]=await once(ws,'message',{signal:AbortSignal.timeout(6000)})
    assert.equal(String(msg),'ready')
    ws.close()
    console.log('网页、缓存、代理 HTTPS、注册登录和实时连接通过')
    const jpeg=await sharp({create:{width:650,height:520,channels:3,background:'#ffda32'}}).jpeg().toBuffer()
    const photo='data:image/jpeg;base64,'+jpeg.toString('base64')
    const published=await request('/api/listings',cookie,{title:'测试课本',description:'教材',price:'3.20',
      location:'东门',category:'TEXTBOOK',condition:'GOOD',image:photo,gallery:[photo]})
    assert.equal(published.status,201)
    const {item}=await published.json()
    assert.equal((await request('/api/center/tickets',cookie,{body:'私密反馈',image:photo})).status,204)
    const secret=(await db.query('SELECT image FROM "Ticket"')).rows[0].image
    assert.equal((await request(secret)).status,404)
    assert.equal((await request(secret,cookie)).status,200)
    assert.equal((await request('/api/auth/profile',cookie,{campus:'浮山校区',displayName:'测试同学',bio:'',avatar:photo},'PATCH')).status,200)
    const {user}=await login.json()
    const granted=await db.query(`WITH granted AS (
      UPDATE users SET role='ADMIN', publishing_paused=false, updated_at=now()
      WHERE id=$1 AND email=$2 AND role='STUDENT' AND NOT banned AND "closedAt" IS NULL
      RETURNING id, email
    ), revoked AS (
      DELETE FROM sessions WHERE user_id IN (SELECT id FROM granted)
    ) SELECT id, email FROM granted`,[user.id,account.email])
    assert.equal(granted.rowCount,1)
    assert.equal((await request('/api/auth/me',cookie)).status,401)
    const again=await request('/api/auth/login','',account)
    assert.equal(again.status,200)
    cookie=again.headers.get('set-cookie').split(';')[0]
    const backup='/api/admin/desk/backups'
    const status=await (await request(backup,cookie)).json()
    assert(status.storage==='postgres'&&status.bytes>0)
    assert.equal((await request(backup,cookie,{})).status,409)
    assert.equal((await request('/api/admin/desk/invites',cookie)).status,409)
    await stop()
    await db.query(`UPDATE "MediaAsset" SET "createdAt"=now()-interval '2 days'`)
    await db.query(`INSERT INTO "MediaAsset" SELECT 'unused',"full",small,"createdAt" FROM "MediaAsset" LIMIT 1`)
    await start()
    const profile=(await (await request('/api/auth/me',cookie)).json()).user
    assert.equal(profile.email,account.email)
    assert.equal((await request(profile.avatar,cookie)).status,200)
    for(const [url,width] of [[item.image,650],[item.gallery[0],650],[item.image+'?size=small',450],[item.image+'?size=blur',25]]){
      const res=await request(url)
      assert.equal(res.status,200)
      assert.equal(res.headers.get('cache-control'),'no-store')
      const meta=await sharp(Buffer.from(await res.arrayBuffer())).metadata()
      assert.equal(meta.width,width)
    }
    const visual=await request('/api/listings/visual',cookie,{photo})
    assert.equal((await visual.json()).items[0].id,item.id)
    assert.equal((await request('/api/listings/'+item.id+'/offline',cookie,{})).status,200)
    assert.equal((await request(item.image)).status,404)
    assert.equal((await request(item.image,cookie)).status,200)
    assert.equal((await db.query('SELECT url FROM "MediaAsset"')).rowCount,4)
    console.log('重启后会话、图集、缩略图、模糊图、以图搜图、私密反馈、后台和孤立图片清理通过')
  }finally{
    try{await stop()}finally{
      await db.end()
      if(created)await admin.query('DROP DATABASE '+name)
      await admin.end()
    }
  }
}
