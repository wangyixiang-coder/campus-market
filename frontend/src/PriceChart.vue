<script setup lang="ts">
import {computed} from 'vue'
import {dateText} from './delivery'
const props=defineProps<{target?:string|null;prices:{createdAt:string;price:string}[]}>()
const values=computed(()=>props.prices.map(p=>Number(p.price)))
const low=computed(()=>Math.min(...values.value)),high=computed(()=>Math.max(...values.value))
function y(price:number){
  const floor=Math.min(low.value,Number(props.target||low.value)),ceil=Math.max(high.value,Number(props.target||high.value))
  return 65-55*(price-floor)/(ceil-floor||1)
}
const points=computed(()=>values.value.map((p,i)=>[10+280*i/Math.max(1,values.value.length-1),y(p)]))
</script>
<template>
  <details v-if="prices.length" class="price-chart">
    <summary>价格记录 · 最低 ¥{{low}} <small>共 {{prices.length}} 次</small></summary>
    <svg v-if="prices.length>1||target" viewBox="0 0 300 78" role="img" aria-label="历次标价变化">
      <path d="M8 10H292M8 38H292M8 65H292" stroke="var(--line)" stroke-dasharray="4 4"/>
      <path v-if="target" :style="{translate:'0 '+y(+target)+'px'}" class="target-line" d="M8 0H292" stroke="currentColor" stroke-dasharray="4 4"/>
      <polyline pathLength="1" :points="points.map(p=>p.join(',')).join(' ')" fill="none" stroke="var(--price)" stroke-width="2.5"/>
      <circle v-for="([x,y],i) in points" :key="i" :cx="x" :cy="y" r="3" fill="var(--price)"><title>¥{{values[i]}}</title></circle>
    </svg>
    <small v-if="target">虚线为期望价 ¥{{target}}</small>
    <div><p v-for="(p,i) in prices" :key="i">{{dateText(p.createdAt)}} · ¥{{p.price}}</p></div>
  </details>
</template>
<style scoped>
.price-chart{border-radius:12px;padding:12px;background:var(--dim);font-size:14px;margin:8px 0}
.price-chart summary{cursor:pointer;color:var(--accent);font-weight:650}
.price-chart svg{width:100%;max-height:130px}
.price-chart div{max-height:130px;overflow:auto}
@media(prefers-reduced-motion:no-preference){
 .price-chart[open] polyline{stroke-dasharray:1;animation:draw-curve .54s ease-out}
 .price-chart[open] circle{animation:dot-in .16s .4s both}
 .target-line{transition:translate .36s;animation:target-in .34s ease-out}
 @keyframes draw-curve{from{stroke-dashoffset:1}}
 @keyframes dot-in{from{opacity:0}}
 @keyframes target-in{from{translate:0 75px;opacity:0}}
}
</style>
