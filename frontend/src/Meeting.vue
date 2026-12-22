<script setup lang="ts">
import {notifySuccess} from './feedback'
import {computed,ref} from 'vue'
import CampusMap from './CampusMap.vue'
import {api} from './api'
import {allPoints,pointOf,lookup} from './qdu'
import {distance,walk} from './geo'
const props=defineProps<{order:{meetingPlace:string|null;meetingVersion:number;buyerAgreed:boolean;sellerAgreed:boolean;listing:{location:string}};selling:boolean;id:string;mine?:string|null;peer?:string|null;campus?:string}>()
const emit=defineEmits<{change:[]}>()
const open=ref(false),choice=ref(''),error=ref(''),busy=ref(false)
const proposed=ref(''),choosing=ref(false)
const locked=computed(()=>props.order.buyerAgreed&&props.order.sellerAgreed)
const agreed=computed(()=>props.selling?props.order.sellerAgreed:props.order.buyerAgreed)
const point=computed(()=>props.order.meetingPlace||props.order.listing.location)
async function confirm(place:string){
 if(busy.value)return
 busy.value=true;error.value=''
 try{
  await api('trade/appointments/'+props.id+'/meeting','POST',{place,version:props.order.meetingVersion})
  notifySuccess('交接点已确认');choosing.value=false;proposed.value='';emit('change')
 }catch(e){error.value=(e as Error).message;emit('change')}finally{busy.value=false}
}
const picks=computed(()=>{
  const x=pointOf(props.mine||''),y=pointOf(props.peer||'')
  if(!x?.position||!y?.position||x.c!==y.c)return []
  return allPoints.filter(p=>p.c===x.c&&p.position&&(/出入口|餐饮/.test(p.tag)||/广场|图书馆|体育馆/.test(p.name)))
    .map(p=>({p,a:distance(x.position!,p.position!),b:distance(y.position!,p.position!)}))
    .sort((a,b)=>Math.max(a.a,a.b)-Math.max(b.a,b.b)).slice(0,3)
})
async function set(place:string|null){
  busy.value=true;error.value=''
  try{await api('trade/appointments/'+props.id+'/point','POST',{place});notifySuccess('出发点已更新');open.value=false;choice.value='';emit('change')}
  catch(e){error.value=(e as Error).message}finally{busy.value=false}
}
</script>
<template>
<section class="xy-callout">
  <span v-if="locked" class="joined" aria-hidden="true"><i></i><i></i></span>
  <b>{{locked?'已锁定交接点':agreed?'等对方确认交接点':'确认交接点'}}</b>
  <p>{{point}}</p>
  <div class="xy-line">
    <button v-if="!agreed" class="publish" :disabled="busy" @click="confirm(point)">确认此地点</button>
    <button :disabled="busy" @click="choosing=!choosing">{{choosing?'收起地图':'更换地点'}}</button>
    <a v-if="lookup(point)" :href="lookup(point)" target="_blank" rel="noreferrer">高德导航 ↗</a>
  </div>
  <template v-if="choosing">
    <CampusMap :campus="campus" :selected="proposed||point" @choose="proposed=$event"/>
    <small>提交新地点会解除原锁定，需对方重新确认。</small>
    <button :data-reason="!busy?'请选择一个不同的交接地点':undefined" :disabled="busy||!proposed||point===proposed" @click="confirm(proposed)">提议并确认 {{proposed}}</button>
  </template>
  <p v-if="error" role="alert">{{error}}</p>
</section>
<details class="xy-callout" @toggle="open=($event.target as HTMLDetailsElement).open">
 <summary>推荐居中交接点 {{mine?'· 已选出发点':''}}</summary>
 <p>双方都确认后对方可见，随时可撤回。请选择附近公共地标。</p>
 <CampusMap v-if="open" :selected="choice||mine||''" :campus="campus" @choose="choice=$event"/>
 <div class="xy-line"><button :data-reason="!busy?'请选择有坐标的校园地点':undefined" :disabled="busy||!pointOf(choice)?.position" @click="set(choice)">确认共享选点</button><button v-if="mine" class="danger" :disabled="busy" @click="set(null)">撤回</button></div>
 <template v-if="peer&&mine">
   <p>{{mine}} ↔ {{peer}}</p>
   <a v-for="r in picks" :key="r.p.full" :href="lookup(r.p.full)" target="_blank" rel="noreferrer">{{r.p.name}} ↗　你约 {{walk(r.a)}} · 对方约 {{walk(r.b)}}</a>
   <small v-if="picks.length">优先缩短较远一方的路程。按直线距离 × 1.25、每分钟 75 米估算，未计算围墙和台阶，请在聊天中确认。</small>
   <small v-else>请选择同一校区内有坐标的地点。</small>
 </template>
 <p v-else-if="mine">等待对方选点</p>
</details>
</template>
<style scoped>
.joined{display:inline-flex;vertical-align:middle;margin:0 7px 2px 0}
.joined i{width:16px;height:16px;border-radius:50%;border:2px solid var(--paper);background:var(--ink)}
.joined i+i{background:#ffc800;margin-left:-5px}
@media(prefers-reduced-motion:no-preference){.joined i{animation:meet .45s cubic-bezier(.23,1.5,.4,1)}.joined i+i{--from:14px}@keyframes meet{from{translate:var(--from,-14px) 0;opacity:0}}}
a{display:block;margin:8px 0;color:var(--ink)}summary{cursor:pointer}</style>