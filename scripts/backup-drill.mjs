import assert from 'node:assert/strict'
import {Client} from 'pg'
import {randomUUID} from 'node:crypto'
import {join,resolve} from 'node:path'
import {mkdir,appendFile,realpath,copyFile} from 'node:fs/promises'
import {root} from './snapshot.mjs'

const url=new URL(process.env.DATABASE_URL)
const data=resolve(root,'.campus-dev')
assert.equal(process.env.CAMPUS_MODE,'dev')
assert.equal(url.pathname,'/campus_market_dev')
assert(['127.0.0.1','localhost'].includes(url.hostname))
assert.equal(resolve(process.env.CAMPUS_DATA),data)
assert.equal(await realpath(data),data)
const key=randomUUID().replaceAll('-','')
const folder=join(data,'drill-'+key)
const mirror=join(folder,'mirror')
await mkdir(folder)
await mkdir(mirror)
process.env.CAMPUS_BACKUP_MIRROR=mirror
const {inventory,backup,restore,verify}=await import('./backup.mjs')
const target='campus_restore_'+key
const source=new Client({connectionString:url.href})
let created=false
async function counts(client){
 const tables=await client.query("SELECT quote_ident(tablename) AS name FROM pg_tables WHERE schemaname='public' ORDER BY tablename")
 const results={}
 for(const {name} of tables.rows)results[name]=(await client.query('SELECT count(*) AS n FROM public.'+name)).rows[0].n
 return results
}
await source.connect()
try{
 const before=await counts(source)
 const stamp=await backup()
 const copy=join(mirror,stamp)
 const output=join(folder,'recovered')
 const list=await verify(copy)
 assert(list.some(([path])=>path.startsWith('uploads/')))
 await restore(stamp,target,mirror,output,()=>{created=true})
 url.pathname='/'+target
 const dest=new Client({connectionString:url.href})
 await dest.connect()
 try{assert.deepEqual(await counts(dest),before)}finally{await dest.end()}
 assert.deepEqual(await inventory(output),await inventory(join(data,'uploads')))
 console.log('已核对',Object.keys(before).length,'张表的行数及',list.length-1,'个上传文件')
 // Simulate a damaged copy without changing either backup.
 const bad=join(folder,stamp)
 await mkdir(bad)
 await copyFile(join(copy,'manifest.json'),join(bad,'manifest.json'))
 await appendFile(join(bad,'market.dump'),'drill')
 await assert.rejects(restore(stamp,target,folder,output),/备份校验失败/)
 console.log('损坏副本已在建库前拒绝，镜像保留在',mirror)
}finally{
 try{if(created)await source.query('DROP DATABASE "'+target+'"')}finally{await source.end()}
}
