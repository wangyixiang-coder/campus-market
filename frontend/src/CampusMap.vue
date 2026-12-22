<script setup lang="ts">
import {vCapsule} from './motion'
import {notifySuccess} from './feedback'
import Mascot from './Mascot.vue'
import {computed,onMounted,onUnmounted,ref,watch} from 'vue'
import {campuses,addresses,regions,allPoints,campusOf,customPoint,pointOf,lookup,type Point} from './qdu'
import {photo} from './listings'
import {api} from './api'
import CampusView from './CampusView.vue'
import {campusCenter,distance,walk,metres,qingdaoPosition,type Position} from './geo'

const props=defineProps<{sharedPosition?:Position;uid?:string;campus?:string;selected?:string;browsing?:boolean;origin?:string}>()
const emit=defineEmits<{choose:[place:string];position:[value:Position|undefined]}>()
const originCampus=computed(()=>campusOf(props.origin))
const currentPoint=computed(()=>pointOf(props.selected||''))
const prefKey='qdu:map:'+(props.uid||'guest')
const recent=ref<string[]>([])
let preferred=-1
try{
  const saved=JSON.parse(localStorage.getItem(prefKey)||'{}')
  preferred=campusOf(saved.campus)
  recent.value=saved.points.filter((s:unknown)=>typeof s==='string'&&pointOf(s)?.full===s).slice(0,8)
}catch{}
const initial=[originCampus.value,campusOf(props.selected),preferred,campusOf(props.campus)].find(n=>n>=0)??0
const c=ref(initial)
const initialPoint=[currentPoint.value,pointOf(props.origin||'')].find(p=>p?.c===initial)
const z=ref(Math.max(0,initialPoint?.z??0))
const focusArea=ref(false)
const term=ref(''),category=ref('全部')
const expanded=ref(!!props.browsing)
const rows=ref<{location:string;count:number;minimum?:string|null}[]>([]),failed=ref(false)
function persist(){
  try{localStorage.setItem(prefKey,JSON.stringify({campus:preferred>=0?campuses[preferred]:'',points:recent.value}))}catch{}
}
const precision=ref<number>()
const here=ref<Position|undefined>(props.sharedPosition),centerHere=ref(false),manual=ref(false),locating=ref(false),tip=ref('')
const listOnly=ref(false)
let attempt=0
watch(()=>props.sharedPosition,pos=>{
  if(pos===here.value)return
  ++attempt
  here.value=pos
  precision.value=undefined
  centerHere.value=manual.value=locating.value=false
  tip.value=''
})
function clearPosition(){
  ++attempt
  cancelEdit()
  here.value=precision.value=undefined
  emit('position',undefined)
  centerHere.value=manual.value=locating.value=false
  tip.value=''
}
function placeHere(pos:Position,accuracy?:number){
  manual.value=locating.value=false
  here.value=pos;precision.value=accuracy
  emit('position',pos)
  listOnly.value=false
  centerHere.value=true
  const nearest=campuses.map((name,i)=>({name,i,m:distance(pos,campusCenter(i))})).sort((a,b)=>a.m-b.m)[0]
  tip.value=(accuracy===undefined?'手动位置':'已定位 · 精度约 '+Math.max(1,Math.round(accuracy))+' 米')+'，距'+nearest.name+'中心约 '+metres(nearest.m)
}
function locate(){
  if(locating.value)return
  clearPosition()
  if(!window.isSecureContext||!navigator.geolocation){
    tip.value='此地址不支持自动定位。可在高德查看位置，或手动标记。'
    return
  }
  const request=attempt
  locating.value=true
  tip.value='正在获取位置…'
  navigator.geolocation.getCurrentPosition(({coords})=>{
    if(request!==attempt)return
    placeHere(qingdaoPosition(coords.longitude,coords.latitude),coords.accuracy)
  },e=>{
    if(request!==attempt)return
    locating.value=false
    tip.value=e.code===1?'未获定位权限，请在浏览器中允许定位或手动标记。':e.code===3?'定位超时，请重试或手动标记。':'暂时无法定位，可手动标记。'
  },{enableHighAccuracy:true,maximumAge:30000,timeout:10000})
}
const heat=ref(false),entrance=ref(''),scene=ref(''),consent=ref(false)
async function uploadScene(e:Event){
  scene.value='';consent.value=false
  const f=(e.target as HTMLInputElement).files?.[0]
  if(!f)return
  sending.value=true
  try{scene.value=await photo(f)}catch(e){report.value=(e as Error).message}finally{sending.value=false}
}
const correcting=ref(false),proposed=ref<Point>(),reason=ref(''),report=ref(''),sending=ref(false)
function cancelEdit(){
  correcting.value=false
  proposed.value=undefined
  reason.value=report.value=entrance.value=scene.value=''
  consent.value=false
}
function startEdit(){
  clearPosition()
  overview.value=false
  correcting.value=true
}
function pin(pos:Position){
  if(!correcting.value)return placeHere(pos)
  proposed.value=customPoint(c.value,pos)
  report.value=proposed.value?'':'请在本校区范围内标记'
}
async function submitEdit(){
  const point=currentPoint.value,position=proposed.value?.position
  if(!correcting.value||!point||point.custom||!position||sending.value||!reason.value)return
  sending.value=true
  try{
    await api('center/tickets','POST',{place:point.full,lng:position[0],lat:position[1],body:reason.value,entrance:entrance.value,image:scene.value||undefined,publicPhoto:!!scene.value&&consent.value})
    if(currentPoint.value===point){
      cancelEdit()
      notifySuccess('纠错已提交，审核进度可在个人中心的意见反馈中查看。')
    }
  }catch(e){report.value=(e as Error).message}
  finally{sending.value=false}
}
watch([currentPoint,listOnly,c,term,category,z],cancelEdit)
function toggleManual(){
  if(correcting.value)return cancelEdit()
  ++attempt
  locating.value=false
  centerHere.value=false
  manual.value=!manual.value
  if(!here.value)tip.value=''
}
watch(expanded,on=>{if(!on)clearPosition()})
onUnmounted(()=>{++attempt})
const nearby=computed(()=>{
  const pos=here.value
  if(!pos)return []
  return allPoints.filter(p=>p.c===c.value&&p.position)
    .map(p=>({p,m:distance(pos,p.position!)})).sort((a,b)=>a.m-b.m).slice(0,3)
})
const usual=computed(()=>recent.value.map(s=>pointOf(s)!).filter(p=>p.c===c.value).slice(0,3))
const available=computed(()=>{
  const points=allPoints.filter(p=>p.c===c.value)
  const extra=new Map<string,Point>()
  for(const row of rows.value){
    const p=pointOf(row.location)
    if(p?.custom&&p.c===c.value)extra.set(p.full,p)
  }
  const selected=currentPoint.value
  if(selected?.custom&&selected.c===c.value)extra.set(selected.full,selected)
  return points.concat([...extra.values()])
})
const searching=computed(()=>!!term.value||category.value!=='全部')
const normalize=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/\s/g,'')
const shorthand=(s:string)=>normalize(s).replace(/第(?=[一二三四五六七八九十\d])/g,'')
  .replace(/十([一二三四五六七八九])?/g,(_,n)=>String(10+(n?'一二三四五六七八九'.indexOf(n)+1:0)))
  .replace(/[一二三四五六七八九]/g,n=>String('一二三四五六七八九'.indexOf(n)+1))
  .replace(/号|·/g,'').replace(/食堂/g,'餐厅').replace(/教学楼/g,'教').replace(/宿舍楼|公寓楼/g,'公寓')
