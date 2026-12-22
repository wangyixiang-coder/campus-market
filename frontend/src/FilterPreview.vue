<script setup lang="ts">
import {ref,computed,watch,onMounted} from 'vue'
import {api} from './api'
import {amount,type Results} from './listings'
import {notifySuccess} from './feedback'
const props=defineProps<{query:string;path:string;label:string;loggedIn:boolean}>()
const emit=defineEmits<{login:[]}>()
type Alert={id:string;criteria:Record<string,string>;name:string}
const preview=ref<Results>(),error=ref(''),note=ref(''),alerts=ref<Alert[]>([]),busy=ref(false)
const criteria=computed(()=>{
  const values=new URLSearchParams(props.query)
  if(values.get('sort')==='study')values.set('category','TEXTBOOK')
  for(const field of ['sort','feed','page','folder'])values.delete(field)
  if(!values.get('q'))values.delete('q')
  if(values.get('campaign')==='ALL')values.delete('campaign')
  return Object.fromEntries(values)
})
function key(data:Alert['criteria']){return JSON.stringify(Object.entries(data).sort(([a],[b])=>a.localeCompare(b)))}
const current=computed(()=>alerts.value.find(a=>key(a.criteria)===key(criteria.value)))
const eligible=computed(()=>!new URLSearchParams(props.query).has('feed')&&!!Object.keys(criteria.value).length)
watch(()=>props.path+'?'+props.query,(path,_,cleanup)=>{
  let active=true
  preview.value=undefined
  error.value=note.value=''
  const timer=setTimeout(async()=>{
    try{
      const data=await api<Results>('listings'+path+'&exact=1')
      if(active)preview.value=data
    }catch(e){if(active)error.value=(e as Error).message}
  },320)
  cleanup(()=>{active=false;clearTimeout(timer)})
},{immediate:true})
onMounted(async()=>{
  if(!props.loggedIn||props.path)return
  busy.value=true
  try{alerts.value=await api<Alert[]>('listings/alerts')}
  catch(e){note.value=(e as Error).message}finally{busy.value=false}
})
async function toggle(remove?:Alert){
  if(!props.loggedIn)return emit('login')
  if(busy.value)return
  busy.value=true
  note.value=''
  try{
    if(remove){
      await api('listings/alerts/'+remove.id,'DELETE')
      alerts.value=alerts.value.filter(a=>a.id!==remove.id)
      notifySuccess('到货提醒已关闭')
    }else{
      const name=props.label.trim().slice(0,80)||'我的筛选'
      const saved=await api<Alert>('listings/alerts','POST',{criteria:criteria.value,name})
      alerts.value=[saved,...alerts.value.filter(a=>a.id!==saved.id)]
      notifySuccess('筛选条件已保存，匹配后将收到站内提醒')
    }
  }catch(e){note.value=(e as Error).message}finally{busy.value=false}
}
</script>
<template>
  <section class="filter-preview" aria-label="筛选预览">
    <div class="xy-line">
      <b role="status">{{error||(preview?'精确匹配 '+preview.total+' 件':'正在预览…')}}</b>
      <button v-if="!path&&eligible" type="button" :aria-pressed="!!current" :data-reason="error||undefined" :disabled="busy||!!error" :aria-busy="busy" @click="toggle(current)">{{current?'关闭到货提醒':'保存条件并提醒'}}</button>
    </div>
    <ol v-if="preview?.items.length"><li v-for="i in preview.items.slice(0,3)" :key="i.id"><span>{{i.title}}</span><strong>{{amount(i)}}</strong></li></ol>
    <small v-if="!path&&!eligible">在集市选定分类、价格或其他条件后可开启到货提醒。</small>
    <details v-if="alerts.length">
      <summary>已开启 {{alerts.length}} 条提醒</summary>
      <div v-for="a in alerts" :key="a.id" class="xy-line"><span>{{a.name}}</span><button type="button" :disabled="busy" :aria-label="'关闭提醒 '+a.name" @click="toggle(a)">关闭</button></div>
    </details>
    <p v-if="note" role="alert">{{note}}</p>
  </section>
</template>
<style scoped>
.filter-preview{grid-column:1/-1;min-width:0;background:var(--wash);padding:8px 12px;border-radius:14px;font-size:14px;overflow-wrap:anywhere}
ol{padding:0;margin:4px 0}li{display:flex;gap:12px;padding:3px 0}li span{flex:1;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
summary{cursor:pointer;padding-block:10px}strong{color:var(--accent)}.xy-line span{flex:1;min-width:0}
</style>
