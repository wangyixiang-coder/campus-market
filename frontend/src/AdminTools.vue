<script setup lang="ts">
import {notifySuccess} from './feedback'
import {ref} from 'vue'
import {api} from './api'
const emit=defineEmits<{refresh:[]}>()
const logs=ref<{id:number;action:string;actor:string;note:string;target:string;createdAt:string}[]>([])
const news=ref<{id:string;body:string}[]>([])
const note=ref(''),body=ref(''),error=ref(''),busy=ref(false)
const panel=ref<HTMLDialogElement>()
const mode=ref<'ban'|'violation'|'logs'>('logs')
const person=ref({id:'',displayName:'',banned:false})
async function load(target=''){
  try{
    logs.value=await api<typeof logs.value>('admin/logs'+(target?'?target='+encodeURIComponent(target):''))
    news.value=(await api<{bulletins:typeof news.value}>('discover')).bulletins
  }catch(e){error.value=(e as Error).message}
}
function open(user:typeof person.value,action:typeof mode.value){
  person.value=user
  mode.value=action
  note.value=error.value=''
  logs.value=[]
  if(action==='logs')load(user.id)
  panel.value?.showModal()
}
defineExpose({open})
async function post(path:string,data:object){
  if(busy.value)return
  busy.value=true
  error.value=''
  try{
    await api('admin/'+path,'POST',data)
    panel.value?.close()
    notifySuccess('管理操作已完成')
    body.value=''
    await load()
    emit('refresh')
  }catch(e){error.value=(e as Error).message}
  finally{busy.value=false}
}
</script>
<template>
  <details @toggle="load()">
    <summary>公告管理与操作日志</summary>
    <form class="listing-form" @submit.prevent="post('bulletins',{body})">
      <label>首页公告<textarea v-model="body" rows="2" maxlength="300" required></textarea></label>
      <button class="publish" :disabled="busy">发布公告</button>
    </form>
    <div class="notice-row" v-for="n in news" :key="n.id">{{n.body}} <button class="danger" @click="post('bulletins/'+n.id,{})" :disabled="busy">撤回</button></div>
    <h3>最近操作</h3><button @click="load()">刷新全部日志</button>
    <p v-for="row in logs" :key="row.id">{{new Date(row.createdAt).toLocaleString('zh-CN')}} · {{row.action}} · {{row.note}}<br>管理员 {{row.actor}} · 对象 {{row.target}}</p>
  </details>
  <p v-if="error&&!panel?.open" role="alert">{{error}}</p>
  <dialog v-sheet ref="panel">
    <h2>{{person.displayName}}</h2>
    <template v-if="mode==='logs'">
      <h3>账号处理记录</h3><p v-if="!logs.length">暂无记录</p>
      <p v-for="row in logs" :key="row.id">{{new Date(row.createdAt).toLocaleString('zh-CN')}} · {{row.action}} · {{row.note}}</p>
      <button @click="panel?.close()">关闭记录</button>
    </template>
    <form class="listing-form" v-else @submit.prevent="post('users/'+person.id+'/'+mode,{enabled:!person.banned,note})">
      <h3>{{mode==='violation'?'登记违规':person.banned?'解封账号':'封禁账号并退出所有登录设备'}}</h3>
      <label>处理依据（本人可见）<textarea required maxlength="300" v-model="note"></textarea></label>
      <div class="pair"><button type="button" @click="panel?.close()">取消</button><button :class="mode==='ban'&&!person.banned?'danger':'publish'" :aria-busy="busy" :disabled="busy"><span class="submit-text">确认处理</span></button></div>
    </form>
    <p v-if="error" role="alert">{{error}}</p>
  </dialog>
</template>
<style scoped>
details{margin:16px 0;padding:18px;border-radius:16px}
summary{cursor:pointer;font-weight:650}
p,.notice-row{padding:12px 0;border-bottom:1px solid var(--line);font-size:14px;line-height:1.65}
.notice-row{display:flex;justify-content:space-between;gap:12px}.notice-row button{flex:none}
form button{margin-top:14px}
</style>
