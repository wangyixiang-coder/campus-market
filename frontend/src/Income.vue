<script setup lang="ts">
import {computed,ref,watch} from 'vue'
import {api} from './api'
import {feeText,dateText} from './delivery'
const props=defineProps<{count:number}>()
type Row={id:string;finishedAt:string;settledAt:string|null;fee:string;appointment:{listing:{title:string}}}
const date=(t:number)=>new Date(t+28800000).toISOString().slice(0,10)
const day=ref(date(Date.now())),period=ref('日'),rows=ref<Row[]>([]),busy=ref(false),error=ref(''),opened=ref(false)
const filtered=computed(()=>{
 if(period.value==='待结算')return rows.value.filter(r=>!r.settledAt&&Number(r.fee)>0)
 const d=Date.parse(day.value)
 const monday=d-((new Date(d).getUTCDay()+6)%7)*86400000
 return rows.value.filter(r=>{
  const key=date(Date.parse(r.finishedAt))
  if(period.value==='月')return key.slice(0,7)===day.value.slice(0,7)
  if(period.value==='周')return Date.parse(key)>=monday&&Date.parse(key)<monday+604800000
  return key===day.value
 })
})
const total=(rows:Row[])=>'¥'+(rows.reduce((s,r)=>s+Math.round(Number(r.fee)*100),0)/100).toFixed(2)
async function load(row?:Row){
 if(busy.value||!opened.value)return
 busy.value=true;error.value=''
 try{
  if(row)await api('trade/delivery/income/'+row.id,'PUT',{settled:!row.settledAt})
  rows.value=await api<Row[]>('trade/delivery/income')
 }catch(e){error.value=(e as Error).message}finally{busy.value=false}
}
watch(()=>props.count,()=>load())
</script>
<template>
<details class="xy-callout" @toggle="opened=($event.target as HTMLDetailsElement).open;load()">
 <summary>配送收入与待结算</summary>
 <div class="xy-line">
  <button v-for="p in ['日','周','月','待结算']" :key="p" :aria-pressed="period===p" @click="period=p">{{p}}</button>
  <input v-if="period!=='待结算'" type="date" aria-label="账单日期" v-model="day">
 </div>
 <small>按青岛时间签收日统计，周一至周日。收款标记仅用于个人记账，历史单请核对线下收款。</small>
 <p>{{filtered.length}} 单 · 应收 {{total(filtered)}} · 待结算 {{total(filtered.filter(r=>!r.settledAt))}}</p>
 <p v-if="error" role="alert">{{error}}<button @click="load()">重试</button></p>
 <div class="xy-line" v-for="r in filtered" :key="r.id">
  <small>{{dateText(r.finishedAt)}} · {{r.appointment.listing.title}}</small><b>{{feeText(r.fee)}}</b>
  <button v-if="Number(r.fee)" @click="load(r)" :disabled="busy">{{r.settledAt?'已收款 · 撤销':'标记已收款'}}</button>
 </div>
</details>
</template>
