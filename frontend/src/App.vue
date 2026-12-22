<script setup lang="ts">
import {loadPage} from './loadPage'
import {watch,watchEffect,onMounted,onUnmounted, ref } from 'vue'
import campusArt from './campus.svg'
import { api, ApiError } from './api'
import Strength from './Strength.vue'
import {useFormErrors} from './formErrors'
const auth = useFormErrors()
const emailInput = ref<HTMLInputElement>()
import {loadCorrections} from './qdu'
import Welcome from './Welcome.vue'
import SuccessToast from './SuccessToast.vue'
import {checkSubmit} from './motion'
import {notifySuccess,usePageMotion} from './feedback'
import Mascot from './Mascot.vue'
import Market from './Market.vue'
const Moderation=loadPage(()=>import('./Moderation.vue'))

import type {User} from './listings'
import MailForm from './MailForm.vue'
const forgot=ref(false)
const Account=loadPage(()=>import('./Account.vue'))
import ThemePicker from './ThemePicker.vue'
const theme=ref(localStorage.getItem('campus-theme')||'system')
const dark=matchMedia('(prefers-color-scheme: dark)')
const systemDark=ref(dark.matches)
dark.addEventListener('change',e=>systemDark.value=e.matches)
watchEffect(()=>{
  document.documentElement.dataset.skin=(theme.value==='system'?systemDark.value:theme.value==='dark')?'dark':'light'
  localStorage.setItem('campus-theme',theme.value)
})
const user = ref<User | null>(null)
function cleanDrafts(owner?:string){
  try{
    for(const storage of [localStorage,sessionStorage]){
      for(const key of Object.keys(storage).filter(k=>k.startsWith('chat:'))){
        let expired=false
        try{expired=(JSON.parse(storage.getItem(key)||'{}').until||Infinity)<Date.now()}catch{expired=true}
        if(expired||owner&&key.startsWith('chat:'+owner+':'))storage.removeItem(key)
      }
    }
  }catch{}
}
cleanDrafts()
watch(()=>user.value?.id,(id,prev)=>{if(prev&&id!==prev)cleanDrafts(prev)})
const registering = ref(location.hash === '#register')
const accountOpen = ref(registering.value || location.hash === '#login')
const ready = ref(false)
const dashboard = ref<'mine' | 'admin' | null>(null)
function openAccount(expired: boolean, next?:'courier') {
  if(next)destination.value=next
  dashboard.value = null
  if (expired) user.value = null
  message.value = expired ? '登录已过期，请重新登录。' : ''
  accountOpen.value = true
}
usePageMotion(()=>dashboard.value?3:!accountOpen.value?0:forgot.value||registering.value?2:1,
  '#app>main,#app>.market.center>.columns,#app>.market.moderation,#app>.bazaar>.hero-area')
const destination=ref('')
function go(section:string){destination.value=section;market()}
function market() {
  auth.clear()
  if(!user.value)destination.value=''
  forgot.value=false
  dashboard.value = null
  accountOpen.value = false
  registering.value = visible.value = false
  message.value = password.value = ''
  history.replaceState(null, '', location.pathname)
}
const busy = ref(true)
const message = ref('')
const email = ref('')
const password = ref('')
const displayName = ref('')
const campus = ref('')
const visible = ref(false)
const status = ref<'checking' | 'online' | 'offline'>('checking')
const statusText = { checking: '正在连接', online: '服务已连接', offline: '重新连接' }

function switchMode() {
  auth.clear()
  registering.value = !registering.value
  password.value = message.value = ''
  visible.value = false
  history.replaceState(null, '', registering.value ? '#register' : location.pathname)
}

