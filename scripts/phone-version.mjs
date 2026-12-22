import {loadBackend,version} from './runtime.mjs'
if(process.env.CAMPUS_MODE==='dev'||version==='baseline')throw Error('请发布支持同网访问的版本')
await loadBackend('share')
