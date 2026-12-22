import type {Position} from './qduPlaces'
export type {Position} from './qduPlaces'
export function campusCenter(index:number):Position{
  const centers:Position[]=[[120.42235,36.0722],[120.47815,36.11524],[120.3419,36.07925]]
  return centers[index]
}
const rad=Math.PI/180
const mercator=(lat:number)=>Math.asinh(Math.tan(Math.min(85,Math.max(-85,lat))*rad))/rad
export function offset(center:Position,point:Position,zoom:number):Position{
  const scale=256*2**zoom/360
  return [(point[0]-center[0])*scale,(mercator(center[1])-mercator(point[1]))*scale]
}
export function fromOffset(center:Position,x:number,y:number,zoom:number):Position{
  const scale=360/(256*2**zoom)
  return [center[0]+x*scale,Math.atan(Math.sinh((mercator(center[1])-y*scale)*rad))/rad]
}
export function distance(a:Position,b:Position){
  const h=Math.sin((a[1]-b[1])*rad/2)**2+Math.cos(a[1]*rad)*Math.cos(b[1]*rad)*Math.sin((a[0]-b[0])*rad/2)**2
  return Math.round(12742000*Math.asin(Math.min(1,Math.sqrt(h))))
}
// Approximate direction and extra straight-line distance via pickup and drop-off.
export function detour(start:Position,end:Position,pick:Position,drop:Position){
  const length=distance(start,end)
  const extra=Math.max(0,distance(start,pick)+distance(pick,drop)+distance(drop,end)-length)
  const [x,y]=offset(start,end,18),[dx,dy]=offset(pick,drop,18)
  const forward=x*dx+y*dy>=0
  return {extra,forward,recommended:length>0&&forward&&extra<=Math.max(150,length*.4)}
}
export function metres(m:number){
  return m>=1000?(m/1000).toFixed(1)+' 公里':Math.max(10,Math.round(m/10)*10)+' 米'
}
// Browser WGS84 to AMap GCJ-02. Only use this local approximation around Qingdao.
export function qingdaoPosition(lng:number,lat:number):Position{
  if(lng<119||lng>122||lat<35||lat>38)return [lng,lat]
  const x=lng-105,y=lat-35
  const wave=(a:number,b:number,t:number)=>(a*Math.sin(Math.PI*t)+b*Math.sin(Math.PI*t/3))*2/3
  const high=wave(20,20,6*x)
  const north=-100+2*x+3*y+.2*y*y+.1*x*y+.2*Math.sqrt(Math.abs(x))+high+wave(20,40,y)+(160*Math.sin(Math.PI*y/12)+320*Math.sin(Math.PI*y/30))*2/3
  const east=300+x+2*y+.1*x*x+.1*x*y+.1*Math.sqrt(Math.abs(x))+high+wave(20,40,x)+(150*Math.sin(Math.PI*x/12)+300*Math.sin(Math.PI*x/30))*2/3
  const e=.006693421622965943,a=6378245,cos=Math.cos(lat*rad)
  const v=1-e*Math.sin(lat*rad)**2
  return [lng+east*Math.sqrt(v)/(a*cos*rad),lat+north*v**1.5/(a*(1-e)*rad)]
}
export function viewUrl([lng,lat]:Position,zoom:number){
  return 'https://www.amap.com/ssr/embed/view?'+new URLSearchParams({lng:lng.toFixed(6),lat:lat.toFixed(6),zoom:String(zoom),platform:'pc',src:'xiaoyiji'})
}

export const walk=(m:number)=>Math.max(1,Math.ceil(m*1.25/75))+' 分钟'
