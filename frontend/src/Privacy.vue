<script setup lang="ts">
import {useConfirmation} from './feedback'
import {onMounted,ref} from 'vue'
import {api} from './api'
const visibility={publicProfile:'公开主页资料',shareOnline:'显示在线状态',shareMajor:'公开专业',shareGrade:'公开年级'}
const groups={chat:'私信',drop:'收藏降价',wish:'心愿匹配',trade:'交易',delivery:'校园配送',quiet:'定时免打扰'}
type Settings=Record<keyof typeof visibility,boolean>&{alerts:Record<keyof typeof groups,boolean>&{start:string;end:string}}
const emit=defineEmits<{saved:[]}>()
const form=ref<Settings>(),busy=ref(false),error=ref('')
async function load(){
  error.value=''
  try{form.value=await api<Settings>('community/privacy')}catch(e){error.value=(e as Error).message}
}
const {checked,confirmAction}=useConfirmation()
async function save(){
  if(!form.value||busy.value)return
  busy.value=true;error.value=''
  try{
    await api('community/privacy','PUT',form.value)
    confirmAction('已保存隐私与通知设置')
    emit('saved')
    window.dispatchEvent(new Event('market-refresh'))
  }catch(e){error.value=(e as Error).message}finally{busy.value=false}
}
onMounted(load)
</script>
<template>
<form class="privacy" v-if="form" @submit.prevent="save">
  <h3>隐私中心</h3>
  <small>关闭公开主页后，头像、简介、学校名称、主页商品及评价明细会隐藏。昵称、校区、信用统计和你发布的商品信息仍可见。</small>
  <label v-for="(label,k) in visibility" :key="k">{{label}}<input type="checkbox" role="switch" v-model="form[k]" :disabled="busy||(!form.publicProfile&&k!=='publicProfile')"></label>
  <h3>消息通知</h3>
  <small>控制导航角标。关闭提醒后，消息中心和待办仍保留记录。免打扰按青岛时间生效，可跨午夜。</small>
  <label v-for="(label,k) in groups" :key="k">{{label}}<input type="checkbox" role="switch" v-model="form.alerts[k]" :disabled="busy"></label>
  <div class="pair" v-if="form.alerts.quiet">
    <label>从<input type="time" v-model="form.alerts.start" required></label>
    <label>到<input type="time" v-model="form.alerts.end" required></label>
  </div>
  <button class="publish" :class="{confirmed:checked}" :disabled="busy" :aria-busy="busy"><span class="submit-text">保存隐私与通知</span></button>
</form>
<p role="alert" v-if="error">{{error}} <button v-if="!form" @click="load">重试</button></p>
</template>
<style scoped>
.privacy label{display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-bottom:1px solid var(--line)}
.privacy small{display:block;color:var(--mute);line-height:1.7}
.privacy input[type=checkbox]{width:21px;height:21px;accent-color:var(--action)}
.privacy .publish{margin-top:16px;width:100%}
</style>
