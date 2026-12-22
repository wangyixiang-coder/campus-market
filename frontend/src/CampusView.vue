<script setup lang="ts">
import {computed,ref,watch,onUnmounted} from 'vue'
import {quiet,play} from './motion'
import {campusCenter,distance,metres,type Position} from './geo'
import {campuses,customPoint,lookup,pointOf,type Point} from './qdu'
import {useMapCamera} from './useMapCamera'

const props=defineProps<{
  origin?:string;destination?:string;accuracy?:number;heat?:boolean;campus:number;place:string;points:Point[];here?:Position;centerHere:boolean;manual:boolean;correcting?:boolean;suggested?:Position
  counts:Record<string,number>;prices?:Record<string,number>;browsing?:boolean;failed:boolean
}>()
const emit=defineEmits<{choose:[value:string];pin:[position:Position];manual:[]}>()
const current=computed(()=>pointOf(props.place))
const frame=ref<HTMLElement>()
const {width,height,zoom,transform,url,xy,local,project,fit,move,fly,changeZoom,
  down,drag,up,preventAfterDrag,wheel,key}=useMapCamera(frame,campusCenter(props.campus))
const retry=ref(0),slow=ref(false)
let timer=0
watch([url,retry],()=>{
  slow.value=false
  clearTimeout(timer)
  timer=window.setTimeout(()=>{slow.value=true},8500)
},{immediate:true})
function loaded(){clearTimeout(timer);slow.value=false}
onUnmounted(()=>clearTimeout(timer))

