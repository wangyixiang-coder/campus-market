<script setup lang="ts">
import {computed,ref,watch} from 'vue'
import {api,ApiError} from './api'
import {riderStates,type Rider} from './delivery'
type Applicant = Rider & {user:{displayName:string;verification:string;school:string|null;campus:string;banned:boolean};_count:{deliveries:number}}
const props=defineProps<{revision:number}>()
const emit=defineEmits<{expired:[]}>()
const rows=ref<Applicant[]>([]),busy=ref(false),error=ref(''),notes=ref<Record<string,string>>({})
const expanded=ref(false)
const pending=computed(()=>rows.value.filter(c=>c.status==='PENDING').length)
const filter=ref('')
const data=computed(()=>rows.value.filter(c=>!filter.value||filter.value===c.status))
async function load(c?:Applicant,status?:Rider['status']){
  if(busy.value)return
  busy.value=true
  error.value=''
  try{
    if(c){
      await api('admin/couriers/'+c.userId,'POST',{note:notes.value[c.userId],updatedAt:c.updatedAt,status})
      delete notes.value[c.userId]
    }
    rows.value=(await api<{couriers:Applicant[]}>('admin/couriers')).couriers
    if(pending.value)expanded.value=true
  }catch(e){
    if(e instanceof ApiError&&e.status===401)emit('expired')
    error.value=(e as Error).message
  }finally{busy.value=false}
}
watch(()=>props.revision,()=>load(),{immediate:true})
</script>
<template>
  <details class="rider-admin" :open="expanded||!!error" @toggle="expanded=($event.target as HTMLDetailsElement).open">
    <summary>校园配送员 · {{pending}} 待审</summary>
    <div class="trip-line">
      <select aria-label="配送员状态" v-model="filter">
        <option value="">全部配送员</option>
        <option v-for="(label,key) in riderStates" :key="key" :value="key">{{label}}</option>
      </select>
      <button :disabled="busy" @click="load()">刷新</button>
    </div>
    <p role="alert" v-if="error">{{error}}</p>
    <p v-else-if="!data.length&&!busy">暂无匹配的配送员申请</p>
    <div v-for="c in data" :key="c.userId" class="trip-block">
      <div class="trip-line"><b>{{c.user.displayName}} · {{c.campus}}</b><strong>{{riderStates[c.status]}}</strong></div>
      <p>{{c.user.verification==='VERIFIED'?c.user.school+' · 已认证':'未认证学校'}} · 正在配送 {{c._count.deliveries}} 单</p>
      <p>{{c.statement}}</p>
      <p v-if="c.note">上次处理 · {{c.note}}</p>
      <p v-if="c.campus!==c.user.campus||c.user.banned">{{c.user.banned?'账号已停用':'校区已变更，需重新申请'}}</p>
      <form v-if="c.status!=='REJECTED'" class="listing-form" @submit.prevent>
        <label>审核意见<input v-model.trim="notes[c.userId]" maxlength="200" placeholder="填写理由，申请人可见"></label>
        <div class="trip-controls">
          <button v-if="c.status==='PENDING'" type="button" :data-reason="!notes[c.userId]?'请填写审核备注':undefined" :disabled="busy||!notes[c.userId]" @click="load(c,'REJECTED')">驳回</button>
          <button v-if="c.status==='APPROVED'" type="button" :data-reason="!notes[c.userId]?'请填写审核备注':undefined" :disabled="busy||!notes[c.userId]" @click="load(c,'PAUSED')">暂停接单</button>
          <button v-else type="button" class="publish" :data-reason="c.user.banned?'该账号已被停用':c.campus!==c.user.campus?'申请校区与当前校区不一致':!notes[c.userId]?'请填写审核备注':undefined" :disabled="busy||!notes[c.userId]||c.user.banned||c.campus!==c.user.campus" @click="load(c,'APPROVED')">{{c.status==='PAUSED'?'恢复接单':'通过申请'}}</button>
        </div>
      </form>
    </div>
  </details>
</template>
<style scoped>
.rider-admin{margin:14px 0;padding:16px;border:1px solid var(--line);border-radius:16px}
summary{cursor:pointer;font-weight:650}
summary+.trip-line{margin-top:16px}
.rider-admin select{max-width:75%;border-radius:10px;padding:8px}
</style>
