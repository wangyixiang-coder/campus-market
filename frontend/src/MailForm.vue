<script setup lang="ts">
import {notifySuccess} from './feedback'
import PasswordInput from './PasswordInput.vue'
import {ref,onMounted,onUnmounted,watch} from 'vue'
import {api} from './api'
const props=defineProps<{address?:string}>()
const emit=defineEmits<{done:[];back:[]}>()
const email=ref(props.address??''),code=ref(''),password=ref(''),error=ref(''),hint=ref(''),busy=ref(false)
const remaining=ref(0),sendingCode=ref(false),available=ref<boolean>()
let timer:number
watch(email,()=>{remaining.value=0;code.value=hint.value=''})
onMounted(async()=>{
 timer=window.setInterval(()=>{if(remaining.value>0)remaining.value--},1000)
 try{available.value=(await api<{configured:boolean}>('mail/status')).configured}catch{}
})
onUnmounted(()=>clearInterval(timer))
async function submit(send=false){
  if(busy.value)return
  busy.value=true
  sendingCode.value=send
  error.value=hint.value=''
  try{
    const input={email:email.value.trim(),purpose:props.address?'verify':'reset'}
    if(send){
      await api('mail/code','POST',input)
      remaining.value=60
      hint.value='如邮箱有效，请在 10 分钟内输入邮件中的验证码。每分钟可发送一次。'
    }else{
      await api('mail/confirm','POST',{...input,code:code.value.trim(),password:props.address?undefined:password.value})
      notifySuccess(props.address?'邮箱已验证':'密码已重置，请重新登录')
      emit('done')
    }
  }catch(e){error.value=(e as Error).message}
  finally{busy.value=sendingCode.value=false}
}
</script>
<template>
<form class="mail listing-form" @submit.prevent="submit()">
  <h2 v-if="!address">找回密码</h2>
  <label>账号邮箱<input v-model="email" type="email" required :disabled="!!address" autocomplete="email"></label>
  <p v-if="available===false" role="status">发信服务尚未配置，请联系站点管理员。</p>
  <button type="button" :data-reason="available===false?'发信服务尚未配置':!email?'请先填写邮箱':remaining>0?remaining+' 秒后可重发':undefined" :disabled="busy||!email||remaining>0||available===false" :aria-busy="sendingCode" @click="submit(true)">{{remaining?remaining+' 秒后可重发':'发送验证码'}}</button>
  <label>邮箱验证码<input v-model="code" required autocomplete="one-time-code" maxlength="16"></label>
  <PasswordInput v-if="!address" label="新密码" v-model="password" fresh meter/>
  <p role="alert" v-if="error">{{error}}</p><p role="status" v-if="hint">{{hint}}</p>
  <button class="primary" :disabled="busy" :aria-busy="busy&&!sendingCode"><span class="submit-text">{{address?'验证邮箱':'重置密码'}}</span></button>
  <button v-if="!address" type="button" @click="emit('back')">返回登录</button>
</form>
</template>
<style scoped>.mail button{margin:14px auto;min-height:38px}</style>