const endpoints=computed(()=>{
  if(!props.origin||!props.destination||props.manual||props.centerHere||props.place!==props.destination)return
  const a=pointOf(props.origin),b=pointOf(props.destination)
  if(!a?.position||!b?.position||a.c!==props.campus||b.c!==a.c||distance(a.position,b.position)<1)return
  return {a:a.position,b:b.position}
})
const segment=computed(()=>{
  const ends=endpoints.value
  if(ends)return {a:xy(ends.a),b:xy(ends.b)}
})
const positions=computed(()=>props.points.flatMap(p=>p.position?[p.position]:[]))
const candidate=ref<Point>(),cluster=ref<Point[]>([]),warning=ref('')
function dismiss(){
  candidate.value=undefined
  cluster.value=[]
  warning.value=''
}
function reset(){
  dismiss()
  if(props.centerHere&&props.here)fly(props.here,18)
  else if(endpoints.value)fit([endpoints.value.a,endpoints.value.b],endpoints.value.a)
  else if(current.value?.position)fly(current.value.position,19)
  else fit(positions.value,campusCenter(props.campus))
}
watch([()=>props.place,()=>props.campus,()=>props.here,()=>props.centerHere,endpoints,positions,width,height],reset,{immediate:true})
watch(()=>props.manual,dismiss)
const diameter=computed(()=>{
  if(!props.here||!props.accuracy)return 0
  const [x,y]=props.here
  return Math.min(5000,Math.abs(xy([x,y+props.accuracy/111320]).y-xy([x,y]).y)*2)
})
const dot=computed(()=>props.here?xy(props.here):null)
const draft=computed(()=>props.suggested?xy(props.suggested):candidate.value?.position?xy(candidate.value.position):null)
const css=(v:{x:number;y:number})=>({left:v.x+'px',top:v.y+'px'})
type Group={x:number;y:number;points:Point[];minimum?:number;total:number;chosen:boolean}
const groups=computed(()=>{
  const result:Group[]=[]
  if(props.manual)return result
  const priority=(p:Point)=>p.full===props.place?3:props.counts[p.full]?2:/餐饮|运动|出入口/.test(p.tag)?1:0
  for(const p of [...props.points].sort((a,b)=>priority(b)-priority(a))){
    if(!p.position)continue
    const {x,y}=xy(p.position)
    if(x<0||x>width.value||y<0||y>height.value)continue
    const price=props.prices?.[p.full]
    const near=result.find(g=>Math.abs(g.x-x)<(g.minimum!=null||price!=null?78:37)&&Math.abs(g.y-y)<37)
    const group:Group=near??{x,y,points:[],total:0,chosen:p.full===props.place}
    if(!near)result.push(group)
    group.points.push(p)
    if(price!=null)group.minimum=Math.min(group.minimum??Infinity,price)
    group.total+=props.counts[p.full]||0
  }
  return result
})
// Track membership, not just index. Only animate a change of group, never a pan.
watch(groups,(next,old)=>{
  const host=frame.value
  if(!host||quiet()||!old.length||!next.length)return
  const origins=new Map<string,Group>()
  for(const group of old)for(const p of group.points)origins.set(p.full,group)
  const tags=host.querySelectorAll<HTMLElement>('.location-tag')
  next.forEach((g,n)=>{
    const tag=tags[n],from=origins.get(g.points[0].full)
    if(!tag||!from||from.points.length===g.points.length)return
    const merged=from.points.length<g.points.length
    const dx=from.x-g.x,dy=from.y-g.y
    play(tag,'map-group',[{translate:dx+'px '+dy+'px',scale:merged?1.16:.52,opacity:.65},{translate:'0 0',scale:1,opacity:1}],190)
    if(!merged)return
    const sources=new Set(g.points.map(p=>origins.get(p.full)))
    for(const source of sources){
      if(!source||source===from||Math.hypot(source.x-g.x,source.y-g.y)>90)continue
      const ghost=document.createElement('i')
      ghost.className='merging-pin'
      ghost.setAttribute('aria-hidden','true')
      Object.assign(ghost.style,css(g))
      host.append(ghost)
      const a=play(ghost,'map-merge',[{translate:(source.x-g.x)+'px '+(source.y-g.y)+'px'},{translate:'0 0',scale:.3,opacity:0}],175)
      if(a)a.oncancel=a.onfinish=()=>ghost.remove()
      else ghost.remove()
    }
  })
},{flush:'post'})
function select(group:Group){
  dismiss()
  if(group.points.length===1)choose(group.points[0])
  else cluster.value=group.points
}
function choose(p:Point){
  dismiss()
  if(p.full===props.place&&p.position)fly(p.position,19)
  emit('choose',p.full)
}
function expand(){
  fit(cluster.value.map(p=>p.position!),campusCenter(props.campus))
  dismiss()
}
watch(zoom,()=>{cluster.value=[]})
function pin(e:MouseEvent){
  dismiss()
  const position=project(local(e))
  if(props.manual){emit('pin',position);return}
  const point=customPoint(props.campus,position)
  if(!point){
    warning.value='这里超出了所选校区附近的范围，请切换校区或回到校区内。'
    return
  }
  if(zoom.value<18){move(position,18);return}
  candidate.value=point
}
function countLabel(group:Group){
  return group.points.map(p=>p.name).join('、')+(props.browsing&&!props.failed?'，在售 '+group.total+' 件'+(group.minimum!=null?'，¥'+group.minimum+' 起':''):'')
}
</script>
<template>
  <div class="view-frame" ref="frame" :class="{manual}" tabindex="0" role="region"
    :aria-label="campuses[campus]+'地图，可用方向键平移、加减号缩放'" :data-zoom="Math.round(zoom)"
    @keydown="key" @keydown.esc.stop="dismiss" @wheel.prevent="wheel"
    @pointerdown="down" @pointermove="drag" @pointerup="up" @pointercancel="up"
    @click.capture="preventAfterDrag">
    <iframe :key="url+'-'+retry" :title="'高德地图 · '+place" :src="url" tabindex="-1"
      :style="{transform}" referrerpolicy="strict-origin-when-cross-origin" @load="loaded"></iframe>
    <template v-if="heat&&!manual">
      <span v-for="g in groups.filter(g=>g.total)" :key="'heat-'+g.points[0].full" class="heat-glow" :style="{...css(g),width:Math.min(185,68+g.total*18)+'px',opacity:Math.min(.96,.45+g.total*.12)}"></span>
    </template>
    <svg class="handoff-line" v-if="segment" :key="origin+'-'+destination" aria-hidden="true">
      <line v-for="n in 2" :key="n" :x1="segment.a.x" :y1="segment.a.y" :x2="segment.b.x" :y2="segment.b.y" pathLength="1"/>
    </svg>
    <div class="tap-area" @click="pin"></div>
    <a v-if="!manual" class="amap-open" :href="lookup(place)" aria-label="在高德地图中打开" target="_blank" rel="noreferrer" @pointerdown.stop></a>
    <button v-for="g in groups" :key="g.points[0].full" type="button" class="location-tag"
      :class="{chosen:g.chosen}" :style="css(g)"
      :title="countLabel(g)" :aria-label="countLabel(g)" @click="select(g)">
      <span v-if="g.points.length>1" class="group-count">{{g.points.length}}</span>
      <span v-else class="pin" aria-hidden="true"></span>
      <b class="min-bubble" v-if="g.minimum!=null">¥{{g.minimum}} 起</b><b v-else-if="g.total">{{g.total}}</b>
      <span v-if="g.chosen" class="pin-label">{{g.points[0].custom?'交接点':g.points[0].name}}</span>
    </button>
    <template v-if="segment">
      <span class="end-tag pickup" :style="css(segment.a)" aria-hidden="true">取</span>
      <span class="end-tag" :style="css(segment.b)" aria-hidden="true">送</span>
    </template>
    <span v-if="dot&&diameter" class="accuracy" :style="{...css(dot),width:diameter+'px',height:diameter+'px'}"></span>
    <span v-if="dot" class="my-dot" :class="{centered:centerHere}" role="img" aria-label="我的位置" :style="css(dot)"></span>
    <span v-if="draft" class="draft" role="img" aria-label="待确认的交接点" :style="css(draft)">＋</span>
    <div class="zoom-buttons" @pointerdown.stop>
      <button type="button" data-reason="已放大到最大级别" :disabled="zoom>=19" aria-label="放大地图" @click="changeZoom(1)">＋</button>
      <button type="button" data-reason="已缩小到最小级别" :disabled="zoom<=13" aria-label="缩小地图" @click="changeZoom(-1)">−</button>
      <button type="button" aria-label="复位地图" title="复位地图" @click="reset">⤢</button>
    </div>
    <span class="slow" v-if="slow">地图加载较慢，可先从列表选点</span>
  </div>
  <div v-if="cluster.length" class="cluster">
    <div class="view-tools"><strong>附近 {{cluster.length}} 个地点</strong>
      <button type="button" v-if="zoom<19" @click="expand">放大这片区域</button>
      <button type="button" @click="dismiss">收起</button>
    </div>
    <div class="choices">
      <button v-for="p in cluster" :key="p.full" type="button" @click="choose(p)">{{p.name}}<b v-if="counts[p.full]"> · {{counts[p.full]}} 件</b></button>
    </div>
  </div>
  <div v-else-if="candidate" class="candidate" role="status">
    <strong>自选交接点</strong>
    <a :href="lookup(candidate.full)" target="_blank" rel="noreferrer">高德核对 ↗</a>
    <small>{{candidate.position?.join('，')}}{{browsing?'':' · 确认后坐标将填入地点栏，请选择公共场所。'}}</small>
    <button type="button" @click="dismiss">取消</button>
    <button type="button" class="confirm" @click="choose(candidate)">{{browsing?'查看这里的商品':'设为交接点'}}</button>
  </div>
  <div class="view-tools">
    <button type="button" @click="emit('manual')">{{correcting?'取消纠错':manual?'取消标记':'手动标记我的位置'}}</button>
    <button type="button" @click="retry++">重新加载</button>
  </div>
  <small v-if="segment" class="line-note">取送点直线示意 · 约 {{metres(distance(endpoints!.a,endpoints!.b))}}，实际路线请用高德导航核对。</small>
  <small v-if="warning" role="status">{{warning}}</small>
  <small v-else-if="correcting">手动点选公共地点，可重新选点。提交后由管理员审核。</small>
  <small v-else-if="manual">点一下你的位置，仅用于估算距离。</small>
  <small v-else-if="current&&!current.position&&!centerHere" role="status">{{current.name}}的位置待核实，可在高德搜索，或放大地图自行选点。</small>
  <small v-else-if="current?.position&&!centerHere">{{current.custom?'自选交接点':'高德图上参考位置，请核对具体入口'}}{{here?' · 直线距离约 '+metres(distance(here,current.position)):''}}</small>
  <small v-else class="legend"><i></i>可选地点　<span>3</span> 附近地点数　<b v-if="browsing">2</b>{{browsing?' 在售件数':''}}<br>拖动地图，点空白处{{zoom<18?'放大后再点选':'自选交接点'}}。</small>
