<script lang="ts">
import {ref} from 'vue'
const now=ref(Date.now())
let timer=0,subscribers=0
function tick(){now.value=Date.now()}
function schedule(){
  clearInterval(timer)
  if(!document.hidden&&subscribers){
    tick()
    timer=window.setInterval(tick,1000)
  }
}
</script>
<script setup lang="ts">
import {computed,onMounted,onUnmounted} from 'vue'
import RollingText from './RollingText.vue'
import {pointOf} from './qdu'
import {distance} from './geo'
import type {Trip} from './delivery'
const props=defineProps<{trip:Trip;pickup:string;time:string;paused?:boolean}>()
onMounted(()=>{
  if(++subscribers===1){
    document.addEventListener('visibilitychange',schedule)
    schedule()
  }
})
onUnmounted(()=>{
  if(--subscribers===0){
    document.removeEventListener('visibilitychange',schedule)
    clearInterval(timer)
  }
})
const estimate=computed(()=>{
 const d=props.trip
 if(props.paused)return '配送暂停，恢复后更新预计时间'
 if(d.status==='ARRIVED')return '已到达送达点'
 if(d.status==='DONE')return ''
 const x=pointOf(props.pickup)?.position,y=pointOf(d.destination)?.position
 const walk=x&&y?Math.ceil(distance(x,y)*1.25/75):12
 const transit=d.status==='TRANSIT'
 const base=transit?Date.parse(d.transitAt||d.updatedAt):Math.max(Date.parse(d.updatedAt),Date.parse(props.time))
 const minutes=Math.max(2,walk)+(d.size==='大件'?5:d.size==='中件'?2:0)+(transit?0:d.status==='PICKUP'?3:8)
 const eta=base+minutes*60000
 if(!Number.isFinite(eta))return '暂时无法估算送达时间'
 const label=new Date(eta).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Shanghai'})
 return {eta,label,hasPoints:!!(x&&y),pending:d.status==='REQUESTED'?'，待卖家同意':d.status==='OPEN'?'，待接单':''}
})
const text=computed(()=>{
 const info=estimate.value
 if(typeof info==='string')return info
 const left=Math.ceil((info.eta-now.value)/1000)
 if(left<=0)return '已超过预计送达时间，请联系交易方确认进度'
 const clock=[Math.floor(left/3600),Math.floor(left%3600/60),left%60].map(n=>String(n).padStart(2,'0')).join(':')
 return {label:'预计 '+info.label+' 送达 · 剩余 ',clock,soon:left<=300,note:(info.hasPoints?' · 按步行距离估算':' · 地点无坐标，暂按步行 12 分钟估算')+info.pending}
})
</script>
<template><small v-if="text" class="eta"><template v-if="typeof text==='string'">{{text}}</template><template v-else>{{text.label}}<b :class="{soon:text.soon}"><RollingText :text="text.clock"/></b>{{text.note}}</template></small></template>
<style scoped>.eta .soon{color:var(--price)}@media(prefers-reduced-motion:no-preference){.eta b{transition:color .45s}}.eta{font-variant-numeric:tabular-nums;display:block;margin:8px 0;color:var(--mute);line-height:1.55}</style>
