<script setup lang="ts">
import {computed,ref,useId} from 'vue'
import Mascot from './Mascot.vue'
const props=defineProps<{title:string;selling:boolean;zone:string;events:{label:string;createdAt:string}[];price:string|null;original:string|null}>()
const infoId=useId()
const flipped=ref(false)
const date=computed(()=>{
  const rent=props.zone==='RENT'
  const events=props.events.filter(e=>rent?['出租方确认收回','租用方确认归还'].includes(e.label):['交易完成，可评价对方','买家已签收 · 校园配送完成'].includes(e.label))
  if(rent&&new Set(events.map(e=>e.label)).size!==2)return
  const time=Date.parse(events.at(-1)?.createdAt||'')
  if(Number.isFinite(time))return new Date(time).toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai',dateStyle:'long'})
})
const cents=(v:string|null)=>v&&/^[0-9]+([.][0-9]{1,2})?$/.test(v)?Math.round(Number(v)*100):undefined
const value=computed(()=>['SALE','GRAD','RENT'].includes(props.zone)?cents(props.price):undefined)
const saving=computed(()=>{
  const before=cents(props.original),paid=value.value
  if(!props.selling&&props.zone!=='RENT'&&before&&paid!=null&&before>paid)return (before-paid)/100
})
</script>
<template>
  <button type="button" class="deal-card" :aria-label="(flipped?'返回成交纪念卡':'翻转成交纪念卡')+' · '+title" :aria-describedby="infoId" :aria-pressed="flipped" @click="flipped=!flipped">
    <span class="ticket" :class="{flipped}">
      <span class="face" :aria-hidden="flipped">
        <Mascot mode="done"/>
        <span class="summary" :id="!flipped?infoId:undefined"><small>校易集 · 成交纪念</small>
          <strong>{{zone==='RENT'?'已确认归还':'交易成功'}}</strong>
          <span>{{zone==='GIFT'?'一份闲置，一份心意':zone==='SWAP'?'换到彼此喜欢的好物':zone==='RENT'?'一次校园共享':selling?'给好物找到新主人':'淘到一件校园好物'}}</span>
          <b>{{title}}</b>
        </span>
        <small class="turn">翻面 ↻</small>
      </span>
      <span class="face back" :aria-hidden="!flipped">
        <span class="summary" :id="flipped?infoId:undefined"><b>{{title}}</b>
          <span v-if="date">{{zone==='RENT'?'归还':'完成'}}于 {{date}}</span>
          <strong v-if="value!=null">{{zone==='RENT'?'约定租金':'约定成交价'}} ¥{{(value/100).toFixed(2)}}</strong>
          <strong v-else>{{zone==='GIFT'?'赠送完成':zone==='SWAP'?'交换完成':'交易已完成'}}</strong>
          <span v-if="saving">比预约时标价节省 ¥{{saving.toFixed(2)}}</span>
        </span>
        <small class="turn">返回 ↻</small>
      </span>
    </span>
  </button>
</template>
<style scoped>
button.deal-card{display:block;width:100%;margin:14px 0;padding:0;border:none;border-radius:18px;background:none;text-align:left;perspective:950px;white-space:normal}
.ticket{display:grid;width:100%;transform-style:preserve-3d}
.ticket.flipped{transform:rotateY(180deg)}
.face{display:flex;align-items:center;gap:10px;position:relative;grid-area:1/1;min-width:0;padding:15px 12px;border-radius:18px;background:radial-gradient(circle at 12% 15%,#fff9b1,transparent 48%),linear-gradient(120deg,#ffd432,#fff0a1);color:#3e2a04;backface-visibility:hidden;font-size:13px;line-height:1.55}
.face.back{transform:rotateY(180deg);padding-inline:22px;background:linear-gradient(115deg,#ffed97,#ffd432)}
.face .buddy{flex:none;width:clamp(48px,16vw,78px);margin:0}
.summary{min-width:0;border-left:1px dashed #70500f69;padding-left:12px}
.summary>*{display:block;color:inherit}
.summary strong{font-size:1.1rem;margin:4px 0}
.summary b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.face small{font-size:12px;color:inherit}
.face:not(.back) small:first-child{display:block;padding-right:40px}
.turn{position:absolute;right:12px;top:8px}
.back b{padding-right:44px}
@media(prefers-reduced-motion:no-preference){.ticket{transition:transform .46s cubic-bezier(.22,.72,.21,1)}}
</style>
