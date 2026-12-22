<script setup lang="ts">
import {vCapsule} from './motion'
import {notifySuccess} from './feedback'
import Mascot from './Mascot.vue'
import Desk from './Desk.vue'
import { ref, onMounted } from 'vue'
import { api as send, ApiError } from './api'
import Insights from './Insights.vue'
import AdminTools from './AdminTools.vue'
const desk=ref<InstanceType<typeof Desk>>()
const tools=ref<InstanceType<typeof AdminTools>>()
import Operations from './Operations.vue'
import Dispatch from './Dispatch.vue'
import CourierAdmin from './CourierAdmin.vue'
import { statuses } from './listings'

const props = defineProps<{ admin: boolean;scope?:string;me:string }>()
const access=props.scope||'ALL'
const deliveryOnly=props.admin&&access==='DELIVERY'
const scopes={ALL:'全部权限',DELIVERY:'配送管理',REVIEW:'内容审核'}
const emit = defineEmits<{ back: []; expired: [] }>()
const states = { OPEN: '待处理', REVIEWING: '处理中', RESOLVED: '已处理', DISMISSED: '已驳回' }
type State = keyof typeof states
type Person = { closedAt?:string;adminScope:keyof typeof scopes; banned:boolean; id: string; displayName: string; campus: string; role: string; publishingPaused: boolean; _count: { listings: number } }
type Listing = {flags:string[];promoted:boolean;reviewed:boolean;featured:boolean;moderated:boolean; id: string; title: string; description: string; price: string; seller: Person; status: keyof typeof statuses }
type Report = { id: string; listing: Listing | null; targetUser: Person | null; reason: string; details: string | null
  status: State; resolution: string | null; reporter?: Person; handler?: Person; createdAt: string }
type Tab = 'reports' | 'users' | 'listings'
const tabs:Partial<Record<Tab,string>> = access==='REVIEW'?{reports:'举报处理',listings:'商品管理'}:{ reports: '举报处理', listings: '商品管理', users: '用户管理' }
const tab = ref<Tab>('reports')
const revision=ref(0)
const batch=ref<string[]>([])
const action=ref('')
const stats = ref({ open: 0, reviewing: 0, listings: 0, users: 0 })
const reports = ref<Report[]>([])
const listings = ref<Listing[]>([])
const users = ref<Person[]>([])
const page = ref(1)
const pages = ref(1)
const total = ref(0)
const q = ref('')
const status = ref('')
const busy = ref(false)
const error = ref('')
const modal = ref<HTMLDialogElement>()
const issue = ref('')
const saving = ref(false)
const selected = ref<Report>()
const title = ref('')
const hint = ref('')
const path = ref('')
const payload = ref<object>({})
const decision = ref<'RESOLVED'|'DISMISSED'>('RESOLVED')
const reason = ref('')
const enforce = ref(false)

