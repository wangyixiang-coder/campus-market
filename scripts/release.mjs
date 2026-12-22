import {once} from 'node:events'
import {spawn} from 'node:child_process'
import {existsSync,readFileSync,writeFileSync,unlinkSync,mkdirSync} from 'node:fs'
import {setTimeout as wait} from 'node:timers/promises'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {config} from 'dotenv'
import {root,releases,bundle,versions,selectVersion,snapshot} from './snapshot.mjs'
process.chdir(root)
config({quiet:true})
const action=process.argv[2]
const rehearsal=process.env.CAMPUS_MODE==='dev'
if(rehearsal)Object.assign(process.env,{PORT:'3020',CAMPUS_WEB_PORT:'5193',CAMPUS_REHEARSE:'1',CAMPUS_COOKIE:'xyj_rehearsal'})
const web='http://127.0.0.1:'+(process.env.CAMPUS_WEB_PORT||5173)
if(!['publish','rollback','stop'].includes(action))throw Error('请指定 publish、rollback 或 stop')
mkdirSync(releases,{recursive:true})
const lock=join(releases,'release.lock')
const marker=join(releases,'local.pid')
function alive(pid){
  if(!Number.isSafeInteger(pid)||pid<1)return false
  try{process.kill(pid,0);return true}catch{return false}
}
function independent(){
  if(rehearsal)return
  for(const file of ['.campus-friends','.campus-phone']){
    if(!existsSync(file))continue
    const data=readFileSync(file,'utf8')
    const pid=file.endsWith('phone')?JSON.parse(data).pid:Number(data.split(':')[0])
    if(alive(pid))throw Error('手机或好友分享正在运行。为避免新旧版本同时写入，切换前请停止分享。')
  }
}
async function run(args,env={}){
  const child=spawn(process.execPath,args,{windowsHide:true,env:{...process.env,...env},stdio:'inherit'})
  const [code]=await once(child,'exit')
  if(code!==0)throw Error('步骤失败 '+args[0])
}
async function stop(){
  if(!existsSync(marker))return
  const pid=Number(readFileSync(marker,'utf8'))
  unlinkSync(marker)
  for(let n=0;n<50&&alive(pid);n++)await wait(100)
  if(alive(pid))throw Error('本机服务仍在运行，请稍后重试')
}
async function launch(){
  await run(['scripts/start-local.mjs','--no-open'])
  const r=await fetch(web+'/__version',{signal:AbortSignal.timeout(4000)})
  if((await r.json()).version!==versions().current)throw Error('本机版本校验失败')
}
async function switchTo(){
  const old=versions()
  if(action==='stop')return stop()
  independent()
  const next=action==='publish'?'v'+Date.now():old.previous
  if(!next)throw Error('暂无可回退版本')
  if(action==='publish'){
    const staging=join(releases,'stage-'+randomUUID())
    const config=['--config','backend/prisma.config.ts']
    const prisma='node_modules/prisma/build/index.js'
    await run([prisma,'generate',...config])
    await run(['node_modules/typescript/bin/tsc','--noEmit','-p','backend'])
    await run(['node_modules/vue-tsc/bin/vue-tsc.js','--noEmit','-p','frontend'])
    await run(['node_modules/vite/bin/vite.js','build','frontend','--outDir',staging])
    snapshot(next,staging)
    independent()
    await run(['scripts/backup.mjs'])
    await run([prisma,'migrate','deploy',...config])
  }
  await run(['--import','tsx','scripts/local-version.mjs'],{CAMPUS_CHECK_VERSION:next})
  independent()
  const canRestore=existsSync(join(bundle(old.current),'version'))
  await stop()
  try{
    await selectVersion(next,canRestore?old.current:null)
    await launch()
    console.log('本机版本已切换',next,'，未开启分享。')
  }catch(error){
    await stop()
    await selectVersion(old.current,old.previous)
    if(canRestore)await launch()
    throw error
  }
}
if(existsSync(lock)&&!alive(Number(readFileSync(lock,'utf8'))))unlinkSync(lock)
writeFileSync(lock,String(process.pid),{flag:'wx'})
try{await switchTo()}finally{unlinkSync(lock)}
