<script setup lang="ts">
import {notifySuccess} from './feedback'
import {ref} from 'vue'
import {api} from './api'
const props=defineProps<{word:string}>()
const emit=defineEmits<{search:[word:string]}>()
const dialog=ref<HTMLDialogElement>()
const terms=ref<string[]>([]),term=ref(''),note=ref(''),busy=ref(false)
async function load(){
  try{terms.value=await api<string[]>('community/keywords')}catch(e){note.value=(e as Error).message}
}
function open(){
  term.value=props.word.slice(0,40)
  note.value=''
  dialog.value?.showModal()
  void load()
}
async function toggle(value:string,enabled:boolean){
  if(!value.trim()||busy.value)return
  busy.value=true
  try{
    await api('community/keywords','POST',{term:value,enabled})
    note.value='';notifySuccess(enabled?'订阅已保存':'已取消订阅')
    term.value=''
    await load()
  }catch(e){note.value=(e as Error).message}finally{busy.value=false}
}
</script>
<template>
<button class="subscribe" @click="open">关键词订阅</button>
<dialog v-sheet ref="dialog">
  <button class="close" @click="dialog?.close()" aria-label="关闭订阅">×</button>
  <form class="listing-form" @submit.prevent="toggle(term,true)">
    <h2>关键词订阅</h2>
    <p>新商品标题匹配时，在「消息 → 通知」提醒你。</p>
    <label>关键词<input v-model="term" maxlength="40" required placeholder="如 高等数学"></label>
    <button class="primary" :disabled="busy">添加订阅</button>
    <p role="status">{{note}}</p>
  </form>
  <div v-for="s in terms" :key="s" class="pair">
    <button @click="dialog?.close();emit('search',s)">{{s}}</button>
    <button :disabled="busy" @click="toggle(s,false)">取消订阅</button>
  </div>
</dialog>
</template>