async function connect() {
  busy.value = true
  message.value = ''
  status.value = 'checking'
  try {
    const service = await api<{ status: string }>('ready', 'GET', undefined, 6000)
    if (service.status === 'preview') {
      preview.value = true
      return
    }
    user.value = (await api<{ user: User }>('auth/me', 'GET', undefined, 6000)).user
    status.value = 'online'
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      user.value = null
      status.value = 'online'
    } else {
      status.value = 'offline'
      message.value = (e as Error).message
    }
  } finally {
    busy.value = false
    ready.value = true
  }
}

async function submit() {
  if (busy.value) return
  message.value = ''
  const logout = !!user.value
  const action = logout ? 'logout' : registering.value ? 'register' : 'login'
  const credentials = { email: email.value.trim(), password: password.value }
  if (!logout && !auth.check({
    name: registering.value && !displayName.value.trim() && '请填写昵称',
    campus: registering.value && !campus.value.trim() && '请填写校区',
    email: !credentials.email ? '请输入邮箱' : (!emailInput.value?.validity.valid || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(credentials.email)) && '请输入有效的邮箱地址',
    password: !password.value ? '请输入密码' : password.value.length < 8 && '密码至少需要 8 位',
  })) return
  const body = action === 'register'
    ? { ...credentials, displayName: displayName.value.trim(), campus: campus.value.trim() }
    : credentials
  busy.value = true
  try {
    const result = await api<{ user: User }>('auth/' + action, 'POST', logout ? {} : body)
    if(!logout)checkSubmit(document.querySelector('.auth-form'))
    if (logout) {
      user.value = null
      email.value = displayName.value = campus.value = ''
    } else user.value = result.user
    password.value = ''
    visible.value = registering.value = false
    status.value = 'online'
    notifySuccess(logout?'已退出登录':action==='register'?'注册成功，欢迎加入校易集':'登录成功',logout?'':'auth')
    market()
  } catch (e) {
    if (action === 'register' && e instanceof ApiError && e.status === 409) {
      auth.check({email:e.message})
      return
    }
    if (logout && e instanceof ApiError && e.status === 401) {
      user.value = null
      market()
      return
    }
    if (e instanceof ApiError && (!e.status || e.status >= 500)) status.value = 'offline'
    message.value = (e as Error).message
  } finally {
    busy.value = false
  }
}
const preview = ref(false)
const offline=ref(!navigator.onLine)
let connectionAttempt=0
function disconnected(){connectionAttempt++;offline.value=true}
async function reconnect(){
  const attempt=++connectionAttempt
  try{
    await api('ready','GET',undefined,5000)
    if(attempt!==connectionAttempt||!navigator.onLine)return
    if(offline.value)notifySuccess('网络已恢复，可继续操作','online')
    offline.value=false
    if(status.value==='offline'&&!busy.value)void connect()
    else window.dispatchEvent(new Event('market-refresh'))
  }catch{if(attempt===connectionAttempt)offline.value=true}
}
let retry:number,heartbeat:number
function presence(){
 if(user.value&&!document.hidden&&navigator.onLine)void api('center/presence','POST',{}).catch(()=>{})
}
watchEffect(presence)
type Site={maintenance:boolean;reason:string;recovery:string;version:string;announcement:string}
const site=ref<Site>(),unseen=ref(false),adminLogin=ref(false)
let siteTimer:number
async function siteStatus(){
  try{
    const r=await api<Site>('site')
    const restored=site.value?.maintenance&&!r.maintenance
    site.value=r
    unseen.value=!!r.announcement&&localStorage.getItem('xyj:news')!==r.version
    if(restored){adminLogin.value=false;void connect();void loadCorrections()}
  }catch{/* Existing connection banner handles outages. */}
}
function dismissNews(){

  unseen.value=false
  if(site.value)localStorage.setItem('xyj:news',site.value.version)
}
onMounted(()=>{
  void siteStatus()
  siteTimer=window.setInterval(()=>{if(!document.hidden)void siteStatus()},20000)
  window.addEventListener('site-change',siteStatus)
  void connect()
  void loadCorrections()
  void api('center/visit','POST',{}).catch(()=>{})
  heartbeat=window.setInterval(presence,30000)
  document.addEventListener('visibilitychange',presence)
  window.addEventListener('offline',disconnected)
  window.addEventListener('online',reconnect)
  retry=window.setInterval(()=>{if(!document.hidden&&navigator.onLine&&!busy.value){if(offline.value)void reconnect();else if(status.value==='offline'&&!accountOpen.value)void connect()}},7000)
})
onUnmounted(()=>{

  clearInterval(siteTimer)
  window.removeEventListener('site-change',siteStatus)
  clearInterval(retry)
  clearInterval(heartbeat)
  document.removeEventListener('visibilitychange',presence)
  window.removeEventListener('offline',disconnected)
  window.removeEventListener('online',reconnect)
})
</script>

