<script setup lang="ts">
import {notifySuccess} from './feedback'
import {onMounted,ref} from 'vue'
import PasswordInput from './PasswordInput.vue'
import MailForm from './MailForm.vue'
import {api} from './api'
const props=defineProps<{email:string;verified:boolean;uid:string;admin:boolean}>()
defineEmits<{verified:[]}>()
const history=ref<{device:string;kind:string;createdAt:string}[]>([])
const current=ref(''),confirm=ref(''),closing=ref(false)
async function closeAccount(){
 if(closing.value)return
 closing.value=true
 try{
   await api('auth/close','POST',{password:current.value,confirm:confirm.value})
   try{
     for(const storage of [localStorage,sessionStorage])for(const k of Object.keys(storage))if(k.split(':').includes(props.uid))storage.removeItem(k)
   }catch{}
   location.replace(location.pathname)
 }catch(e){error.value=(e as Error).message}
 finally{closing.value=false}
}
const rows=ref<{device:string;id:string;createdAt:string;current:boolean}[]>([]),error=ref('')
async function load(id?:string){
  try{
    if(id){await api('auth/devices/'+id,'POST',{});notifySuccess('该设备已退出登录')}
    rows.value=await api<typeof rows.value>('auth/devices')
    history.value=await api<typeof history.value>('auth/history')
    error.value=''
  }catch(e){error.value=(e as Error).message}
}
onMounted(()=>load())
</script>
<template>
  <p v-if="verified">✓ 邮箱已验证</p>
  <MailForm v-else :address="email" @done="$emit('verified')"/>
  <h3>登录设备</h3>
  <p role="alert" v-if="error">{{error}}</p>
  <div v-for="s in rows" :key="s.id" class="device">
    <b>{{s.current?'当前设备':'其他设备'}} · {{new Date(s.createdAt).toLocaleString('zh-CN')}}</b>
    <p>{{s.device}}</p><button class="danger" v-if="!s.current" @click="load(s.id)">退出该设备</button>
  </div>
  <details class="xy-entry"><summary>最近登录历史</summary>
    <div class="device" v-for="(h,i) in history" :key="i"><b>{{h.kind}} · {{new Date(h.createdAt).toLocaleString('zh-CN')}}</b><p>{{h.device}}</p></div>
    <p v-if="!history.length">还没有登录记录</p>
  </details>
  <details v-if="!props.admin" class="xy-entry"><summary>注销账号</summary>
    <form class="listing-form" @submit.prevent="closeAccount">
      <p>注销不可撤销。商品将下架，账号资料将匿名化，全部设备会退出。历史交易、聊天、评价、反馈及管理记录会保留。</p>
      <PasswordInput v-model="current" label="验证当前密码"/>
      <label>请填写「确认注销」<input v-model="confirm" required autocomplete="off"></label>
      <p v-if="error" role="alert">{{error}}</p>
      <button class="danger" :aria-busy="closing" :data-reason="!closing?'请先输入「确认注销」':undefined" :disabled="closing||confirm!=='确认注销'"><span class="submit-text">永久注销账号</span></button>
    </form>
  </details>
</template>
<style scoped>.device{padding:10px 0;font-size:13px}.device p{margin:8px 0;font-size:12px}</style>
