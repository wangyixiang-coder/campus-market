<script setup lang="ts">
import {ref,onMounted,onUnmounted,computed} from 'vue'
import {api} from './api'
const emit=defineEmits<{chat:[id:string];order:[kind:string,id:string]}>()
const labels={reply:'待回复',arrange:'待交易',review:'待评价',delivery:'待配送'}
type Kind=keyof typeof labels
type Summary=Record<Kind,{id:string;text:string;time?:string}[]>
const data=ref<Summary>(),error=ref(''),current=ref<Kind>()
const total=computed(()=>Object.values(data.value||{}).reduce((n,rows)=>n+rows.length,0))
async function load(){
 try{data.value=await api<Summary>('center/todo');error.value=''}
 catch(e){error.value=(e as Error).message}
}
onMounted(()=>{
  void load()
  window.addEventListener('market-refresh',load)
  window.addEventListener('refresh-todo',load)
})
onUnmounted(()=>{
  window.removeEventListener('market-refresh',load)
  window.removeEventListener('refresh-todo',load)
})
</script>
<template>
  <details v-if="total || error" class="todo" :open="false" @toggle="($event.target as HTMLDetailsElement).open&&load()">
    <summary>我的待办 <b>{{error?'待刷新':total}}</b></summary>
    <div v-if="data" class="xy-line">
      <button v-for="(label,k) in labels" :key="k" :aria-pressed="current===k" @click="current=k">{{label}} {{data[k].length}}</button>
    </div>
    <p v-if="error" role="alert">{{error}} <button @click="load">重试</button></p>
    <template v-if="current&&data">
      <button class="row-link" v-for="row in data[current]" :key="row.id" @click="current==='reply'?emit('chat',row.id):emit('order',current==='delivery'?'courier':'trade',row.id)">
        {{row.text}} {{row.time?new Date(row.time).toLocaleString('zh-CN'):''}} ↗
      </button>
      <small v-if="!data[current].length">暂时没有{{labels[current]}}事项</small>
    </template>
  </details>
</template>
<style scoped>
.todo{background:var(--paper);border:1px solid var(--line);border-radius:15px;padding:12px 16px;margin:8px 0}
summary{cursor:pointer;font-weight:700}summary b{margin-left:6px;color:var(--mute);font-size:14px}
.row-link{display:block;max-width:100%;text-align:left;overflow-wrap:anywhere;padding:10px 0}
</style>