const matches=computed(()=>available.value.filter(p=>{
  if(category.value==='待核实'){
    if(p.position)return false
  }else if(category.value!=='全部'&&category.value!==p.tag)return false
  if(!term.value)return searching.value||p.z===z.value||(p.custom&&!focusArea.value)
  const labels=[p.name,p.alias,p.zone,p.tag,p.full,p.tag==='餐饮'?'食堂 餐厅':'',p.tag==='教学'?'教学楼':'',
    p.tag==='出入口'?'校门 入口':'',/公寓|宿舍|园\d+号楼/.test(p.name)?'宿舍 公寓':'']
  const nicknames=[/图书馆|图文中心/.test(p.name)?'图书馆 图馆 自习 tsG':'',/体育场|田径场/.test(p.name)?'操场 跑道':'',
    /活动中心/.test(p.name)?'大活 学活':'',/快递|驿站/.test(p.name)?'取件 快递点':'',/医院|门诊/.test(p.name)?'校医 医务室':'',
    /餐厅|食堂/.test(p.name)?'吃饭 饭堂':'',p.name.replace('宿舍区入口','').replace(/号楼$/,'舍')]
  const haystack=[...labels,...nicknames].join('|')
  return normalize(haystack).includes(normalize(term.value))||!!shorthand(term.value)&&shorthand(haystack).includes(shorthand(term.value))
}))
const mapped=computed(()=>{
  const point=currentPoint.value
  return point?.c===c.value&&matches.value.some(p=>p.full===point.full)?point.full:campuses[c.value]
})
const overview=ref(false)
const hasPoint=computed(()=>mapped.value!==campuses[c.value])
const frameLocation=computed(()=>overview.value?campuses[c.value]:mapped.value)
const pins=computed(()=>overview.value||(!searching.value&&!focusArea.value)?available.value:matches.value)
const pendingCount=computed(()=>available.value.filter(p=>!p.position).length)
const prices=computed(()=>{
  const values:Record<string,number>={}
  for(const {location,minimum} of rows.value){
    const key=pointOf(location)?.full
    if(key&&minimum!=null&&Number.isFinite(+minimum))values[key]=Math.min(values[key]??Infinity,+minimum)
  }
  return values
})
const counts=computed(()=>{
  const values:Record<string,number>={}
  for(const {location,count} of rows.value){
    const i=campusOf(location)
    if(i<0)continue
    const full=pointOf(location)?.full
    if(full)values[full]=(values[full]||0)+count
    values[campuses[i]]=(values[campuses[i]]||0)+count
  }
  return values
})
const number=(s:string)=>counts.value[s]||0
const neighbors=computed(()=>{
  const origin=currentPoint.value
  if(!props.browsing||!origin?.position||failed.value)return []
  const position=origin.position
  return available.value.flatMap(p=>{
    if(!p.position||p.full===origin.full||!number(p.full))return []
    const meters=distance(position,p.position)
    return meters<=500?[{place:p.full,meters}]:[]
  }).sort((a,b)=>a.meters-b.meters).slice(0,2)
})
const clusters=computed(()=>[
  {name:'宿舍楼',matches:(p:Point)=>/公寓|宿舍|(?:园|北院)\d+号楼/.test(p.name)},
  {name:'食堂',matches:(p:Point)=>p.tag==='餐饮'},
  {name:'教学楼',matches:(p:Point)=>p.tag==='教学'}
].map(group=>{
  const points=available.value.filter(p=>number(p.full)&&group.matches(p)).sort((a,b)=>number(b.full)-number(a.full))
  return {name:group.name,points,total:points.reduce((s,p)=>s+number(p.full),0)}
}))
watch([term,category],()=>{
  focusArea.value=centerHere.value=manual.value=overview.value=false
},{flush:'sync'})
function chooseArea(i:number,focus=true){
  term.value=''
  category.value='全部'
  focusArea.value=focus
  overview.value=!focus
  centerHere.value=manual.value=false
  z.value=i
  if(props.browsing)emit('choose',campuses[c.value])
}
function chooseCampus(i:number){
  c.value=i
  if(originCampus.value<0){preferred=i;persist()}
  chooseArea(0,false)
}
function choosePoint(place:string){
  overview.value=false
  const point=pointOf(place)
  if(point){
    centerHere.value=manual.value=false
    if(point.c!==c.value)return
    if(!matches.value.some(p=>p.full===place)){term.value='';category.value='全部';focusArea.value=false}
    if(point.custom)focusArea.value=false
    else{
      z.value=point.z
      recent.value=[place,...recent.value.filter(s=>s!==place)].slice(0,8)
    }
    if(originCampus.value<0)preferred=c.value
    persist()
  }
  emit('choose',place)
}
watch(()=>props.selected,place=>{
  const i=campuses.indexOf(place||'')
  if(props.browsing&&i>=0&&i!==c.value)chooseCampus(i)
})
watch(currentPoint,point=>{
  if(!point||(originCampus.value>=0&&originCampus.value!==point.c))return
  c.value=point.c
  if(!point.custom)z.value=point.z
})
async function loadCounts(){
  if(props.browsing)try{rows.value=await api('listings/places');failed.value=false}catch{failed.value=true}
}
onMounted(()=>{void loadCounts();window.addEventListener('online',loadCounts)})
onUnmounted(()=>window.removeEventListener('online',loadCounts))
</script>
<template>
  <details class="map qdu" :open="expanded" @toggle="expanded=($event.target as HTMLDetailsElement).open">
    <summary>青岛大学 · {{browsing?'地图淘货':'地图选点'}}</summary>
    <div class="campus-switch slide-options" v-capsule="String(c)">
      <button v-for="(camp,i) in campuses" :key="camp" type="button" :aria-pressed="i===c"
        data-reason="取送地点须在同一校区" :disabled="originCampus>=0&&originCampus!==i" @click="chooseCampus(i)">{{camp}}</button>
    </div>
    <div class="locate-line">
      <button class="locate" type="button" :disabled="locating" @click="locate">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2.5"/><path d="M12 1v4m0 14v4M1 12h4m14 0h4"/></svg>{{locating?'定位中…':'当前位置'}}
      </button>
      <button type="button" v-if="here" @click="clearPosition">清除位置</button>
      <button type="button" v-if="browsing&&!listOnly" :aria-pressed="heat" @click="heat=!heat">{{heat?'关闭热力图':'商品热力图'}}</button>
      <button type="button" @click="listOnly=!listOnly">{{listOnly?'显示地图':'只看列表'}}</button>
    </div>
    <div v-if="here" class="position-summary" role="status">
      <span class="position-dot" aria-hidden="true"></span>
      <span><strong>当前位置已标记</strong><small>蓝点用于估算距离，交接地点请以列表所选位置为准。</small></span>
      <button type="button" @click="centerHere=!centerHere;listOnly=false">{{centerHere?'返回地点视图':'在地图上查看'}}</button>
    </div>
    <small class="geo-note">蓝点仅用于估算距离。加载地图时会将视野中心发给高德。</small>
    <div class="map-legend" aria-label="地图图例">
      <span><i class="legend-dot here" aria-hidden="true"></i>当前位置</span>
      <span><i class="legend-dot selected" aria-hidden="true"></i>已选地点</span>
      <span><i class="legend-dot pending" aria-hidden="true"></i>待核实</span>
      <span><b class="legend-count" aria-hidden="true">件</b>商品数</span>
    </div>
    <p class="position-hint" v-if="precision&&precision>50">定位误差可能跨楼，请核对蓝圈范围。<button type="button" @click="toggleManual">{{manual?'取消校正':'手动校正位置'}}</button></p>
    <p v-if="tip" role="status" class="position-hint">{{tip}}
      <a v-if="!here&&!locating" href="https://www.amap.com/" target="_blank" rel="noreferrer">在高德查看 ↗</a>
      <button type="button" v-if="here" @click="centerHere=!centerHere;listOnly=false">{{centerHere?'返回校区':'查看我的位置'}}</button>
    </p>
    <div class="shortcuts" v-if="nearby.length"><small>直线距离</small>
      <button type="button" v-for="{p,m} in nearby" :key="p.full" @click="choosePoint(p.full)">{{p.name}} · {{metres(m)}} · 步行约 {{walk(m)}}</button>
    </div>
    <div class="shortcuts" v-else-if="usual.length"><small>最近使用</small>
      <button type="button" v-for="p in usual" :key="p.full" @click="choosePoint(p.full)">{{p.name}}</button>
      <button type="button" class="danger" @click="recent=[];persist()">清空</button>
    </div>
    <div class="map-tool">
      <input v-model.trim="term" aria-label="查找青大地点" placeholder="搜索楼名、餐厅或校门" maxlength="40"
        @keydown.enter.prevent="matches.length===1&&choosePoint(matches[0].full)">
      <select v-model="category" aria-label="场所类型"><option v-for="k in ['全部','教学','餐饮','生活','出入口','运动','待核实']" :key="k">{{k}}</option></select>
    </div>
    <div class="landmarks" role="group" aria-label="常用交接地点">
      <button v-for="word in ['宿舍','食堂','教学楼']" type="button" :key="word" :aria-pressed="term===word&&category==='全部'"
        @click="term=term===word&&category==='全部'?'':word;category='全部'">{{word}}</button>
    </div>
    <div class="areas">
      <button v-for="(name,i) in regions[c]" type="button" :key="name"
        :aria-pressed="i===z&&!searching&&(focusArea||hasPoint)" @click="chooseArea(i)">{{name}}</button>
      <button type="button" @click="chooseArea(z,false)" :aria-pressed="!focusArea&&!searching&&!hasPoint">全校区 <template v-if="browsing&&!failed">{{number(campuses[c])}} 件</template></button>
    </div>
    <div class="areas aggregates" v-if="browsing&&!failed&&clusters.some(g=>g.total)">
      <details v-for="g in clusters.filter(g=>g.total)" :key="g.name">
        <summary>{{g.name}} · {{g.total}} 件</summary>
        <button v-for="p in g.points" type="button" :key="p.full" @click="choosePoint(p.full)">{{p.name}} · {{number(p.full)}} 件</button>
      </details>
    </div>
    <div class="amap-body" :class="{listOnly}">
      <div v-if="!listOnly" class="map-pane">
        <div class="map-caption">
          <div><strong>{{centerHere?'我的位置':frameLocation}}</strong><small v-if="!centerHere">{{c===2?regions[c][z]:addresses[c]}}</small></div>
          <a v-if="!centerHere" :href="lookup(frameLocation)" target="_blank" rel="noopener noreferrer">打开高德地图 ↗</a>
        </div>
        <small v-if="heat&&browsing">颜色越深，附近在售商品越多。仅统计当前图上有坐标的交接点。</small>
        <small v-if="here">步行按直线距离 × 1.25、每分钟 75 米估算，未考虑道路和围墙。</small>
        <CampusView :origin="origin" :destination="selected" :accuracy="precision" :heat="heat" v-if="expanded" :campus="c" :place="frameLocation" :here="here" :manual="manual||correcting" :correcting="correcting" :suggested="proposed?.position" :center-here="centerHere"
          :points="pins" :prices="prices" :counts="counts" :browsing="browsing" :failed="failed" @choose="choosePoint" @manual="toggleManual" @pin="pin"/>
        <slot v-if="browsing&&selected&&currentPoint" :neighbors="neighbors"/>
        <div v-if="hasPoint&&currentPoint&&(currentPoint.image||currentPoint.entrance)">
          {{currentPoint.entrance}}
          <a v-if="currentPoint.image" :href="currentPoint.image" target="_blank" rel="noreferrer"><img :src="currentPoint.image+'?size=small'" alt="入口实景" width="140"></a>
        </div>
        <div v-if="uid&&hasPoint&&!currentPoint?.custom&&!centerHere" class="corrections">
          <button type="button" v-if="!correcting" @click="startEdit">地点纠错</button>
          <template v-else>
            <strong>{{currentPoint?.name}} · 请在图上点选正确位置</strong>
            <template v-if="proposed">
              <a target="_blank" rel="noreferrer" :href="lookup(proposed.full)">在高德核对新位置 ↗</a>
              <input v-model.trim="entrance" maxlength="50" placeholder="校门或楼栋入口说明（选填）">
              <label>入口实景（选填）<input type="file" accept="image/jpeg,image/png,image/webp" @change="uploadScene"></label>
              <label v-if="scene"><input type="checkbox" v-model="consent">我有权公开此照片，图中无可识别人脸或车牌，同意审核通过后公开</label>
              <textarea v-model.trim="reason" aria-label="纠错说明" maxlength="500" placeholder="请说明入口或地标，勿填写私人信息"/>
              <button type="button" class="publish" :data-reason="!reason?'请填写地点纠错原因':undefined" :disabled="sending||!reason" @click="submitEdit">提交纠错</button>
            </template>
          </template>
          <small v-if="report" role="status">{{report}}</small>
        </div>
        <div v-if="hasPoint&&!centerHere&&!correcting&&currentPoint?.position" class="map-footer">
          <button type="button" @click="overview=!overview">{{overview?'查看选中地点':'查看校区全景'}}</button>
        </div>
      </div>
      <div class="places">
        <p class="chosen" v-if="selected" role="status">{{browsing?'正在查看':'已选'}} {{selected}} <span v-if="browsing&&currentPoint&&!failed">· 在售 {{number(currentPoint.full)}} 件</span></p>
        <div class="list-title"><strong>{{searching?'搜索结果':regions[c][z]+'地点'}}</strong><small>{{matches.length}} 个地点</small></div>
        <button v-if="!searching" class="pending-link" type="button" @click="category='待核实'">本校区 {{pendingCount}} 个地点待核实 ›</button>
        <div class="place-grid" aria-label="校园交接点">
          <button v-for="p in matches" type="button" :key="p.full" class="poi" :title="p.alias||p.name"
            :aria-pressed="currentPoint?.full===p.full" @click="choosePoint(p.full)">
            <span>{{p.name}}<small v-if="!p.position" class="pending">待核实</small><small v-if="term&&p.alias.includes(term)">{{p.alias.split(' ')[0]}}</small></span>
            <b v-if="browsing&&number(p.full)">{{number(p.full)}}</b>
          </button>
        </div>
        <p v-if="!matches.length">没找到交接点。可清空搜索，放大地图后直接点选。</p>
        <p v-if="failed" role="alert"><Mascot mode="confused"/>暂时无法统计商品，仍可按地点查看。<button type="button" @click="loadCounts">重试</button></p>
      </div>
    </div>
  </details>
