import {cpSync,existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {fileURLToPath} from 'node:url'

export const root=fileURLToPath(new URL('../',import.meta.url))
export const releases=join(root,process.env.CAMPUS_MODE==='dev'?'.campus-dev/releases':'.campus-releases')
export function bundle(id) {
  if(!/^[a-z0-9-]+$/.test(id))throw Error('版本名无效')
  return join(releases,id)
}
export function snapshot(id,dist='frontend/dist'){
  const dir=bundle(id)
  if(existsSync(dir))throw Error('该版本已存在')
  if(!existsSync(resolve(root,dist,'index.html')))throw Error('尚未构建页面')
  mkdirSync(dir,{recursive:true})
  for(const f of ['backend/src','backend/package.json','backend/prisma','frontend/src/brand.svg','scripts/friends.mjs','scripts/invitations.mjs','scripts/friends-hosts','scripts/friends-gate.html','scripts/backup.mjs']){
    cpSync(join(root,f),join(dir,f),{recursive:true})
  }
  cpSync(resolve(root,dist),join(dir,'frontend/dist'),{recursive:true})
  writeFileSync(join(dir,'version'),id)
}
export function versions(){
  const path=join(releases,'current.json')
  return existsSync(path)?JSON.parse(readFileSync(path,'utf8')):{current:'baseline'}
}
export function selectVersion(current,previous){
  const tmp=join(releases,randomUUID())
  writeFileSync(tmp,JSON.stringify({current,previous}))
  return import('node:fs').then(fs=>fs.renameSync(tmp,join(releases,'current.json')))
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)&&!existsSync(bundle('baseline'))){
  snapshot('baseline')
  await selectVersion('baseline',null)
  console.log('已保存当前试用版')
}
