import {config} from 'dotenv'
import {spawn} from 'node:child_process'
import {mkdir,cp,stat,access,rename,readdir,writeFile,readFile,realpath} from 'node:fs/promises'
import {resolve,join,isAbsolute,relative,sep} from 'node:path'
import {fileURLToPath} from 'node:url'
import {once} from 'node:events'
import {createReadStream} from 'node:fs'
import {randomUUID,createHash} from 'node:crypto'
const root=process.env.CAMPUS_ROOT||fileURLToPath(new URL('../',import.meta.url))
config({path:join(root,'.env'),quiet:true})
const base=join(process.env.CAMPUS_DATA||root,'.campus-backups')
const source=new URL(process.env.DATABASE_URL)
const db=decodeURIComponent(source.pathname.slice(1))
function exec(cmd,args){
 const child=spawn(cmd,args,{windowsHide:true,stdio:['ignore','ignore','inherit'],env:{...process.env,
 PGHOST:source.hostname,PGPORT:source.port||'5432',PGUSER:decodeURIComponent(source.username),PGPASSWORD:decodeURIComponent(source.password)}})
 return once(child,'exit').then(([code])=>{if(code!==0)throw new Error(cmd+' 执行失败')})
}
const mirror=process.env.CAMPUS_BACKUP_MIRROR?.trim()
const uploads=join(process.env.CAMPUS_DATA||join(root,'backend'),'uploads')
export async function inventory(dir,prefix=''){
 const entries=[]
 for(const ent of await readdir(join(dir,prefix),{withFileTypes:true})){
   const path=prefix+ent.name
   if(path==='manifest.json')continue
   if(ent.isDirectory())entries.push(...await inventory(dir,path+'/'))
   else if(ent.isFile()){
     const hash=createHash('sha256')
     for await(const chunk of createReadStream(join(dir,path)))hash.update(chunk)
     entries.push([path,hash.digest('hex')])
   }else throw Error('备份目录含不支持的链接')
 }
 return entries.sort(([a],[b])=>a<b?-1:a>b?1:0)
}
export async function verify(dir,expected){
 const manifest=JSON.parse(await readFile(join(dir,'manifest.json'),'utf8'))
 if((expected&&JSON.stringify(expected)!==JSON.stringify(manifest))||
    JSON.stringify(await inventory(dir))!==JSON.stringify(manifest))throw Error('备份校验失败')
 return manifest
}
async function publish(dir,base,stamp){
 // Windows indexers can briefly hold handles after copying the uploads.
 for(let retry=0;;retry++){
   try{await rename(dir,join(base,stamp));break}
   catch(error){
     if(process.platform!=='win32'||!['EPERM','EBUSY','EACCES'].includes(error.code)||retry>=6)throw error
     await new Promise(resolve=>setTimeout(resolve,100*2**retry))
   }
 }
}
function inside(parent,child){
 const path=relative(parent,child)
 return !isAbsolute(path)&&path!=='..'&&!path.startsWith('..'+sep)
}
async function replicate(stamp){
 if(!isAbsolute(mirror))throw Error('备份镜像请配置已挂载目录的绝对路径')
 const dest=await realpath(mirror)
 for(const local of [base,uploads]){
   const path=await realpath(local).catch(e=>{if(e.code!=='ENOENT')throw e;return resolve(local)})
   if(inside(path,dest)||inside(dest,path))throw Error('镜像与源目录必须独立')
 }
 const src=join(base,stamp)
 const expected=await verify(src)
 for(let attempt=0;;attempt++){
   try{
     const temp=join(dest,'.building-'+randomUUID())
     await cp(src,temp,{recursive:true,errorOnExist:true,force:false})
     await verify(temp,expected)
     await publish(temp,dest,stamp)
     return
   }catch(e){
     if(attempt>=1)throw e
     await new Promise(done=>setTimeout(done,500))
   }
 }
}
export async function backup(daily=false){
 await mkdir(base,{recursive:true})
 const stamp=new Date().toISOString().replace(/[:.]/g,'-')
 if(daily){
   const today=(await readdir(base)).filter(f=>f.startsWith(stamp.slice(0,10))).sort().at(-1)
   if(today){
     if(!mirror)return
     const last=await readFile(join(base,'last.json'),'utf8').then(JSON.parse).catch(()=>null)
     if(last?.ok&&last.mirror&&last.name===today)return
   }
 }
 const dir=join(base,'.building-'+randomUUID())
 await mkdir(dir)
 const file=join(dir,'market.dump')
 await exec('pg_dump',['--format=custom','--no-owner','--no-privileges','--file',file,db])
 await exec('pg_restore',['--list',file])
 if(await stat(uploads).catch(e=>{if(e.code!=='ENOENT')throw e;return false}))await cp(uploads,join(dir,'uploads'),{recursive:true})
 await writeFile(join(dir,'manifest.json'),JSON.stringify(await inventory(dir)))
 await publish(dir,base,stamp)
 if(mirror)await replicate(stamp)
 return stamp
}
export async function restore(name,target,folder=base,output=uploads,created=()=>{}){
 if(!/^\d{4}-[\dT-]+Z$/.test(name??'')||!/^campus_restore_[a-z0-9_]{1,40}$/.test(target??'')||target===db)
   throw new Error('请指定备份目录名和全新数据库名 campus_restore_开头')
 const dir=join(folder,name)
 const file=join(dir,'market.dump')
 await access(file)
 const hasManifest=await access(join(dir,'manifest.json')).then(()=>true,e=>{if(e.code!=='ENOENT')throw e;return false})
 if(hasManifest||folder!==base)await verify(dir)
 else console.warn('旧版备份无清单，仅执行 PostgreSQL 格式检查')
 await exec('pg_restore',['--list',file])
 await exec('createdb',['--maintenance-db',db,target])
 created()
 await exec('pg_restore',['--single-transaction','--exit-on-error','--no-owner','--no-privileges','--dbname',target,file])
 if(await stat(join(dir,'uploads')).catch(e=>{if(e.code!=='ENOENT')throw e;return false}))await cp(join(dir,'uploads'),output,{recursive:true,force:false})
 console.log('已恢复到新库',target)
}
if(resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 if(process.argv[2]==='restore-mirror'){
   if(!mirror||!isAbsolute(mirror))throw Error('请配置备份镜像目录')
   await restore(process.argv[3],process.argv[4],mirror)
 }
 else if(process.argv[2]==='restore')await restore(process.argv[3],process.argv[4])
 else {
   const record=(ok,name)=>writeFile(join(base,'last.json'),JSON.stringify({ok,name,at:new Date(),mirror:!!mirror}))
   try{
     const name=await backup(process.argv[2]==='daily')
     if(name){await record(true,name);console.log('备份完成',name)}
   }catch(e){await record(false,null);throw e}
 }
}
