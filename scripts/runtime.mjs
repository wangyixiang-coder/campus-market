import {existsSync,cpSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {config} from 'dotenv'
import {root,versions,bundle} from './snapshot.mjs'

export {root}
config({path:join(root,'.env'),quiet:true})
process.env.CAMPUS_ROOT=root
export const version=process.env.CAMPUS_CHECK_VERSION||versions().current
const dir=bundle(version)
export const dist=join(dir,'frontend/dist')
export const resource=(...parts)=>join(dir,...parts)
export const ready=existsSync(join(dir,'version'))&&existsSync(join(dist,'index.html'))
function source(){
  if(!ready)throw Error('请先运行 npm run trial:publish 构建本机版本')
  // The pre-release snapshot predates CAMPUS_ROOT. Adapt a copy, leaving the saved version untouched.
  if(version!=='baseline'||existsSync(join(dir,'backend/src/center.ts')))return dir
  const legacy=bundle('baseline-local')
  if(!existsSync(join(legacy,'prepared'))){
    cpSync(join(dir,'backend'),join(legacy,'backend'),{recursive:true})
    for(const [file,before,after] of [
      ['media',"resolve(import.meta.dirname,'../uploads')","resolve(process.env.CAMPUS_DATA||resolve(process.env.CAMPUS_ROOT!,'backend'),'uploads')"],
      ['server',"resolve(import.meta.dirname,'../../scripts/backup.mjs')","resolve(process.env.CAMPUS_ROOT!,'scripts/backup.mjs')"],
      ['phone',"new URL('../../.campus-phone',import.meta.url)","process.env.CAMPUS_ROOT+'/.campus-phone'"]
    ]){
      const path=join(legacy,'backend/src',file+'.ts')
      const data=readFileSync(path,'utf8')
      if(!data.includes(before))throw Error('回退兼容检查失败 '+file)
      writeFileSync(path,data.replace(before,after))
    }
    writeFileSync(join(legacy,'prepared'),'ok')
  }
  return legacy
}
export function loadBackend(module){
  return import(pathToFileURL(join(source(),'backend/src',module+'.ts')).href)
}
