<script setup lang="ts">
import {notifySuccess} from './feedback'
import {computed,ref,onMounted,onUnmounted,watch} from 'vue'
import SiteControls from './SiteControls.vue'
import Feedback from './Feedback.vue'
import {api} from './api'
defineProps<{me:string}>()
type Pulse={online:number;days:{day:string;visits:number;joins:number;deals:number}[];server:number;database:boolean;mode:string;smtp:boolean;trial:string}
type Copy={name:string;bytes:number}
type Invite={id:string;label:string;expiresAt:string;uses:number;revoked:boolean}
type Member={displayName:string;campus:string;createdAt:string;activeAt?:string;emailVerified:boolean;closedAt?:string;_count:{listings:number;buyerAppointments:number;sellerAppointments:number}}
const tabs={ops:'首页与维护',trend:'运营趋势',status:'运行与备份',invite:'好友邀请',tickets:'反馈与纠错'}
const tab=ref<keyof typeof tabs>('trend'),pulse=ref<Pulse>(),backups=ref<{storage?:'postgres';bytes?:number;rows:Copy[];last?:{ok:boolean;at:string;mirror?:boolean};running:boolean;metrics?:{requests:number;failed:number;slow:number;lastFailure?:string;recovered?:string;uptime:number}}>()
const label=ref(''),hours=ref(24),code=ref(''),invites=ref<Invite[]>([]),hint=ref(''),offline=ref('')
const member=ref<Member>(),dialog=ref<HTMLDialogElement>(),pending=ref(false)
const day=computed(()=>pulse.value?.days.at(-1))
const series={visits:'访问',joins:'注册',deals:'成交'}
const metric=ref<keyof typeof series>('visits')
const max=computed(()=>Math.max(1,...(pulse.value?.days||[]).map(d=>d[metric.value])))
const date=(d?:string)=>d?new Date(d).toLocaleString('zh-CN'):'暂无'
const now=ref(Date.now())
async function update(){
 try{
   pulse.value=await api<Pulse>('admin/desk/pulse')
   offline.value=''
   now.value=Date.now()
 }catch(e){offline.value='数据暂停刷新 · '+(e as Error).message}
}
async function run(task?:()=>Promise<void>){
 if(pending.value)return
 hint.value='';pending.value=true
 try{
   if(task)await task()
   if(tab.value==='status')backups.value=await api('admin/desk/backups')
   if(tab.value==='invite')invites.value=await api('admin/desk/invites')
 }catch(e){hint.value=(e as Error).message}
 finally{pending.value=false}
}
function create(){
 code.value=''
 void run(async()=>{
   const result=await api<{code:string}>('admin/desk/invites','POST',{label:label.value,hours:hours.value})
   code.value=result.code
   label.value=''
 })
}
function revoke(id:string){void run(async()=>{await api('admin/desk/invites/'+id,'POST',{});code.value='';notifySuccess('邀请码已撤销')})}
function verify(){void run(async()=>{await api('admin/desk/smtp','POST',{},20000);notifySuccess('SMTP 连接和认证成功')})}
function backup(){void run(async()=>{await api('admin/desk/backups','POST',{});notifySuccess('备份已启动，请查看最近结果')})}
async function details(id:string){
 member.value=undefined
 dialog.value?.showModal()
 try{member.value=await api<Member>('admin/desk/member/'+id)}
 catch(e){dialog.value?.close();hint.value=(e as Error).message}
}
defineExpose({details})
let timer:number
onMounted(()=>{
 void update()
 timer=window.setInterval(()=>{if(!document.hidden){void update();if(tab.value==='status'||tab.value==='invite')void run()}},15000)
})
onUnmounted(()=>clearInterval(timer))
watch(tab,()=>{code.value='';void run()})
</script>
<template>
  <section class="desk xy-panel">
    <div class="xy-line"><h2>站点概况</h2><small>{{pulse?.mode}} · 每 15 秒刷新</small></div>
    <div class="figures" v-if="day&&pulse">
      <div v-for="(n,title) in {'当前在线':pulse.online,'今日新增':day.joins,'今日访问':day.visits,'今日成交':day.deals}" :key="title"><small>{{title}}</small><b>{{n}}</b></div>
    </div>
    <div class="xy-line"><button v-for="(name,k) in tabs" v-show="k!=='invite'||(pulse&&pulse.mode!=='Render')" :key="k" :aria-pressed="tab===k" @click="tab=k">{{name}}</button></div>
    <p v-if="offline" role="alert">{{offline}} <button @click="update">重新检查</button></p>
    <p v-if="hint" role="status">{{hint}}</p>
    <template v-if="tab==='trend'&&pulse">
      <div class="xy-line"><strong>近七日{{series[metric]}}</strong><select v-model="metric" aria-label="趋势指标"><option v-for="(label,k) in series" :key="k" :value="k">{{label}}</option></select></div>
      <div class="trend">
        <div v-for="d in pulse.days" :key="d.day">
          <b>{{d[metric]}}</b><i :style="{height:(d[metric]/max*104+2)+'px'}"></i><small>{{d.day.slice(5).replace('-','/')}}</small>
        </div>
      </div>
      <small>北京时间 · 访问按页面加载计，在线按最近 75 秒内有前台活动的登录账号计。</small>
    </template>
    <template v-if="tab==='status'">
      <div v-if="pulse" class="xy-entry">
        <p>服务{{offline?'连接中断':'运行中'}} · 已运行 {{Math.floor(pulse.server/60)}} 分钟</p>
        <p>数据库 · {{offline?'等待重新检测':'读取正常'}}　{{pulse.mode==='Render'?'站点入口':'好友入口'}} · {{offline?'等待重新检测':pulse.trial}}</p>
        <p>发信服务 · {{pulse.smtp?'已配置':'未配置'}} <button :data-reason="!pulse.smtp?'尚未配置发信服务':undefined" :disabled="pending||!pulse.smtp" @click="verify">检查发信连接</button></p>
      </div>
      <template v-if="backups?.metrics">
        <p>本次运行 {{Math.floor(backups.metrics.uptime/60)}} 分钟 · 请求 {{backups.metrics.requests}} · 服务错误 {{backups.metrics.failed}} · 超过 1.5 秒 {{backups.metrics.slow}}</p>
        <p v-if="backups.metrics.lastFailure">最近服务错误 {{date(backups.metrics.lastFailure)}}<span v-if="backups.metrics.recovered"> · 最近就绪检查恢复 {{date(backups.metrics.recovered)}}</span></p>
      </template>
      <div v-if="backups?.storage==='postgres'" class="xy-entry">
        <b>PostgreSQL · 已用 {{((backups.bytes??0)/1048576).toFixed(1)}} MiB</b>
        <p>账号、交易和上传图片保存在同一数据库。请在 Render 核对容量、到期时间和备份状态，定期导出到安全位置。</p>
      </div>
      <template v-else-if="backups">
      <div class="xy-line"><b>数据库与图片备份</b><button class="publish" @click="backup" :disabled="pending||backups?.running" :aria-busy="backups?.running"><span class="submit-text">立即备份</span></button><button @click="run()">刷新列表</button></div>
      <p v-if="backups?.last">{{date(backups.last.at)}} · {{backups.last.ok?'最近备份成功':'最近备份失败，请检查磁盘、镜像目录和 PostgreSQL 工具'}}{{backups.last.mirror&&backups.last.ok?' · 镜像已校验':''}}</p>
      <p v-else-if="!backups?.rows.length">暂无备份</p>
      <div class="xy-entry" v-for="b in backups?.rows" :key="b.name">{{b.name}} · {{b.bytes?Math.ceil(b.bytes/1024)+' KB':'缺失数据库文件'}}</div>
      </template>
    </template>
    <template v-if="tab==='invite'">
      <p>{{pulse?.mode==='开发版'?'本页生成的测试码仅供开发验证。':'将邀请码与当前好友试用网址一起发送，有效期结束或撤销后停止访问。'}}</p>
      <form class="listing-form" @submit.prevent="create">
        <label>好友备注<input v-model.trim="label" required maxlength="40" placeholder="例如 同宿舍同学"></label>
        <label>有效小时数<input type="number" required min="1" max="720" v-model.number="hours"></label>
        <button class="publish" :data-reason="!label?'请填写好友备注':undefined" :disabled="pending||!label">生成邀请码</button>
      </form>
      <p v-if="code" class="xy-callout">仅本次显示，请及时复制 <code>{{code}}</code></p>
      <div v-for="row in invites" :key="row.id" class="xy-entry">
        <b>{{row.label}}</b> · 使用 {{row.uses}} 次 · {{date(row.expiresAt)}} 到期
        <span v-if="row.revoked">已撤销</span><span v-else-if="Date.parse(row.expiresAt)<=now">已过期</span>
        <button v-else class="danger" :disabled="pending" @click="revoke(row.id)">撤销邀请</button>
      </div>
    </template>
    <SiteControls v-if="tab==='ops'"/>
    <Feedback v-if="tab==='tickets'" admin :me="me"/>
    <dialog v-sheet ref="dialog" aria-label="用户详情"><button class="close" aria-label="关闭详情" @click="dialog?.close()">×</button>
      <template v-if="member"><h2>{{member.displayName}}</h2>
        <p>{{member.campus}} · {{member.closedAt?'已注销':member.emailVerified?'邮箱已验证':'邮箱未验证'}}</p>
        <p>注册时间 · {{date(member.createdAt)}}</p><p>最近活跃 · {{date(member.activeAt)}}</p>
        <p>发布 {{member._count.listings}} 件 · 买入 {{member._count.buyerAppointments}} 件 · 售出 {{member._count.sellerAppointments}} 件</p>
      </template><p v-else>正在读取用户资料…</p>
    </dialog>
  </section>
</template>
<style scoped>
.desk p,.desk form button{margin:12px 0;line-height:1.65}.figures,.trend{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:18px 0}
.figures div{background:var(--wash);padding:14px;border-radius:14px}.figures b{display:block;font-size:26px;margin-top:8px}
.trend{grid-template-columns:repeat(7,1fr);align-items:end;padding-block:10px}
.trend div{display:grid;text-align:center;justify-items:center;gap:8px;font-variant-numeric:tabular-nums}
.trend i{width:min(68%,46px);background:var(--action);border-radius:8px 8px 1px 1px}
code{user-select:all;font-size:16px}.desk small{color:var(--mute)}
@media(max-width:560px){.figures{grid-template-columns:repeat(2,1fr)}.trend{gap:2px}.trend small{font-size:10px}}
</style>
