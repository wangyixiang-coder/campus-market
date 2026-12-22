<script setup lang="ts">
import {computed,onMounted,onUnmounted,ref,watch} from 'vue'
import {api} from './api'
type Entry={id:string;at:string;title:string;kind:string;location:string;pending:boolean}
const props=defineProps<{calendar?:boolean;time?:string|null;locations?:string[];exclude?:string;revision?:unknown}>()
const rows=ref<Entry[]>([]),error=ref(''),open=ref(false)
let version=0
async function refresh(){
  if(props.calendar&&!open.value)return
  const n=++version
  try{
    const result=await api<Entry[]>('trade/calendar')
    if(n===version){rows.value=result;error.value=''}
  }catch{if(n===version)error.value='暂时无法核对日程'}
}
watch(()=>props.revision,refresh)
watch(()=>props.time,t=>{if(t)void refresh()})
onMounted(()=>{void refresh();window.addEventListener('market-refresh',refresh)})
onUnmounted(()=>window.removeEventListener('market-refresh',refresh))
const clashes=computed(()=>{
 const t=Date.parse(props.time||'')
 if(!Number.isFinite(t))return []
 return rows.value.filter(r=>r.id!==props.exclude&&Math.abs(Date.parse(r.at)-t)<=30*60000)
})
const date=(t:number)=>new Date(t+28800000).toISOString().slice(0,10)
const today=date(Date.now()),month=ref(today.slice(0,7)),day=ref('')
const current=computed(()=>rows.value.filter(r=>date(Date.parse(r.at)).startsWith(day.value||month.value)))
const days=computed(()=>{
 const first=Date.parse(month.value+'-01T00:00:00Z')
 const offset=(new Date(first).getUTCDay()+6)%7
 return Array.from({length:offset+31},(_,i)=>{
   const key=new Date(first+(i-offset)*86400000).toISOString().slice(0,10)
   return {key,label:key.startsWith(month.value)?Number(key.slice(-2)):0,active:rows.value.some(r=>date(Date.parse(r.at))===key)}
 }).filter((d,i)=>i<offset||d.label)
})
function move(n:number){
 const t=new Date(month.value+'-01T00:00:00Z')
 t.setUTCMonth(t.getUTCMonth()+n)
 month.value=t.toISOString().slice(0,7);day.value=''
}
const format=(t:string)=>new Date(t).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})
function conflict(e:Entry){
 const mins=Math.round(Math.abs(Date.parse(e.at)-Date.parse(props.time!))/60000)
 return (mins?'仅隔 '+mins+' 分钟':'时间重叠')+(props.locations?.some(l=>l&&l!==e.location)?' · 异地赶场风险':' · 同一地点')
}
const nextFree=computed(()=>{
 let t=Date.parse(props.time||'')
 for(const entry of rows.value){
   const at=Date.parse(entry.at)
   if(entry.id!==props.exclude&&Math.abs(t-at)<=30*60000)t=at+31*60000
 }
 return Number.isFinite(t)?format(new Date(t).toISOString()):''
})
</script>
<template>
<details v-if="calendar" class="xy-callout" @toggle="open=($event.target as HTMLDetailsElement).open;refresh()">
 <summary>交易日历</summary>
 <div class="xy-line">
  <button @click="move(-1)">上月</button><b>{{month}}</b><button @click="move(1)">下月</button>
  <button @click="month=today.slice(0,7);day=today">今天</button><button @click="day=''">整月</button>
 </div>
 <div class="calendar-grid">
  <small v-for="w in '一二三四五六日'" :key="w">{{w}}</small>
  <button v-for="d in days" :key="d.key" data-reason="请选择本月日期" :disabled="!d.label" :class="{event:d.label&&d.active}" :aria-pressed="day===d.key" @click="day=day===d.key?'':d.key">{{d.label||''}}</button>
 </div>
 <small>青岛时间 · 待处理与进行中的交易，配送按预约时间显示，归还地点以双方约定为准。</small>
 <p v-if="!current.length&&!error">所选日期没有安排</p>
 <p v-for="e in current" :key="e.id+e.kind"><b>{{format(e.at)}} · {{e.kind}}</b> {{e.pending?'待接受 · ':''}}{{e.title}}<br>{{e.location}}</p>
</details>
<div v-else-if="time&&clashes.length" class="xy-callout clash" role="status">
 <b>前后 30 分钟内还有安排</b>
 <small>可考虑 {{nextFree}} 后再约，请同时确认卖家可约时段。</small>
 <p v-for="r in clashes" :key="r.id+r.kind">{{conflict(r)}} · {{format(r.at)}} {{r.kind}}「{{r.title}}」 · {{r.location}}</p>
</div>
<p v-if="!calendar&&new Set(locations).size>1" class="xy-callout">同一时间有不同交接点，建议先与卖家统一地点。</p>
<p v-if="error" role="alert">{{error}} <button type="button" @click="refresh">重试</button></p>
</template>
<style scoped>
.clash{border-left:4px solid var(--action);background:var(--wash)}.clash small{display:block;margin-top:6px}
.calendar-grid{display:grid;grid-template-columns:repeat(7,1fr);text-align:center;max-width:440px;gap:4px;margin:12px auto}
.calendar-grid button{padding:7px 0;position:relative;border-radius:12px;background:var(--paper)}
.calendar-grid .event:after{content:"";width:5px;height:5px;border-radius:50%;display:block;position:absolute;bottom:2px;left:calc(50% - 2px);background:var(--ink)}
summary{font-weight:700;cursor:pointer}p{overflow-wrap:anywhere}
</style>