async function api<T>(path: string, data?: object): Promise<T> {
  try { return await send<T>(path, data ? 'POST' : 'GET', data) }
  catch (e) {
    if (e instanceof ApiError && e.status === 401) { modal.value?.close(); emit('expired') }
    throw e
  }
}
let version = 0
async function load(n = 1) {
  if(deliveryOnly){revision.value++;return}
  batch.value=[]
  action.value=tab.value==='reports'?'REVIEWING':'APPROVE'
  const current = ++version
  busy.value = true
  error.value = ''
  const params = new URLSearchParams({ page: String(n) })
  if (tab.value === 'reports' && status.value) params.set('status', status.value)
  if (tab.value !== 'reports' && q.value.trim()) params.set('q', q.value.trim())
  const route = props.admin ? 'admin/' + tab.value : 'reports/mine'
  try {
    const [rows, counts] = await Promise.all([
      api<{ items: Report[] | Listing[] | Person[]; total: number; pageSize: number }>(route + '?' + params),
      props.admin ? api<typeof stats.value>('admin/summary') : undefined,
    ])
    if (version !== current) return
    if (counts) {stats.value = counts;revision.value++}
    total.value = rows.total
    pages.value = Math.max(1, Math.ceil(rows.total / rows.pageSize))
    if (n > pages.value) return void load(pages.value)
    page.value = n
    if (tab.value === 'reports') reports.value = rows.items as Report[]
    else if (tab.value === 'users') users.value = rows.items as Person[]
    else listings.value = rows.items as Listing[]
  } catch (e) { if (current === version) error.value = (e as Error).message }
  finally { if (version === current) busy.value = false }
}
function change(key: Tab) {
  tab.value = key
  q.value = status.value = ''
  load()
}
function confirm(label: string, text: string, route: string, data: object, report?: Report) {
  title.value = label
  hint.value = text
  selected.value = report
  path.value = route
  payload.value = data
  reason.value = issue.value = ''
  decision.value = 'RESOLVED'
  enforce.value = false
  modal.value?.showModal()
}
function publishing(person: Person) {
  const pause = !person.publishingPaused
  confirm(pause ? '暂停发布' : '恢复发布', person.displayName + (pause ? ' 将无法发布新商品，已有商品和预约保留。' : ' 将可以继续发布商品。'),
    'admin/users/' + person.id + '/publishing', { paused: pause })
}
function finish(r: Report) {
  confirm('处理举报', (r.listing?.title ?? r.targetUser?.displayName ?? '对象已移除') + ' · ' + r.reason,
    'admin/reports/' + r.id, {}, r)
}
async function submit() {
  if (saving.value) return
  saving.value = true
  issue.value = ''
  const r = selected.value
  try {
    await api(path.value, r ? {
      expected: r.status, status: decision.value, resolution: reason.value.trim(),
      action: decision.value === 'RESOLVED' && enforce.value ? (r.listing ? 'OFFLINE' : 'PAUSE') : 'NONE',
    } : path.value==='admin/batch'?{...payload.value,note:reason.value.trim()}:payload.value)
    modal.value?.close()
    notifySuccess('处理结果已保存')
    await load(page.value)
  } catch (e) { issue.value = (e as Error).message }
  finally { saving.value = false }
}
onMounted(() => load())
</script>
<template>
  <div class="market moderation">
    <header class="top"><button @click="emit('back')">← 返回集市</button><button :disabled="busy" @click="load(page)">↻ 刷新</button><slot/></header>
    <h1>{{ admin ? '管理后台' : '我的举报' }}</h1>
    <template v-if="admin&&!deliveryOnly">
      <div class="summary">
        <div v-for="(label,key) in { open:'待处理举报',reviewing:'处理中',listings:'在售商品',users:'用户总数' }" :key="key">
          {{ label }}<strong>{{ stats[key] }}</strong>
        </div>
      </div>
      <Desk v-if="access==='ALL'" ref="desk" :me="me"/>
      <Insights v-if="access==='ALL'" :revision="revision" @refresh="load(page)" @user="change('users');q=$event;load()"/>
      <AdminTools v-if="access==='ALL'" ref="tools" @refresh="load(page)"/>

      <Operations v-if="access==='ALL'" :revision="revision" @expired="emit('expired')" @refresh="load(page)"/>
      <div class="chips slide-options" v-capsule="tab"><button v-for="(label,key) in tabs" :key="key" :aria-pressed="tab === key" @click="change(key)">{{ label }}</button></div>
    </template>
    <template v-if="admin&&access!=='REVIEW'">
      <Dispatch :revision="revision"/>
      <CourierAdmin :revision="revision" @expired="emit('expired')"/>
    </template>
    <template v-if="!deliveryOnly">
    <div class="bar">
      <select v-if="tab === 'reports'" aria-label="处理状态" v-model="status" @change="load()">
        <option value="">全部状态</option>
        <option v-for="(label,key) in states" :key="key" :value="key">{{ label }}</option>
      </select>
      <form v-else @submit.prevent="load()"><input type="search" v-model="q" maxlength="80" :placeholder="tab==='users'?'搜索昵称':'搜索商品名称'"/><button class="publish">搜索</button></form>
      <small>共 {{ total }} 条</small>
    </div>
    <div v-if="admin&&tab!=='users'&&batch.length" class="ops batch">
      <span>选中 {{batch.length}} 项</span>
      <select v-model="action" aria-label="批量操作">
        <template v-if="tab==='reports'">
          <option value="REVIEWING">开始处理</option><option value="RESOLVED">已处理</option><option value="DISMISSED">驳回举报</option>
        </template>
        <template v-else><option value="APPROVE">审核通过</option><option value="OFFLINE">下架商品</option></template>
      </select>
      <button class="publish" @click="confirm('批量处理', '确认对选中的 '+batch.length+' 条记录执行「'+({APPROVE:'审核通过',OFFLINE:'下架商品并取消预约',REVIEWING:'开始处理',RESOLVED:'已处理',DISMISSED:'驳回举报'} as Record<string,string>)[action]+'」？','admin/batch',{ids:batch,action})">批量处理</button>
      <button @click="batch=[]">清空选择</button>
    </div>
    <p v-if="busy" class="empty">正在加载…</p>
    <div class="empty" v-else-if="error" role="alert"><Mascot mode="confused"/>{{error}}<button @click="load(page)">重试</button></div>
    <p v-else-if="!total" class="empty">暂无记录</p>
    <template v-else-if="tab === 'reports'">
      <article v-for="r in reports" :key="r.id">
        <label v-if="admin&&['OPEN','REVIEWING'].includes(r.status)" class="batch"><input type="checkbox" v-model="batch" :value="r.id"> 选择举报</label>
        <div class="top"><small>{{ r.listing ? '商品举报' : '用户举报' }} · {{ new Date(r.createdAt).toLocaleString('zh-CN') }}</small><strong :class="r.status">{{ states[r.status] }}</strong></div>
        <h3>{{ r.listing?.title ?? r.targetUser?.displayName ?? '对象已移除' }} · {{ r.reason }}</h3>
        <p v-if="r.details">{{ r.details }}</p>
        <p v-if="admin && r.listing">商品信息　{{ r.listing.seller.displayName }} · ¥{{ r.listing.price }} · {{ statuses[r.listing.status] }}<br/>{{ r.listing.description }}</p>
        <p v-if="admin && r.targetUser">{{ r.targetUser.campus }} · {{ r.targetUser.publishingPaused ? '已暂停发布' : '可正常发布' }}</p>
        <small v-if="admin">举报人 {{ r.reporter?.displayName }}　{{ r.handler ? '处理人 ' + r.handler.displayName : '' }}</small>
        <p class="result" v-if="r.resolution">处理说明　{{ r.resolution }}</p>
        <div v-if="admin && ['OPEN','REVIEWING'].includes(r.status)" class="ops">
          <button v-if="r.status==='OPEN'" @click="confirm('开始处理','将这条举报标记为处理中。','admin/reports/'+r.id,{ expected:'OPEN',status:'REVIEWING' })">开始处理</button>
          <button class="publish" @click="finish(r)">处理举报</button>
        </div>
      </article>
    </template>
    <template v-else-if="tab === 'listings'">
      <article v-for="i in listings" :key="i.id">
        <label v-if="i.status==='AVAILABLE'" class="batch"><input type="checkbox" v-model="batch" :value="i.id"> 选择商品 · {{i.reviewed?'已审核':'待审核'}}</label>
        <div class="top"><h3>{{ i.title }} · ¥{{ i.price }}</h3><strong>{{ statuses[i.status] }}</strong></div>
        <small>{{ i.seller.displayName }} · {{ i.seller.campus }}</small>
        <p>{{ i.description }}</p>
        <p v-for="flag in i.flags" :key="flag" role="alert">{{flag}}</p>
        <div class="ops" v-if="i.status==='AVAILABLE'"><button @click="confirm(i.promoted?'移出轮播推荐':'推荐到热榜轮播',i.title,'admin/listings/'+i.id+'/promote',{enabled:!i.promoted})">{{i.promoted?'移出轮播推荐':'推荐到热榜轮播'}}</button><button @click="confirm(i.featured?'取消精选':'设为精选',i.title,'admin/listings/'+i.id+'/feature',{enabled:!i.featured})">{{i.featured?'取消精选':'设为精选'}}</button><button class="danger" @click="confirm('下架商品','「'+i.title+'」将从集市移除，待接受的预约会取消。','admin/listings/'+i.id+'/offline',{})">下架商品</button></div>
      </article>
    </template>
    <template v-else>
      <article v-for="u in users" :key="u.id">
        <div class="top"><h3>{{ u.displayName }} · {{ u.campus }}</h3><strong>{{ u.role==='ADMIN' ? '管理员' : u.closedAt?'已注销':u.banned?'已封禁':u.publishingPaused ? '已暂停发布' : '学生' }}</strong></div>
        <button @click="desk?.details(u.id)">查看用户详情 ↗</button>
        <small>已发布 {{ u._count.listings }} 件 · 用户编号 {{ u.id }}</small>
        <div v-if="u.role==='ADMIN'" class="ops">
          <span>{{scopes[u.adminScope]}}</span>
          <template v-if="u.id!==me">
            <button v-for="(name,key) in scopes" :key="key" data-reason="已是当前权限" :disabled="key===u.adminScope" @click="confirm('调整管理员权限',u.displayName+' 将获得「'+name+'」权限。','admin/scope/'+u.id,{action:key})">{{name}}</button>
          </template>
        </div>
        <div class="ops" v-if="u.role!=='ADMIN'&&!u.closedAt"><button @click="tools?.open(u,'logs')">处理记录</button>
          <button @click="tools?.open(u,'violation')">登记违规</button><button :class="{danger:!u.banned}" @click="tools?.open(u,'ban')">{{u.banned?'解封账号':'封禁账号'}}</button>
          <button :class="u.publishingPaused?'publish':'danger'" @click="publishing(u)">{{ u.publishingPaused ? '恢复发布' : '暂停发布' }}</button></div>
      </article>
    </template>
    <div class="pages" v-if="pages>1"><button data-reason="已到第一页" :disabled="page===1" @click="load(page-1)">上一页</button>{{ page }} / {{ pages }}<button data-reason="已到最后一页" :disabled="page===pages" @click="load(page+1)">下一页</button></div>
    </template>
    <dialog v-sheet ref="modal" aria-label="管理操作" @cancel="saving && $event.preventDefault()">
      <form class="listing-form" @submit.prevent="submit">
        <h2>{{ title }}</h2><p>{{ hint }}</p>
        <label v-if="path==='admin/batch'">处理说明<textarea required maxlength="300" v-model="reason"/></label>
        <template v-if="selected">
          <label>处理结论<select v-model="decision"><option value="RESOLVED">已处理</option><option value="DISMISSED">驳回举报</option></select></label>
          <label v-if="decision==='RESOLVED' && (selected.listing?.status==='AVAILABLE' || (selected.targetUser?.role==='STUDENT' && !selected.targetUser.publishingPaused))" class="check">
            <input v-model="enforce" type="checkbox" />{{ selected.listing ? '同时下架商品并取消待接受的预约' : '同时暂停该用户发布新商品' }}
          </label>
          <label>处理说明（举报人可见）<textarea v-model="reason" required maxlength="500" rows="4" placeholder="说明核实情况和处理结果"></textarea></label>
        </template>
        <p role="alert" v-if="issue">{{ issue }}</p>
        <div class="ops"><button type="button" :disabled="saving" @click="modal?.close()">取消</button><button :class="['下架商品','暂停发布'].includes(title)||(title==='批量处理'&&action==='OFFLINE')||(title==='处理举报'&&decision==='RESOLVED'&&enforce)?'danger':'publish'" :disabled="saving" :aria-busy="saving"><span class="submit-text">确认提交</span></button></div>
      </form>
    </dialog>
  </div>