<template>
  <Welcome/>
  <SuccessToast/>
  <div v-if="offline" class="toast network-note" role="status"><Mascot mode="offline"/>当前离线，联网后将自动重连。交易和消息需联网使用。</div>
  <datalist id="qdu-campuses"><option>浮山校区</option><option>金家岭校区</option><option>松山校区</option></datalist>
  <ThemePicker v-if="preview || (!accountOpen && (!ready || status !== 'online'))" v-model="theme" />
  <section class="connection" v-if="site?.maintenance&&!(user?.role==='ADMIN'&&user.adminScope==='ALL')&&!(adminLogin&&accountOpen&&!user)">
    <Mascot mode="loading"/><h2>校易集维护中</h2><p>{{site.reason}}</p>
    <p>预计恢复 {{new Date(site.recovery).toLocaleString('zh-CN')}}</p>
    <button @click="siteStatus">刷新状态</button>
    <button @click="adminLogin=true;user=null;registering=false;openAccount(false)">管理员登录</button>
  </section>
  <main v-else-if="preview">
    <section class="hero">
      <div class="kicker">校易集 · 校园闲置交易</div>
      <h1>让闲置，<br/>在校园里流转。</h1>
      <img :src="campusArt" alt="" />
    </section>
    <section class="card"><h2>校易集</h2><p class="intro">局域网预览仅展示首页。请在运行项目的电脑上打开本地集市，浏览商品和登录交易。</p></section>
  </main>
  <Account @go="go" v-else-if="user && accountOpen && !dashboard" :user="user" :message="message" :busy="busy" @update="user=$event" @back="market" @dashboard="dashboard=$event" @logout="submit" @expired="openAccount(true)">
    <ThemePicker v-model="theme"/>
  </Account>
  <Moderation v-else-if="user && dashboard" :scope="user.adminScope" :me="user.id" :admin="dashboard === 'admin' && user.role === 'ADMIN'" @back="market" @expired="openAccount(true)">
    <ThemePicker v-model="theme"/>
  </Moderation>
  <section v-else-if="!accountOpen && (!ready || status !== 'online')" class="connection" aria-live="polite">
    <Mascot v-if="busy" mode="loading"/>
    <Mascot v-else mode="offline"/>
    <h2>{{ busy ? '正在连接校易集…' : '暂时无法打开校易集' }}</h2>
    <p v-if="!busy" role="alert">{{ message }}</p>
    <button v-if="!busy" class="primary" @click="connect">重新连接</button>
  </section>
  <Market :announcement="site&&!site.maintenance?site.announcement:undefined" :version="site?.version" :unseen="unseen" @read="dismissNews" :destination="destination" @consumed="destination=''" v-else-if="ready && !accountOpen" :user="user" @account="openAccount">
    <ThemePicker v-model="theme" />
  </Market>
  <template v-else-if="accountOpen">
  <header class="auth-head">
    <button class="brand" :disabled="busy" @click="market">
      <Mascot mode="logo" width="42" height="42"/>
      返回集市
    </button>
    <button type="button" :class="['status',status]" title="重新检测服务连接" :disabled="busy" @click="connect">
      <i></i>{{ statusText[status] }}
    </button>
    <ThemePicker v-model="theme" />
  </header>
  <main>
    <section class="hero">
      <div class="kicker">校易集 · 校园闲置交易</div>
      <h1>让闲置，<br/>在校园里<span>流转<svg viewBox="0 0 144 16" aria-hidden="true"><path d="M3 12Q64 -2 141 8Q64 5 5 16Z" fill="#f7af52"/></svg></span>。</h1>
      <img :src="campusArt" alt="" />
    </section>

    <section class="card" aria-live="polite">
      <MailForm v-if="forgot&&!user" @back="forgot=false" @done="forgot=false;message=''"/>
      <form class="auth-form" v-else novalidate @submit.prevent="submit">
        <Mascot class="hello" mode="welcome" :peek="visible"/>
        <h2>{{ registering ? '创建账号' : '欢迎回来' }}</h2>
        <p class="intro">{{ registering ? '填写个人信息，加入校易集' : '登录校易集，继续逛逛校园好物' }}</p>
        <div v-if="registering" class="row">
          <div><label for="nickname">昵称</label>
            <input id="nickname" v-model="displayName" v-bind="auth.field('name')" @input="auth.clear('name')" required maxlength="40" placeholder="你的昵称" autocomplete="nickname" />
            <small class="field-error" :id="auth.id('name')">{{auth.messages.name}}</small>
          </div>
          <div><label for="campus">校区</label>
            <input id="campus" list="qdu-campuses" v-model="campus" v-bind="auth.field('campus')" @input="auth.clear('campus')" required maxlength="80" placeholder="选择校区" />
            <small class="field-error" :id="auth.id('campus')">{{auth.messages.campus}}</small>
          </div>
        </div>
        <label for="email">邮箱</label>
        <div class="field">
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/></svg>
          <input id="email" ref="emailInput" v-model="email" v-bind="auth.field('email')" @input="auth.clear('email')" type="email" autocomplete="username" required maxlength="254" placeholder="请输入邮箱地址" />
        </div>
        <small class="field-error" :id="auth.id('email')">{{auth.messages.email}}</small>
        <label for="password">密码</label>
        <div class="field password-field">
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="10" width="16" height="11" rx="3"/><path d="M7 10V7a5 5 0 0 1 10 0v3m-5 4v3"/></svg>
          <input id="password" v-model="password" v-bind="auth.field('password')" @input="auth.clear('password')" :type="visible ? 'text' : 'password'" :autocomplete="registering ? 'new-password' : 'current-password'" required minlength="8" maxlength="128" :placeholder="registering ? '设置密码，至少 8 位' : '请输入密码'" />
          <button type="button" class="eye" :aria-label="visible ? '隐藏密码' : '显示密码'" @click="visible = !visible">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/><path v-if="visible" d="M3 3l18 18"/></svg>
          </button>
        </div>
        <div class="password-hint">
          <small class="field-error" v-if="auth.messages.password || !registering || !password" :id="auth.id('password')">{{auth.messages.password}}</small>
          <Strength v-else :value="password"/>
        </div>
        <p v-if="message" role="alert">{{ message }}</p>
        <button class="primary" :aria-label="registering?'注册并登录':'登录'" :disabled="busy" :aria-busy="busy && status !== 'checking'">
          <span class="submit-text">{{ registering ? '注册并登录' : '登录' }}</span>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7"/></svg>
        </button>
        <button v-if="!registering" type="button" class="forgot" :disabled="busy" @click="auth.clear();forgot=true;password='';message=''">忘记密码？</button>
        <p class="switch">
          {{ registering ? '已有账号？' : '还没有账号？' }}
          <button type="button" :disabled="busy" @click="switchMode">{{ registering ? '返回登录' : '立即注册' }}</button>
        </p>
      </form>
    </section>
  </main>
  </template>
</template>