</template>
<style scoped>
.aggregates details{background:var(--wash);padding:9px 13px;border-radius:12px;max-width:100%}
.aggregates details[open]{width:100%}
.corrections{display:grid;justify-items:start;gap:9px;margin-top:8px;color:var(--accent)}
.corrections textarea{width:100%;border:1px solid var(--line);border-radius:10px;padding:10px;background:var(--paper);color:var(--ink)}
.corrections button{padding:7px 10px;border-radius:10px;background:var(--wash)}.corrections .publish{background:var(--action);color:var(--on-action)}
.qdu{scroll-margin-top:10px;min-width:0;margin:10px 0;font-size:14px}
.qdu[open]{padding:14px;background:var(--paper);border:1px solid var(--line);border-radius:18px;container-type:inline-size}
summary{font-weight:720;cursor:pointer;color:var(--accent)}
.campus-switch,.areas,.map-tool,.map-caption,.map-footer{display:flex;gap:5px;margin:12px 0;align-items:center;flex-wrap:wrap}
.campus-switch{background:var(--dim);border-radius:13px;padding:4px}
.campus-switch button{flex:1;padding:10px 1px;font-weight:650;border-radius:10px;font-size:13px}
.campus-switch button[aria-pressed=true]{background:var(--action);color:var(--on-action)}
.qdu .map-tool input,.qdu .map-tool select{border:1px solid var(--line);background:var(--raised);border-radius:11px;font-size:14px;padding:9px;min-width:0;margin:0;width:auto;height:40px}
.qdu .map-tool input{flex:1}
.areas button{font-size:13px;padding:7px 9px;border-radius:9px}
.areas button[aria-pressed=true],.areas button:hover{background:var(--wash)}
.amap-body{display:grid;gap:14px;grid-template-columns:minmax(0,1fr)}
.map-pane,.places{min-width:0}
.map-caption,.map-footer{justify-content:space-between;margin:0}
.map-caption{margin-bottom:10px}
.map-caption strong,.map-caption small{overflow-wrap:anywhere;display:block;line-height:1.5}
.map-caption a{font-weight:650;color:var(--accent);font-size:13px}
.map-footer{font-size:12px;margin-top:5px}
.map-footer button{color:var(--accent);padding:7px 3px;font-size:12px}
.list-title{display:flex;align-items:center;justify-content:space-between;margin:2px 0 9px;font-size:13px}
.qdu .pending,.pending-link{color:var(--accent)}
.pending-link{display:block;font-size:12px;margin:0 0 8px;padding:3px 0}
.place-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(97px,100%),1fr));gap:6px}
.poi{display:flex;align-items:center;justify-content:center;gap:4px;background:var(--raised);padding:8px 4px;border:1px solid var(--line);border-radius:11px;font-size:13px;min-height:42px;overflow-wrap:anywhere}
.poi[aria-pressed=true],.poi:hover{background:var(--wash);border-color:var(--action);color:var(--accent)}
.poi b{background:var(--action);color:var(--on-action);border-radius:7px;font-size:12px;padding:1px 4px}
.poi small{display:block}
.qdu small{font-size:12px;color:var(--mute)}
.qdu .chosen{margin:0 0 10px;color:var(--accent);font-size:13px;font-weight:650;overflow-wrap:anywhere}
@container(min-width:740px){
  .amap-body{grid-template-columns:minmax(0,1.8fr) minmax(310px,1fr);gap:20px}
  .amap-body.listOnly{grid-template-columns:1fr}
  .places{max-height:535px;overflow:auto;padding:0 5px}
  .list-title{position:sticky;top:0;background:var(--paper);padding:6px 0}
}
@media(max-width:480px){.qdu[open]{padding:9px}.areas button{padding:7px 6px;font-size:12px}.position-summary{align-items:flex-start;flex-wrap:wrap}.position-summary>span:nth-child(2){flex-basis:calc(100% - 30px)}.position-summary button{margin-left:21px}}
.locate-line,.shortcuts,.position-hint{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:13px;margin:8px 0}
.locate-line button,.shortcuts button,.position-hint button{border-radius:11px;padding:8px 10px;background:var(--dim);font-weight:600}
.locate-line .locate{display:flex;align-items:center;gap:6px;background:var(--action);color:var(--on-action)}
.locate svg{height:18px;width:18px;fill:none;stroke:currentColor;stroke-width:1.8}
.locate-line button:last-child{margin-left:auto}
.position-summary{display:flex;align-items:center;gap:9px;margin:9px 0;padding:10px 12px;border:1px solid color-mix(in srgb,#116eef 25%,var(--line));border-radius:13px;background:color-mix(in srgb,#116eef 6%,var(--paper));color:var(--ink)}
.position-summary>span:nth-child(2){display:grid;gap:2px;min-width:0;flex:1}
.position-summary strong{font-size:13px}.position-summary small{line-height:1.45}
.position-summary button{flex:none;min-height:40px;padding:7px 10px;border-radius:10px;background:var(--paper);font-size:12px;font-weight:650}
.position-dot{width:12px;height:12px;flex:none;border-radius:50%;background:#116eef;box-shadow:0 0 0 5px #116eef22}
.position-hint a{color:var(--accent)}
.shortcuts button{background:var(--wash);font-size:12px}
.landmarks{display:flex;gap:6px;margin:4px 0;flex-wrap:wrap}
.landmarks button{font-size:13px;min-height:38px;padding:5px 13px;border-radius:12px;color:var(--mute)}
.landmarks button[aria-pressed=true]{background:var(--action);color:var(--on-action)}
.geo-note{display:block;line-height:1.5}
.map-legend{display:flex;align-items:center;gap:8px 14px;flex-wrap:wrap;margin:7px 0 10px;padding:7px 9px;border:1px solid var(--line);border-radius:11px;background:var(--dim);color:var(--mute);font-size:12px}
.map-legend span{display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
.legend-dot{display:inline-block;width:9px;height:9px;border-radius:50%;background:#8b8b8b;box-shadow:0 0 0 2px color-mix(in srgb,var(--paper) 80%,transparent)}
.legend-dot.here{background:#116eef;box-shadow:0 0 0 3px #116eef25}
.legend-dot.selected{background:var(--action);box-shadow:0 0 0 3px color-mix(in srgb,var(--action) 20%,transparent)}
.legend-dot.pending{background:#a6a095;border:1px dashed var(--ink)}
.legend-count{display:grid;place-items:center;min-width:18px;height:17px;padding:0 4px;border-radius:6px;background:var(--action);color:var(--on-action);font-size:10px;line-height:1}
</style>
