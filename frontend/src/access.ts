import {api} from './api'
export const local=['127.0.0.1','localhost','[::1]'].includes(location.hostname)
export async function address(){
  if(!local)return {url:location.origin+'/',fixed:''}
  return api<{url:string|null;fixed?:string}>('phone')
}
