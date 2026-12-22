<script setup lang="ts">
import {ref,watch} from 'vue'
import {api} from './api'
const props=defineProps<{id:string}>()
type Profile={badge:string;school:string|null;level:string;credit:number;completed:number;minutes:number|null;positive:number|null}
const seller=ref<Profile>(),failed=ref(false),retry=ref(0)
watch([()=>props.id,retry],async([id],_,cleanup)=>{
  let active=true
  cleanup(()=>{active=false})
  failed.value=false
  seller.value=undefined
  try{
    const data=await api<Profile>('community/people/'+id)
    if(active)seller.value=data
  }catch{if(active)failed.value=true}
},{immediate:true})
</script>
<template>
  <div class="trust-strip" aria-label="卖家信任信息" role="status">
    <template v-if="seller">
      <b :class="{verified:seller.badge?.includes('校园')}">{{seller.badge}} {{seller.school}}</b>
      <span>{{seller.level}} · 信用 {{seller.credit}}</span><span>成交 {{seller.completed}} 次</span>
      <span v-if="seller.positive!=null">好评 {{seller.positive}}%</span>
      <span>{{seller.minutes==null?'暂无回复统计':seller.minutes<1?'平均 1 分钟内回复':'平均 '+seller.minutes+' 分钟回复'}}</span>
      <small v-if="!seller.badge?.includes('校园')">校园身份尚未核实，建议在公共地点当面验货。</small>
    </template>
    <button v-else-if="failed" @click="retry++">信用信息暂未加载，点击重试</button>
    <small v-else>正在读取信用信息…</small>
  </div>
</template>
<style scoped>
.verified{background:var(--action);color:var(--on-action);padding:4px 8px;border-radius:8px}
.verified:before{content:'✓ ';font-weight:800}
</style>