</template>
<style scoped>
.batch{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-block:12px;font-size:14px}
.batch input[type=checkbox]{width:17px;height:17px;accent-color:#ba8400}
.moderation{max-width:960px;margin:auto;padding-top:30px;overflow-wrap:anywhere}
.top,.bar,.bar form,.ops,.check{display:flex;align-items:center;justify-content:space-between;gap:14px}
h1{font-size:32px;margin:30px 0 22px}
.summary{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin-bottom:28px}
.summary div{border-radius:18px;padding:20px;background:#ececec;font-size:14px}
.summary div:first-child{background:#4a4a4a;color:#fff}
.summary strong{display:block;font-size:30px;margin-top:9px}
.bar{margin:20px 0}
.bar form{min-width:0;background:white;border-radius:12px;padding-left:14px}
.bar form button,small,.top strong{flex:none}
small{font-size:13px;color:#6c6c6c}
article{background:white;border:1px solid #e6e6e6;border-radius:18px;padding:20px 24px;margin-bottom:14px}
h3{font-size:18px;margin:10px 0}
p{white-space:pre-wrap;margin:12px 0;line-height:1.65}
.top strong{font-size:13px;color:#515151;background:#f2f2f2;padding:6px 10px;border-radius:16px}
.top .OPEN{background:#f1f1f1;color:#545454}
.top .DISMISSED{background:#f1f1f1;color:#5c5c5c}
.ops{flex-wrap:wrap;justify-content:flex-end;margin-top:16px}
.ops button{font-size:14px;padding:10px 15px;border-radius:10px}
.check{justify-content:flex-start}
.check input{width:18px;height:18px;margin:0;accent-color:#4a4a4a}
.result{background:#f5f5f5;padding:12px;border-radius:10px}
@media(max-width:650px){.summary{grid-template-columns:1fr 1fr;gap:8px}.summary div,article{padding:14px}.top{gap:6px}.chips button{padding:8px 10px}.bar form{gap:4px}}
</style>
