import {computed,ref,watch,onUnmounted,type Ref} from 'vue'
import {quiet} from './motion'
import {offset,fromOffset,viewUrl,type Position} from './geo'

const limit=(value:number)=>Math.max(13,Math.min(19,value))
type Camera={center:Position;zoom:number}
export function useMapCamera(frame:Ref<HTMLElement|undefined>,initial:Position){
  const width=ref(330),height=ref(350)
  const resize=new ResizeObserver(([entry])=>{
    width.value=entry.contentRect.width
    height.value=entry.contentRect.height
  })
  watch(frame,el=>{if(el)resize.observe(el)})
  const camera=ref<Camera>({center:initial,zoom:15})
  const base=ref(camera.value)
  const url=computed(()=>viewUrl(base.value.center,base.value.zoom))
  const zoom=computed(()=>camera.value.zoom)
  const pointers=new Map<number,Position>()
  let timer=0,flight=0
  let destination:Camera|undefined
  function interrupt(){
    cancelAnimationFrame(flight)
    flight=0
    destination=undefined
  }
  function fly(center:Position,level:number){
    const start=camera.value,end=limit(level)
    if(quiet()||!frame.value||pointers.size)return move(center,end)
    const [x,y]=offset(start.center,center,start.zoom)
    if(Math.hypot(x,y)<1&&Math.abs(start.zoom-end)<.01)return move(center,end)
    interrupt();clearTimeout(timer)
    destination={center,zoom:end}
    const time=performance.now()
    const duration=Math.min(420,240+Math.hypot(x,y)*.45)
    function tick(now:number){
      const t=Math.min(1,Math.max(0,(now-time)/duration))
      if(t===1||quiet()){move(center,end,0);return}
      const u=t*t*(3-2*t)
      camera.value={center:fromOffset(start.center,x*u,y*u,start.zoom),zoom:start.zoom+(end-start.zoom)*u}
      flight=requestAnimationFrame(tick)
    }
    flight=requestAnimationFrame(tick)
  }
  // Transform the existing AMap view during gestures. Request the settled viewport only.
  function move(center:Position,level:number,delay=140){
    interrupt()
    camera.value={center,zoom:limit(level)}
    clearTimeout(timer)
    if(!pointers.size)timer=window.setTimeout(()=>{base.value=camera.value},delay)
  }
  const transform=computed(()=>{
    const [x,y]=offset(camera.value.center,base.value.center,zoom.value)
    return 'translate('+x+'px,'+y+'px) scale('+2**(zoom.value-base.value.zoom)+')'
  })
  function xy(position:Position){
    const [x,y]=offset(camera.value.center,position,zoom.value)
    return {x:x+width.value/2,y:y+height.value/2}
  }
  function fit(positions:Position[],fallback:Position){
    if(!positions.length){move(fallback,16);return}
    const lng=positions.map(p=>p[0]),lat=positions.map(p=>p[1])
    const center:Position=[(Math.min(...lng)+Math.max(...lng))/2,(Math.min(...lat)+Math.max(...lat))/2]
    let level=19
    while(level>13){
      const [x,y]=offset(center,[Math.max(...lng),Math.max(...lat)],level)
      if(Math.abs(x)*2<=width.value-112&&Math.abs(y)*2<=height.value-132)break
      level--
    }
    move(center,level)
  }
  function local(e:MouseEvent):Position{
    const rect=frame.value!.getBoundingClientRect()
    return [e.clientX-rect.left-rect.width/2,e.clientY-rect.top-rect.height/2]
  }
  const project=([x,y]:Position)=>fromOffset(camera.value.center,x,y,zoom.value)
  function changeZoom(step:number,at:Position=[0,0]){
    const level=limit(Math.round(step&&destination?destination.zoom:zoom.value)+step)
    const center=fromOffset(project(at),-at[0],-at[1],level)
    if(step)fly(center,level)
    else move(center,level)
  }
  function key(e:KeyboardEvent){
    if(e.target!==frame.value)return
    const steps:Record<string,Position>={ArrowLeft:[-75,0],ArrowRight:[75,0],ArrowUp:[0,-75],ArrowDown:[0,75]}
    if(steps[e.key])move(project(steps[e.key]),zoom.value)
    else if(['+','=','-'].includes(e.key))changeZoom(e.key==='-'?-1:1)
    else return
    e.preventDefault()
  }
  let moved=false,origin:Position=[0,0],startZoom=0,separation=0,anchor:Position=[0,0]
  function gesture(){
    const [a,b]=pointers.values()
    const mid:Position=b?[(a[0]+b[0])/2,(a[1]+b[1])/2]:a
    return {mid,gap:b?Math.max(1,Math.hypot(a[0]-b[0],a[1]-b[1])):1}
  }
  function start(){
    const {mid,gap}=gesture()
    origin=mid
    anchor=project(mid)
    startZoom=zoom.value
    separation=gap
  }
  function down(e:PointerEvent){
    if(e.button!==0||pointers.size>=2)return
    if(flight)move(camera.value.center,Math.round(zoom.value))
    moved=pointers.size>0
    pointers.set(e.pointerId,local(e))
    const element=e.target as Element
    element.setPointerCapture(e.pointerId)
    start()
  }
  function drag(e:PointerEvent){
    if(!pointers.has(e.pointerId))return
    pointers.set(e.pointerId,local(e))
    const {mid,gap}=gesture()
    if(!moved&&Math.hypot(mid[0]-origin[0],mid[1]-origin[1])<5)return
    moved=true
    const next=limit(startZoom+Math.log2(gap/separation))
    move(fromOffset(anchor,-mid[0],-mid[1],next),next)
  }
  function up(e:PointerEvent){
    if(!pointers.delete(e.pointerId))return
    if(pointers.size)start()
    else if(moved)changeZoom(0,local(e))
  }
  function preventAfterDrag(e:MouseEvent){
    if(moved&&e.detail&&!(e.target as Element).closest('.zoom-buttons')){e.stopPropagation();e.preventDefault()}
  }
  function wheel(e:WheelEvent){
    if(!e.deltaY)return
    changeZoom(e.deltaY<0?1:-1,local(e))
  }
  onUnmounted(()=>{interrupt();clearTimeout(timer);resize.disconnect()})
  return {width,height,zoom,transform,url,xy,project,local,move,fly,fit,changeZoom,
    down,drag,up,preventAfterDrag,wheel,key}
}
