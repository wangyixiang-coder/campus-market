<script setup lang="ts">
import {ref,onUnmounted,nextTick} from 'vue'
import {dateText,type TradeRequest} from './delivery'
const props=defineProps<{id:string;request:TradeRequest}>()
const body=ref(''),error=ref(''),busy=ref(false),open=ref(false)
const panel=ref<HTMLDetailsElement>(),composer=ref<HTMLInputElement>()
defineExpose({async contact(){
  if(!panel.value)return
  panel.value.open=true
  await nextTick()
  composer.value?.focus()
  composer.value?.scrollIntoView({block:'center'})
}})
const messages=ref<{id:number;sender:string;body:string;createdAt:string}[]>([])
const path='/delivery/trips/'+props.id
let timer:number
async function refresh(){
  if(!open.value||document.hidden)return
  try{
    messages.value=(await props.request<{messages:typeof messages.value}>(path)).messages
    error.value=''
  }catch(e){error.value=(e as Error).message}
}
function toggle(event:Event){
  open.value=(event.target as HTMLDetailsElement).open
  clearInterval(timer)
  if(open.value){void refresh();timer=window.setInterval(refresh,5000)}
}
async function send(){
  if(!body.value||busy.value)return
  busy.value=true
  try{await props.request(path,'POST',{action:'say',body:body.value});body.value='';await refresh()}
  catch(e){error.value=(e as Error).message}
  finally{busy.value=false}
}
onUnmounted(()=>clearInterval(timer))
</script>
<template>
  <details ref="panel" class="group-chat" @toggle="toggle">
    <summary>配送群聊 · 买卖双方和配送员</summary>
    <p>请当面核对交接码。退单或交易结束后群聊自动清除。</p>
    <div class="history" aria-live="polite">
      <div v-for="m in [...messages].reverse()" :key="m.id"><small>{{m.sender}} · {{dateText(m.createdAt)}}</small><p>{{m.body}}</p></div>
    </div>
    <form class="listing-form" @submit.prevent="send">
      <input ref="composer" placeholder="商量取送细节" aria-label="群聊消息" maxlength="300" v-model.trim="body" required>
      <button class="publish" :aria-busy="busy" :data-reason="!body?'请先输入消息':undefined" :disabled="busy||!body"><span class="submit-text">发送</span></button>
    </form>
    <p v-if="error" role="alert">{{error}}</p>
  </details>
</template>
<style scoped>
.group-chat{padding:10px;border-radius:12px;margin:10px 0;font-size:13px}
summary{cursor:pointer;font-weight:650}
.history{max-height:215px;overflow:auto;display:flex;flex-direction:column-reverse}
.history>div{background:var(--wash);border-radius:10px;padding:7px;margin-bottom:6px}
.history p{color:var(--ink);margin:2px 0;white-space:pre-wrap}
.group-chat form{display:flex;gap:6px;align-items:center}
.group-chat input{min-width:0;margin:0;height:40px;font-size:14px}
.group-chat button{flex:none;padding:9px 12px;border-radius:10px}
</style>
