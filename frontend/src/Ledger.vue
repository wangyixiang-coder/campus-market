<script setup lang="ts">
import {onMounted,ref,computed} from 'vue'
import {api} from './api'
import {dateText} from './delivery'
const emit=defineEmits<{totals:[active:number,saved:number]}>()
type Row={listingId?:string;id:string;kind:string;title:string;amount:string|null;fee:string|null;saved:number;date:string}
const loading=ref(true),rows=ref<Row[]>([]),error=ref(''),filter=ref('')
const yearOf=(date:string)=>new Date(Date.parse(date)+28800000).getUTCFullYear()
const thisYear=yearOf(new Date().toISOString()),year=ref(thisYear)
const years=computed(()=>[...new Set([thisYear,...rows.value.map(r=>yearOf(r.date))])].sort((a,b)=>b-a))
const annual=computed(()=>{
 const entries=rows.value.filter(r=>r.kind!=='配送'&&yearOf(r.date)===year.value)
 const total=(f:(r:Row)=>number)=>(entries.reduce((n,r)=>n+Math.round(100*f(r)),0)/100).toFixed(2)
 return {amount:total(r=>Number(r.amount)),saved:total(r=>Math.max(0,r.saved)),count:new Set(entries.map(r=>r.listingId??r.id)).size}
})
const visible=computed(()=>rows.value.filter(r=>!filter.value||r.kind===filter.value))
const totals=computed(()=>['买入','卖出','配送','议价节省'].map(kind=>({kind,sum:rows.value.reduce((n,r)=>n+(kind==='议价节省'?r.saved:r.kind===kind?Number(r.amount)+Number(r.fee):0),0).toFixed(2)})))
async function load(){
  loading.value=true
  try{const data=await api<{rows:Row[];active:number}>('community/ledger')
    rows.value=data.rows
    emit('totals',data.active,rows.value.reduce((n,r)=>n+Math.round(r.saved*100),0)/100)
    error.value=''}catch(e){error.value=(e as Error).message}finally{loading.value=false}
}
onMounted(load)
</script>
<template>
  <section class="ledger annual" aria-label="校园交易年度统计">
    <label>校园交易年度统计 <select v-model="year" aria-label="统计年份"><option v-for="y in years" :key="y" :value="y">{{y}} 年</option></select></label>
    <p v-if="loading" role="status">正在统计交易…</p>
    <div v-else-if="!error" class="sums"><div>成交金额<strong>¥{{annual.amount}}</strong></div><div>议价节省<strong>¥{{annual.saved}}</strong></div><div>闲置流转<strong>{{annual.count}} 件</strong></div></div>
    <p v-else role="alert">{{error}} <button @click="load">重试</button></p>
    <small>按青岛时间统计完成的买卖，成交额不含配送费，节省额按买入时的议价差计算，同件闲置只计一次。</small>
  </section>
  <details class="ledger"><summary>我的账单 · 交易与配送</summary>
    <p v-if="error" role="alert">{{error}} <button @click="load">重试</button></p>
    <div v-if="!loading&&!error" class="sums"><div v-for="t in totals" :key="t.kind">{{t.kind}}<strong>¥{{t.sum}}</strong></div></div>
    <small>按已完成订单的约定金额统计。买入含配送费，节省额按预约时标价和成交价的差额计算。</small>
    <select v-model="filter" aria-label="账单分类"><option value="">全部记录</option><option>买入</option><option>卖出</option><option>配送</option></select>
    <div class="ledger-lines">
      <p v-for="r in visible" :key="r.id">{{dateText(r.date)}} · {{r.kind}} · {{r.title}} <b>¥{{r.amount??'未记录'}}</b><small v-if="Number(r.fee)"> + 配送 ¥{{r.fee}}</small></p>
      <p v-if="!loading&&!error&&!visible.length">暂无记录</p>
    </div>
  </details>
</template>
<style scoped>
.annual label{display:flex;align-items:center;justify-content:space-between;gap:6px;font-weight:bold}.annual select{margin:0}.annual .sums{grid-template-columns:repeat(auto-fit,minmax(min(100%,105px),1fr))}.annual .sums div:first-child{background:var(--action);color:var(--on-action)}
.ledger{font-size:14px;padding:12px;border-radius:14px;margin:14px 0;border:1px solid var(--line);overflow-wrap:anywhere}
summary{cursor:pointer;font-weight:bold}
.sums{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:12px 0}
.sums div{padding:10px;background:var(--wash);border-radius:10px}
.sums strong{display:block;margin-top:4px;font-size:17px}
select{display:block;margin-top:12px;padding:8px}
.ledger-lines{max-height:280px;overflow:auto}
</style>
