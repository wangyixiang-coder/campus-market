<script setup lang="ts">
import {onMounted,onUnmounted,ref} from 'vue'
const key='xyj:guide:v1'
const index=ref(0)
const done=ref(!!localStorage.getItem(key))
const open=ref(!matchMedia('(max-width:700px)').matches)
const steps=[
 ['想买还是想卖？','找商品用顶部搜索，卖闲置点「＋」。点「青大地图」可以按交接地点找商品。'],
 ['先私聊，再预约','在商品页确认价格和成色，约在校内公共地点见面。验货前请勿转账。'],
 ['去「我的交易」看进度','卖家接受预约后，可以申请校园配送。收到商品并验货后再确认交接。']
]
function skip(){
  done.value=true
  localStorage.setItem(key,'done')
}
function sync(event:StorageEvent){
  if(event.key===key&&event.newValue)done.value=true
}
onMounted(()=>window.addEventListener('storage',sync))
onUnmounted(()=>window.removeEventListener('storage',sync))
</script>
<template>
  <aside v-if="!done&&open" class="guide xy-callout" aria-label="新手指引">
    <div><small>新手指引　{{index+1}} / 3</small><div aria-live="polite" :key="index"><h3>{{steps[index][0]}}</h3><p>{{steps[index][1]}}</p></div></div>
    <div class="xy-line"><button v-if="index" @click="index--">上一步</button><button @click="skip">跳过指引</button><button class="publish" @click="index===2?skip():index++">{{index===2?'开始逛逛':'下一步'}}</button></div>
  </aside>
  <button v-else-if="!done" class="guide-link" @click="open=true">新手指引 ↗</button>
</template>
<style scoped>
.guide{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
.guide h3{margin:5px 0}.guide p{font-size:14px;line-height:1.6}.guide-link{color:var(--mute);font-size:13px;padding:10px 0}.guide .xy-line{margin:0}
</style>
