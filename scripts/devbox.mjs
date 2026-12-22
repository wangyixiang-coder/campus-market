import {Client} from 'pg'
import {config} from 'dotenv'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {existsSync, mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {root} from './snapshot.mjs'
process.chdir(root)
config({quiet:true})
const source=new URL(process.env.DATABASE_URL)
const name='campus_market_dev'
if(!['127.0.0.1','localhost'].includes(source.hostname)||source.pathname==='/'+name)throw Error('开发库必须与本机试用库分开')
const path=join(root,'.campus-dev')
mkdirSync(path,{recursive:true})
const db=new Client({connectionString:source.href})
await db.connect()
try{
  const {rowCount}=await db.query('SELECT 1 FROM pg_database WHERE datname=$1',[name])
  if(!rowCount){
    await db.query('CREATE DATABASE campus_market_dev')
    writeFileSync(join(path,'owner'),name)
  }else if(!existsSync(join(path,'owner'))||readFileSync(join(path,'owner'),'utf8')!==name)throw Error('已存在同名库，无法确认归属')
}finally{await db.end()}
source.pathname='/'+name
Object.assign(process.env,{DATABASE_URL:source.href,CAMPUS_MODE:'dev',CAMPUS_ROOT:root,CAMPUS_DATA:path,CAMPUS_BACKUP:'off',
  PORT:'3010',CAMPUS_WEB_PORT:'5183',CAMPUS_COOKIE:'xyj_dev',NODE_ENV:'development'})
process.env.CAMPUS_BACKUP_MIRROR=''
delete process.env.CAMPUS_PUBLIC_URL
// Keep credentials of the shared site out of development and browser tests.
for(const field of ['SMTP_HOST','SMTP_FROM','SMTP_USER','SMTP_PASS','SMTP_PORT']){
  process.env[field]=process.env['DEV_'+field]||''
}
const [command,...args]=process.argv.slice(2)
async function run(...args){
  const child=spawn(process.execPath,args,{stdio:'inherit',windowsHide:true})
  const [code]=await once(child,'exit')
  if(code!==0)process.exit(code||1)
}
if(!command||command==='prepare'){
  await run('node_modules/prisma/build/index.js','migrate','deploy','--config','backend/prisma.config.ts')
  await run('node_modules/prisma/build/index.js','generate','--config','backend/prisma.config.ts')
  if(!existsSync(join(path,'seeded'))){
    await run('--import','tsx','backend/prisma/seed.ts')
    writeFileSync(join(path,'seeded'),'1')
  }
}
if(!command||command==='start')await run('scripts/start-local.mjs',...args)
else if(command!=='prepare')await run(command,...args)
