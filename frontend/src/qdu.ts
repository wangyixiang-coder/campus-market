import {reactive} from 'vue'
import {api} from './api'
import {directory,campuses,bounds,type Position} from './qduPlaces'
export {campuses}
export const addresses=['宁夏路308号','松岭路93号','登州路38号']
export const regions=directory.map(zones=>zones.map(z=>z.name))
const aliases:Record<string,string>={
  西院图文中心:'守真楼',西院1号教学楼:'守智楼 西1教 西一教',西院2号教学楼:'守慧楼 西2教 西二教',
  东院1号教学楼:'敏正楼 东1教 东一教',东院2号教学楼:'思正楼 东2教 东二教',
  东院3号教学楼:'笃正楼 东3教 东三教',东院4号教学楼:'学正楼 东4教 东四教',
  东院图书馆:'品正楼 东院图文中心',西院1号实验楼:'守义楼',西院2号实验楼:'守信楼',西院3号实验楼:'守实楼',
  西院大学生活动中心:'守礼楼',图书馆:'青大图书馆',餐厅楼:'校区餐厅',
  浩园入口:'浩园西门',东院门口:'东院南门',校门:'松山南门',体育场入口:'体育场西北门',剑湖:'千剑湖',
  体育馆:'第一体育馆',剧院:'青大剧院',滢园宿舍区入口:'滢园西门',泓园宿舍区入口:'泓园北门',
  '5号公寓前':'西院5号学生公寓',东校区门诊部:'校医院',西院1号门:'西院一号门'
}

export type Point={
  entrance?:string;image?:string;c:number;z:number;zone:string;name:string;full:string;alias:string;tag:string;position?:Position;custom?:boolean
}
function category(name:string){
  if(/门$|入口$|门口$/.test(name))return '出入口'
  if(/餐厅|食堂/.test(name))return '餐饮'
  if(/体育场|体育馆|球场|球馆|健身房/.test(name))return '运动'
  if(/公寓|宿舍|生活区|浴室|驿站|快递|医院|门诊|邮政|书店|服务|警务|超市|购物中心|广场|纪念钟|植物园|曦园|情人坡|剑湖|(?:园|北院)\d+号楼/.test(name))return '生活'
  return '教学'
}
export const allPoints:Point[]=reactive(directory.flatMap((zones,c)=>zones.flatMap(({name:zone,places},z)=>
  places.map(([name,lng,lat]):Point=>({
    c,z,zone,name,alias:aliases[name]||'',full:campuses[c]+' · '+name,tag:category(name),
    position:lng===undefined||lat===undefined?undefined:[lng,lat]
  }))
))) as Point[]
export async function loadCorrections(){
  try{
    const rows=await api<{place:string;lng:number;lat:number;entrance?:string;image?:string}[]>('center/points')
    for(const row of rows){
      const point=allPoints.find(p=>p.full===row.place)
      if(point&&customPoint(point.c,[row.lng,row.lat]))Object.assign(point,{position:[row.lng,row.lat],image:row.image,entrance:row.entrance})
    }
  }catch{/* Offline browsing keeps the built-in AMap reference points. */}
}
export const campusOf=(s='')=>campuses.findIndex(c=>s.includes(c.slice(0,-2)))
// A custom point is a deliberately shared meeting place. It never comes from geolocation.
// Use the same stable address prefix in the form, delivery card and marketplace query.
export function customPoint(c:number,[lng,lat]:Position):Point|undefined{
  if(!bounds[c])return
  const [west,south,east,north]=bounds[c]
  if(!(lng>=west&&lng<=east&&lat>=south&&lat<=north))return
  const name='地图选点（'+lng.toFixed(6)+','+lat.toFixed(6)+'）'
  return {c,z:-1,zone:'地图选点',name,full:campuses[c]+' · '+name,tag:'自选',alias:'',
    position:[+lng.toFixed(6),+lat.toFixed(6)],custom:true}
}
const sorted=[...allPoints].sort((a,b)=>b.full.length-a.full.length)
export function pointOf(s:string):Point|undefined{
  const match=/^(.+?校区) · 地图选点（(120\.\d{6}),(36\.\d{6})）/.exec(s)
  if(match)return customPoint(campuses.indexOf(match[1]),[+match[2],+match[3]])
  return sorted.find(p=>s.startsWith(p.full))
}
export function suggestFee(a:string,b:string,size:string){
  const x=pointOf(a),y=pointOf(b)
  const same=x&&y&&x.c===y.c&&(x.full===y.full||(!x.custom&&!y.custom))
  const range=!same?'自填地点':x.full===y.full?'同一地点':x.z===y.z?'同片区':'跨片区'
  const base=!same?3:x.full===y.full?1:x.z===y.z?2:4
  const extra=size==='小件'?0:size==='中件'?1:3
  return {range,base,extra,cost:base+extra}
}
export function routeMatch(route:string,a:string,b:string){
  const index=(s:string)=>{
    const p=pointOf(s)
    const keys=p?[p.name,...p.alias.split(' ')]:[s.trim().split(/[ ·]/).pop()!]
    return keys.reduce((best,key)=>{const pos=key?route.indexOf(key):-1;return pos<0?best:best<0?pos:Math.min(pos,best)},-1)
  }
  const from=index(a),to=index(b)
  return from>=0&&to>from?2:from>=0||to>=0?1:0
}

export function lookup(value:string){
  const c=campusOf(value)
  if(c<0)return
  const point=pointOf(value)
  // Never send a seller's free text, contact details or delivery notes to AMap.
  const name='青岛大学'+campuses[c]+(point?' '+(point.custom?'交接点':point.name):'')
  const base={src:'xiaoyiji',callnative:'0'}
  if(point?.position)return 'https://uri.amap.com/marker?'+new URLSearchParams({
    ...base,position:point.position.join(','),coordinate:'gaode',name
  })
  return 'https://uri.amap.com/search?'+new URLSearchParams({...base,keyword:name,city:'青岛市',view:'map'})
}