</template>
<style scoped>
.handoff-line{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;stroke-linecap:round;stroke:#fff;stroke-width:7}
.handoff-line line+line{stroke:#b07100;stroke-width:3;stroke-dasharray:1}
.end-tag{position:absolute;pointer-events:none;transform:translate(-50%,12px);background:#ffda32;color:#291e07;border:2px solid #fff;font-size:12px;font-weight:750;padding:2px 6px;border-radius:10px;box-shadow:0 1px 6px #33220044}
.end-tag.pickup{background:#352911;color:white;transform:translate(-50%,-140%)}
.line-note{display:block;padding:6px 0}
@media(prefers-reduced-motion:no-preference){.handoff-line line+line{animation:connect .54s ease-out}@keyframes connect{from{stroke-dashoffset:1}}}
.view-frame{position:relative;overflow:hidden;isolation:isolate;min-width:0;border-radius:16px;background:var(--dim);height:clamp(310px,48vh,438px);touch-action:none;user-select:none}
.view-frame :deep(.merging-pin){position:absolute;width:20px;height:20px;margin:-10px;border-radius:50%;background:#303741;pointer-events:none;border:2px solid white}
.view-frame iframe{width:100%;height:100%;display:block;border:0;pointer-events:none}
.tap-area{position:absolute;inset:0;cursor:grab}
.amap-open{position:absolute;top:9px;left:9px;width:132px;height:36px;border-radius:19px}
.tap-area:active{cursor:grabbing}
.manual .tap-area{cursor:crosshair;box-shadow:inset 0 0 0 3px var(--action)}
.view-frame .location-tag{position:absolute;transform:translate(-50%,-50%);width:36px;height:36px;display:grid;place-items:center;background:transparent;padding:0;min-height:0;border:0;overflow:visible}
.location-tag b.min-bubble{white-space:nowrap;font-weight:800;left:50%;bottom:74%;transform:translateX(-50%);padding:2px 7px;box-shadow:0 2px 6px #634e1e38}
.location-tag>*{pointer-events:none}
.group-count,.pin,.legend i{display:inline-grid;place-items:center;color:#fff;background:#303741;box-shadow:0 2px 5px #19222d45;border-radius:50%;border:2px solid white;width:29px;height:29px;font-size:12px;font-weight:760}
.pin,.legend i{width:14px;height:14px;background:#645429}
.legend span,.legend b{display:inline-grid;place-items:center;font-size:11px;width:17px;height:17px;border-radius:50%;background:#303741;color:#fff}
.legend b{background:#ffda32;color:#211d0f}
.legend i{vertical-align:middle;margin-right:3px}
.location-tag b{position:absolute;left:63%;bottom:56%;background:#ffda32;border-radius:10px;border:1px solid white;min-width:17px;padding:0 3px;font-size:11px;color:#1a160e}
.location-tag:is(:hover,:focus-visible,.chosen) :is(.pin,.group-count),.draft{background:#ffda32;color:#211d0f;box-shadow:0 0 0 4px #e5aa2455,0 1px 5px #47331077}
.location-tag.chosen{z-index:2}
.chosen .pin{width:20px;height:20px;border:4px solid #23282e}
.pin-label{position:absolute;bottom:calc(100% + 7px);border-radius:10px;background:#242932;color:white;padding:7px 10px;font-size:13px;font-weight:700;white-space:nowrap}
.accuracy{position:absolute;pointer-events:none;transform:translate(-50%,-50%);border:1px solid #277cef99;background:#277cef20;border-radius:50%}
.my-dot,.draft{position:absolute;transform:translate(-50%,-50%);border-radius:50%;border:3px solid white;pointer-events:none;z-index:3}
@media(prefers-reduced-motion:no-preference){
 html:not([data-light-motion]) .my-dot.centered::before{content:'';position:absolute;inset:-3px;border-radius:50%;border:2px solid #116eef;animation:locate .85s ease-out 2 forwards}
 .chosen .pin,.draft{animation:pin-bounce .39s ease-out}
 @keyframes locate{from{scale:.85;opacity:.9}to{scale:2.8;opacity:0}}
 @keyframes pin-bounce{45%{margin-top:-9px}75%{margin-top:1px}}
}
.my-dot{width:18px;height:18px;background:#116eef;box-shadow:0 0 0 9px #086ef133,0 0 0 1px #1754b5}
.draft{font-weight:800;display:grid;place-items:center;width:28px;height:28px}
.zoom-buttons{position:absolute;right:9px;top:50%;transform:translateY(-50%);display:grid;background:var(--paper);box-shadow:0 3px 10px #0002;border-radius:11px;z-index:4}
.zoom-buttons button{width:36px;height:38px;font-size:20px;padding:0}
.zoom-buttons button+button{border-top:1px solid var(--line)}
.view-tools,.choices,.candidate{display:flex;align-items:center;flex-wrap:wrap;gap:6px;font-size:13px}
.view-tools{justify-content:space-between}
.view-tools button,.candidate a{color:var(--accent);font-weight:650;padding:10px 1px}
.candidate,.cluster{margin-top:10px;border-radius:12px;background:var(--dim);padding:8px 12px}
.candidate small{width:100%}
.candidate a{margin-left:auto}
.choices{max-height:150px;overflow:auto}
.choices button,.candidate button{background:var(--paper);padding:9px;border-radius:9px}
.candidate .confirm{background:var(--action);color:var(--on-action);font-weight:650}
.slow{position:absolute;left:8px;top:45px;background:var(--paper);padding:8px;border-radius:8px;pointer-events:none}
small{color:var(--mute);line-height:1.6;font-size:12px}
.heat-glow{position:absolute;pointer-events:none;transform:translate(-50%,-50%);aspect-ratio:1;background:radial-gradient(circle,#ee3000 0%,#ff7d00c9 30%,#ffdb3280 55%,transparent 71%)}
</style>
