<script setup lang="ts">
import {onMounted,onUnmounted,ref,watch} from 'vue'
import {api} from './api'
import {tripStates,dateText} from './delivery'
const props=defineProps<{revision:number}>()
type State={jobs:{id:string;name:string|null;title:string;fee:string;campus:string;alert:string;status:keyof typeof tripStates;updatedAt:string}[];ranking:{id:string;name:string;count:number;score:number|null;positive:number|null;punctual:number|null}[]}
const state=ref<State>(),error=ref(''),sent=ref<string[]>([]),working=ref(false),onlyAlerts=ref(false)
let timer:number
async function refresh(){
  if(document.hidden)return
  try{state.value=await api('admin/dispatch');error.value=''}catch(e){error.value=(e as Error).message}
}
async function remind(id:string){
  working.value=true
  try{await api('admin/dispatch/'+id,'POST',{});sent.value.push(id)}catch(e){error.value=(e as Error).message}
  finally{working.value=false}
}
watch(()=>props.revision,refresh)
onMounted(()=>{refresh();timer=window.setInterval(refresh,20000)})
onUnmounted(()=>clearInterval(timer))
</script>
<template>
  <details class="dispatch"><summary>配送监控 · {{state?.jobs.length??0}} 单进行中 · {{state?.jobs.filter(j=>j.alert).length??0}} 条预警</summary>
    <p v-if="error" role="alert">{{error}}</p>
    <template v-if="state">
      <div class="trip-line"><small>每 20 秒刷新</small><button @click="onlyAlerts=!onlyAlerts">{{onlyAlerts?'查看全部':'只看预警'}}</button></div>
      <div v-for="j in state.jobs.filter(j=>!onlyAlerts||j.alert)" :key="j.id" class="trip-block">
        <strong>{{j.title}} · {{tripStates[j.status]}}</strong> <b v-if="j.alert" role="alert">{{j.alert}}</b>
        <p>{{j.campus}} · {{j.name||'等待接单'}} · ¥{{j.fee}} · {{dateText(j.updatedAt)}} 更新</p>
        <button v-if="j.alert" :data-reason="sent.includes(j.id)?'本次已发送提醒':undefined" :disabled="working||sent.includes(j.id)" @click="remind(j.id)">{{sent.includes(j.id)?'已提醒':'提醒相关人员'}}</button>
      </div>
      <h3>配送服务排行</h3>
      <div v-for="(r,i) in state.ranking" class="rank-row" :key="r.id"><b>{{i+1}}　{{r.name}} · {{r.count}} 单</b>
        <small>信用 {{r.score??'待积累'}} · 准时 {{r.punctual==null?'—':r.punctual+'%'}} · 好评 {{r.positive==null?'—':r.positive+'%'}}</small></div>
      <p v-if="!state.ranking.length">暂无已通过审核的配送员</p>
    </template>
  </details>
</template>
<style scoped>
.dispatch{border:1px solid var(--line);border-radius:16px;margin:14px 0;padding:16px;overflow-wrap:anywhere}
summary{cursor:pointer;font-weight:650}
.rank-row,.trip-line{display:flex;gap:12px;justify-content:space-between;flex-wrap:wrap;padding:12px 0}
.rank-row{border-top:1px solid var(--line)}
button{padding:8px 12px;border-radius:10px;background:var(--wash)}
</style>
