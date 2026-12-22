<script setup lang="ts">
import {notifySuccess} from './feedback'
import RollingText from './RollingText.vue'
import Schedule from './Schedule.vue'
import Meeting from './Meeting.vue'
import {photo} from './listings'
import {quiet,vCapsule} from './motion'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import DealCard from './DealCard.vue'
import DeliveryCard from './DeliveryCard.vue'
import DeliveryCenter from './DeliveryCenter.vue'
import {tripStates,type Trip} from './delivery'
import Similar from './Similar.vue'
import Mascot from './Mascot.vue'
import ReportButton from './ReportButton.vue'

const props = defineProps<{ target?:string;campus?:string;me: string; courierStart:boolean; request: <T>(path: string, method?: string, data?: object) => Promise<T> }>()
const emit = defineEmits<{ browse: []; expired: [];view:[id:string] }>()
const labels = { PENDING: '待接受', ACCEPTED: '待交接', COMPLETED: '已完成', CANCELLED: '已取消' }
type Trade = {
  meetingPlace:string|null;meetingVersion:number;buyerAgreed:boolean;sellerAgreed:boolean
  buyerPoint?:string|null;sellerPoint?:string|null
  groupId?:string
  delivery:Trip|null
  proposedAt:string|null;proposedBy:string|null;proposalVersion:number
  waitlist:boolean
  id: string; status: keyof typeof labels; scheduledAt: string; message: string | null
  buyer: { id: string; displayName: string }; seller: { id: string; displayName: string }
  returnAt:string|null;returnedBySeller:boolean;returnedByBuyer:boolean
  events:{id:number;label:string;createdAt:string}[];terms:string;createdAt:string
  originalPrice:string|null;agreedPrice:string|null;dispute:string|null;ruling:string|null
  buyerConfirmed: boolean; sellerConfirmed: boolean
  listing: {id:string;status:string;zone:string; title: string; price: string; location: string }
  reviews: { authorId: string; rating: number; content: string | null }[]
}
const all = ref<Trade[]>([])
const mode=ref<'buyer'|'rider'|'records'>(props.courierStart&&props.target?'rider':'buyer')
const signCode=ref(''),proof=ref(''),processing=ref(false)
async function proofFile(ev:Event){
  const file=(ev.target as HTMLInputElement).files?.[0]
  proof.value=issue.value=''
  if(!file)return
  processing.value=true
  try{proof.value=await photo(file)}catch(e){issue.value=(e as Error).message}
  finally{processing.value=false}
}
const tab = ref(props.courierStart?'校园配送':'全部')
const center = ref<InstanceType<typeof DeliveryCenter>>()
const pending = ref(true)
const busy = ref(false)
const error = ref('')
const modal = ref<HTMLDialogElement>()
const current = ref<Trade>()
const changeLabels={propose:'申请改期',approve:'同意改期',decline:'拒绝改期',withdraw:'撤回改期'}
const proposed=ref('')
const planned = ref<keyof typeof changeLabels | 'accept' | 'cancel' | 'confirm' | 'review' | 'dispute'>('accept')
const stars = ref(0)
const content = ref('')
const reviewTags=ref<string[]>([])
const reviewText=computed(()=>[...reviewTags.value,content.value.trim()].filter(Boolean).join(' · '))
function toggleTag(label:string){
  reviewTags.value=reviewTags.value.includes(label)?reviewTags.value.filter(x=>x!==label):[...reviewTags.value,label]
}
const issue = ref('')
const place=(a:Trade)=>a.meetingPlace||a.listing.location
const needsPlace=(a:Trade)=>!!a.meetingPlace&&(!a.buyerAgreed||!a.sellerAgreed)
const selling = (a: Trade) => a.seller.id === props.me
const returning=(a:Trade)=>!!a.returnAt&&a.buyerConfirmed&&a.sellerConfirmed
const returned=(a:Trade)=>selling(a)?a.returnedBySeller:a.returnedByBuyer
const confirmed = (a: Trade) => selling(a) ? a.sellerConfirmed : a.buyerConfirmed
const reviewed = (a: Trade) => a.reviews.some(r => r.authorId === props.me)
function nextAction(a:Trade){
  const seller=selling(a)
  if(a.status==='CANCELLED')return ''
  if(a.status==='COMPLETED')return reviewed(a)?'':'为这次交易留下评价'
  if(a.dispute&&!a.ruling)return '等待管理员处理，暂时不要交接'
  if(a.status==='PENDING'){
    if(a.waitlist&&a.listing.status==='RESERVED')return '等待候补通知'
    return seller?'核对时间和地点，再接受预约':'等待卖家回应预约'
  }
  if(a.delivery)return {
    REQUESTED:seller?'核对取件时间，确认是否同意配送':'等待卖家同意配送',
    OPEN:'等待校园配送员接单',
    CLAIMED:seller?'备好物品，等待配送员到达':'等待配送员取件',
    PICKUP:seller?'核对配送员，交件后确认':'等待卖家交件',
    TRANSIT:seller?'等待配送员送达':'保持联系，准备收件',
    ARRIVED:seller?'等待买家签收':'当面验货后再签收',
    DONE:'已签收，等待交易更新'
  }[a.delivery.status]
  if(returning(a))return returned(a)?'等待对方确认归还':'归还物品后确认归还'
  if(confirmed(a))return '等待对方确认交接'
  if(a.proposedAt&&remaining(a)>0)return a.proposedBy===props.me?'等待对方回复改期':'查看改期申请并回复'
  if(needsPlace(a))return (seller?a.sellerAgreed:a.buyerAgreed)?'等待对方确认地点':'核对并确认交接地点'
  return seller?'当面交付后确认交接':'当面验货后确认交接'
}
const pendingReviews=computed(()=>all.value.filter(a=>a.status==='COMPLETED'&&!reviewed(a)))
const filtered = computed(() => all.value.filter(a => tab.value==='校园配送'?
  mode.value==='buyer'?!selling(a)&&a.status==='ACCEPTED'&&['SALE','GRAD','GIFT'].includes(a.listing.zone):!!a.delivery:
  tab.value === '全部'|| (tab.value === '我买的' ? !selling(a) : selling(a)))
  .sort((a,b)=>Number(b.id===props.target)-Number(a.id===props.target)))
const verb = computed(() => {
  if(planned.value==='confirm'&&current.value?.delivery)return '确认签收'
  if (planned.value === 'cancel' && current.value?.status === 'PENDING' && selling(current.value)) return '拒绝预约'
  if(planned.value==='confirm'&&current.value&&returning(current.value))return '确认归还'
  return { ...changeLabels,accept: '接受预约', cancel: '取消预约', confirm: '确认交接', review: '评价对方',dispute:'申请介入' }[planned.value]
})
function open(a: Trade, type: typeof planned.value) {
  signCode.value=proof.value=""
  current.value = a
  planned.value = type
  proposed.value=''
  stars.value = 0
  reviewTags.value=[]
  content.value = issue.value = ''
  modal.value?.showModal()
}
let celebration=0
const transitions=ref(new Map<string,number>())
function progress(order:Trade){return order.status==='PENDING'?1:order.status==='CANCELLED'?2:order.status==='ACCEPTED'?3:4}
let reading=false,queued=false,disposed=false
function syncOrders(){
  if(disposed||document.hidden||!navigator.onLine||modal.value?.open)return
  if(reading){queued=true;return}
  if(!busy.value)void refresh(true)
}
async function refresh(background=false) {
  if (busy.value || modal.value?.open) return
  if(reading){queued=true;return}
  reading=true
  if(!background)busy.value = true
  error.value = ''
  try {
    const rows=(await props.request<{appointments:Trade[]}>('/appointments')).appointments
    if(disposed||modal.value?.open||background&&busy.value)return
    const active=new Set(all.value.filter(a=>a.status==='ACCEPTED').map(a=>a.id))
    const previous=new Map(all.value.map(a=>[a.id,a]))
    const steps=new Map<string,number>()
    for(const row of rows){
      const old=previous.get(row.id)
      if(!old||quiet())continue
      if(row.status!==old.status)steps.set(row.id,Math.min(progress(old),progress(row)-1))
      else if(row.delivery?.status!==old.delivery?.status||row.sellerConfirmed!==old.sellerConfirmed||row.buyerConfirmed!==old.buyerConfirmed)steps.set(row.id,2)
    }
    transitions.value=steps
    all.value=rows
    if(rows.some(a=>active.has(a.id)&&a.status==='COMPLETED'&&a.buyerConfirmed&&a.sellerConfirmed)){
      clearTimeout(celebration)
      celebration=window.setTimeout(()=>notifySuccess('双方已确认，交易完成！','deal'),quiet()?0:390)
    }
  }
  catch(e) { if(!background||!all.value.length)error.value = (e as Error).message }
  finally {
    if(!background)busy.value=false
    pending.value=reading=false
    if(queued){queued=false;syncOrders()}
  }
}
const notice=ref('')
const group=(id:string)=>all.value.filter(a=>a.groupId===id)
const together=(id:string)=>group(id).every(a=>a.status==='PENDING'&&a.listing.status==='AVAILABLE')
const sum=(id:string)=>(group(id).reduce((s,a)=>s+Math.round(Number(a.agreedPrice??a.listing.price)*100),0)/100).toFixed(2)
async function announce(a:Trade,message?:string){
 if(busy.value)return
 busy.value=true;notice.value=''
 try{
   if(message)await props.request('/appointments/'+a.id+'/signal','POST',{message})
   else await props.request('/together/'+a.groupId+'/accept','POST',{})
   notifySuccess(message?'已通知对方 · '+message:'整组预约已接受')
 }catch(e){notice.value=(e as Error).message}
 finally{busy.value=false}
 await refresh()
}
async function submit() {
  if (!current.value || busy.value) return
  busy.value = true
  issue.value = ''
  const dispute=planned.value==='dispute'
  const review = planned.value === 'review'
  if(review&&reviewText.value.length>1000){busy.value=false;issue.value='评价与标签合计最多 1000 字';return}
  try {
    if(planned.value in changeLabels){
      await props.request('/appointments/'+current.value.id+'/reschedule','POST',{
        action:planned.value,version:current.value.proposalVersion,
        time:planned.value==='propose'?new Date(proposed.value).toISOString():undefined
      })
    }else await props.request('/appointments/' + current.value.id + (review ? '/reviews' : dispute?'/dispute':'/action'), 'POST',
      review ? { rating: stars.value, content: reviewText.value } : dispute?{reason:content.value,photo:proof.value||undefined}:{ action: planned.value,meetingVersion:current.value.meetingVersion,code:signCode.value||undefined })
    modal.value?.close()
    notifySuccess(review?'评价已提交':dispute?'介入申请已提交':'交易状态已更新')
  } catch(e) { issue.value = (e as Error).message }
  finally { busy.value = false }
  if (!issue.value) await refresh()
}
const now=ref(Date.now())
let clock:number
const remaining=(a:Trade)=>Date.parse(a.scheduledAt)+(a.status==='ACCEPTED'?7200000:0)-now.value
const canExpire=(a:Trade)=>['PENDING','ACCEPTED'].includes(a.status)&&!a.dispute&&!a.buyerConfirmed&&!a.sellerConfirmed
function duration(a:Trade,meeting=false){
  const n=Math.ceil((meeting?Date.parse(a.scheduledAt)-now.value:remaining(a))/1000)
  if(n<=0)return '已超时，正在更新'
  return Math.floor(n/3600)+' 小时 '+Math.floor(n%3600/60)+' 分 '+n%60+' 秒'
}
function saveTicket(a:Trade){
  const canvas=document.createElement('canvas')
  const ctx=canvas.getContext('2d')!
  const lines:string[]=[]
  for(const v of [a.listing.title,'成交金额  ¥'+(a.agreedPrice??a.listing.price),'买家  '+a.buyer.displayName,'卖家  '+a.seller.displayName,
    '交接地点  '+place(a),'约定时间  '+new Date(a.scheduledAt).toLocaleString('zh-CN'),a.terms,
    ...a.events.map(e=>new Date(e.createdAt).toLocaleString('zh-CN')+'  '+e.label)]){
    ctx.font='28px sans-serif'
    let line=''
    for(const c of v){
      if(ctx.measureText(line+c).width>680||c==='\n'){lines.push(line);line=''}
      if(c!=='\n')line+=c
    }
    if(line)lines.push(line)
  }
  canvas.width=840;canvas.height=310+lines.length*50
  ctx.fillStyle='#ffda32';ctx.fillRect(0,0,840,canvas.height)
  ctx.fillStyle='#312508';ctx.font='bold 44px sans-serif';ctx.fillText('校易集   /   交易凭证',55,85)
  ctx.font='bold 28px sans-serif';ctx.fillText('✓  已完成',620,84)
  ctx.fillStyle='#fffdf5';ctx.beginPath();ctx.roundRect(35,130,770,canvas.height-165,30);ctx.fill()
  ctx.fillStyle='#785721';ctx.font='22px monospace';ctx.fillText('NO. '+a.id,76,192,670)
  ctx.fillStyle='#32270e';ctx.font='28px sans-serif'
  lines.forEach((s,i)=>ctx.fillText(s,76,255+i*50,685))
  const link=document.createElement('a')
  link.href=canvas.toDataURL('image/png');link.download='校易集-交易凭证-'+a.id+'.png';link.click()
}
function receipt(a:Trade){
  const content=['校易集 · 交易凭证',a.id,a.listing.title,'买家 '+a.buyer.displayName+' · 卖家 '+a.seller.displayName,
    (a.listing.zone==='RENT'?'租金合计':'金额')+' ¥'+(a.agreedPrice??a.listing.price),
    place(a)+' · '+new Date(a.scheduledAt).toLocaleString('zh-CN'),a.terms,labels[a.status],
    ...a.events.map(e=>new Date(e.createdAt).toLocaleString('zh-CN')+' '+e.label)].join('\n')
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([content],{type:'text/plain;charset=utf-8'}))
  link.download='交易凭证-'+a.id+'.txt'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}
onMounted(() => {
  clock=window.setInterval(()=>{now.value=Date.now()},1000)
  window.addEventListener('market-refresh',syncOrders)
  refresh(); window.addEventListener('focus', syncOrders) })
onUnmounted(() => {disposed=true;clearTimeout(celebration);clearInterval(clock);window.removeEventListener('market-refresh',syncOrders);window.removeEventListener('focus', syncOrders)})
</script>

<template>
  <section class="trades">
    <div class="trade-head">
      <div class="chips slide-options" v-capsule="tab" role="group" aria-label="交易类型"><button v-for="label in ['全部','我买的','我卖的','校园配送']" :key="label" :aria-pressed="tab === label" @click="tab = label">{{ label }}</button></div>
      <div class="trade-top"><button class="sync-orders" @click="center?center.load():refresh()" :disabled="busy" :aria-busy="busy" aria-label="↻ 刷新" title="刷新交易">
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2 6M20 5v6h-6"/></svg><span>刷新</span>
      </button></div>
    </div>
    <div class="xy-callout xy-line" v-if="pendingReviews.length&&tab!=='校园配送'" role="status">
      <span><RollingText :text="String(pendingReviews.length)"/> 笔交易待评价 · {{pendingReviews[0].listing.title}}</span>
      <button class="publish" :disabled="busy" @click="open(pendingReviews[0],'review')">去评价</button>
    </div>
    <Schedule calendar :revision="all"/>
    <p role="status" v-if="notice">{{notice}}</p>
    <div v-if="tab==='校园配送'" class="trip-portal">
      <h2>校园配送中心</h2>
      <div class="delivery-modes slide-options" v-capsule="mode" role="group" aria-label="配送服务">
        <button v-for="(label,k) in {buyer:'我要配送',rider:'我要接单',records:'配送记录'}" :key="k" :aria-pressed="mode===k" @click="mode=k">{{label}}</button>
      </div>
      <p v-if="mode==='buyer'">选择卖家已接受的预约，填写送达点。取件前可改回当面交接。</p>
      <p v-if="mode==='records'">这里展示买卖订单。配送员可在「我要接单」查看自己完成的配送。</p>
    </div>
    <DeliveryCenter v-if="tab==='校园配送'&&mode==='rider'" ref="center" :target="target" :request="request"/>
    <div v-else-if="pending" class="xy-load" role="status" aria-label="正在读取预约"><i/><i/><i/></div>
    <div v-else-if="error" class="empty" role="alert"><Mascot mode="confused"/>{{ error }}<button @click="refresh()" :disabled="busy">重试</button></div>
    <div v-else-if="!filtered.length" class="empty" :key="tab+mode"><Mascot mode="search"/>{{tab==='校园配送'?mode==='buyer'?'暂无可配送的预约':'暂无配送记录':'暂无交易记录'}}<button @click="emit('browse')">去逛集市</button></div>
    <div class="trade-grid" v-else>
      <article :class="{targeted:a.id===target}" v-for="a in filtered" :key="a.id">
        <div class="trade-top"><span>{{ selling(a) ? '我卖的' : '我买的' }} · {{ selling(a) ? '买家 ' + a.buyer.displayName : '卖家 ' + a.seller.displayName }}</span><strong>{{ a.waitlist&&a.status==='PENDING'&&a.listing.status==='RESERVED'?'候补中':a.delivery?tripStates[a.delivery.status]:a.status==='ACCEPTED'?(returning(a)?'租赁中':a.sellerConfirmed||a.buyerConfirmed?'交易中':'已预约'):labels[a.status] }}</strong></div>
        <h3>{{ a.listing.title }} <b class="price">{{a.listing.zone==='RENT'?'租金合计 ':''}}¥{{ a.agreedPrice??a.listing.price }}</b></h3>
        <p v-if="nextAction(a)" class="next-action"><b>下一步</b>{{nextAction(a)}}</p>
        <p>{{ new Date(a.scheduledAt).toLocaleString('zh-CN',{dateStyle:'medium',timeStyle:'short'}) }} · {{ place(a) }}</p>
        <details v-if="a.groupId" class="xy-entry">
          <summary>合并预约 · {{group(a.groupId).length}} 件 · 原合计 ¥{{sum(a.groupId)}}</summary>
          <p v-for="other in group(a.groupId)" :key="other.id">{{other.listing.title}} · {{labels[other.status]}} · ¥{{other.agreedPrice}}</p>
          <button v-if="selling(a)&&together(a.groupId)" class="publish" :disabled="busy" @click="announce(a)">整组接受预约</button>
        </details>
        <p v-if="a.returnAt">约定归还 · {{new Date(a.returnAt).toLocaleString('zh-CN')}} {{a.status==='ACCEPTED'&&returning(a)&&Date.parse(a.returnAt)<now?'已逾期':''}}</p>
        <p v-if="a.terms">双方约定 · {{a.terms}}</p>
        <p v-if="!a.delivery&&a.status==='ACCEPTED'&&(!a.dispute||a.ruling)&&!a.sellerConfirmed&&!a.buyerConfirmed" class="meeting">
          {{Date.parse(a.scheduledAt)>now?'距见面 '+duration(a,true):'已到约定时间，请联系对方'}}
        </p>
        <p v-if="canExpire(a)" class="deadline">距自动取消 {{duration(a)}}</p>
        <div class="steps" :data-stage="progress(a)" :data-paused="a.dispute&&!a.ruling||undefined" :data-cancelled="a.status==='CANCELLED'||undefined" :key="a.status+'-'+a.delivery?.status+'-'+a.buyerConfirmed+'-'+a.sellerConfirmed" :data-from="transitions.get(a.id)" :aria-label="'交易进度 · '+labels[a.status]">
          <span>已预约</span><span v-if="a.status==='CANCELLED'">已取消</span>
          <template v-else><span :class="{future:a.status==='PENDING'}">已接受</span><span :class="{future:a.status==='PENDING'}">{{a.dispute&&!a.ruling?'暂停中':a.delivery?tripStates[a.delivery.status]:a.status==='COMPLETED'?'已交接':returning(a)?'待归还':a.buyerConfirmed?'待卖家确认':a.sellerConfirmed?'待买家确认':'交接'}}</span><span :class="{future:a.status!=='COMPLETED'}">已完成</span></template>
        </div>
        <Meeting :order="a" :selling="selling(a)" v-if="a.status==='ACCEPTED'&&!a.delivery&&(!a.dispute||a.ruling)&&!a.buyerConfirmed&&!a.sellerConfirmed" :id="a.id" :campus="campus" :mine="selling(a)?a.sellerPoint:a.buyerPoint" :peer="selling(a)?a.buyerPoint:a.sellerPoint" @change="refresh()"/>
        <details class="ticket"><summary>交易凭证 · {{a.id.slice(-8)}}</summary>
          <small>交易编号 {{a.id}}</small>
          <ol class="order-log" aria-label="交易时间线"><li v-for="e in a.events" :key="e.id">
            <time :datetime="e.createdAt">{{new Date(e.createdAt).toLocaleString('zh-CN')}}</time>{{e.label}}
          </li></ol>
          <button @click="receipt(a)">保存文本凭证</button>
        </details>
        <Similar v-if="a.listing.status==='SOLD'&&!selling(a)" :id="a.listing.id" @open="emit('view',$event)"/>
        <p v-if="a.message">买家留言「{{ a.message }}」</p>
        <div class="trade-actions" v-if="a.status === 'PENDING'">
          <button class="danger" @click="open(a, 'cancel')">{{ selling(a) ? '拒绝预约' : '取消预约' }}</button>
          <span v-if="a.waitlist&&a.listing.status==='RESERVED'">前一笔取消后按顺序通知</span>
          <button v-else-if="selling(a)" class="publish" @click="open(a, 'accept')">接受预约</button>
          <span v-else>等待卖家接受</span>
        </div>
        <div v-if="a.status==='ACCEPTED'&&!a.delivery&&!a.buyerConfirmed&&!a.sellerConfirmed&&(!a.dispute||a.ruling)&&remaining(a)>0" class="rescheduling">
          <div class="xy-line"><button v-for="m in ['我已出发','我已到达','稍晚几分钟']" :key="m" :disabled="busy" @click="announce(a,m)">{{m}}</button></div>
          <template v-if="a.proposedAt">
            <p>{{a.proposedBy===me?'你':'对方'}}申请改至 <b>{{new Date(a.proposedAt).toLocaleString('zh-CN')}}</b></p>
            <small>双方同意前，原预约时间仍然有效。{{a.returnAt?'归还时间同步平移，租金不变。':''}}</small>
            <div class="trade-actions">
              <button v-if="a.proposedBy===me" class="danger" @click="open(a,'withdraw')">撤回改期</button>
              <template v-else>
                <button class="danger" @click="open(a,'decline')">拒绝改期</button>
                <button class="publish" data-reason="提议的时间已过，请重新协商时间" :disabled="Date.parse(a.proposedAt)<=now" @click="open(a,'approve')">同意改期</button>
              </template>
            </div>
          </template>
          <button v-else @click="open(a,'propose')">申请改期</button>
        </div>
        <DeliveryCard :can-dispute="a.status==='ACCEPTED'&&!a.dispute" @dispute="open(a,'dispute')" :meeting-version="a.meetingVersion" :uid="me" :amount="a.agreedPrice??a.listing.price" v-if="a.delivery||(!needsPlace(a)&&!a.proposedAt&&!selling(a)&&a.status==='ACCEPTED'&&!a.sellerConfirmed&&!a.buyerConfirmed&&['SALE','GIFT','GRAD'].includes(a.listing.zone))"
          :events="a.events" :campus="campus" :order="a.id" :trip="a.delivery" :pickup="place(a)" :time="a.scheduledAt" :selling="selling(a)"
          :paused="!!a.dispute&&!a.ruling" :request="request" @refresh="refresh()" @sign="open(a,'confirm')"/>
        <div v-if="a.dispute" class="feedback">
          <b>{{a.ruling?'申诉处理完毕':'管理员处理中，已暂停交接'}}</b>
          <p>申诉说明 · {{a.dispute}}</p>
          <p v-if="a.ruling">处理结果 · {{a.ruling}}</p>
        </div>
        <template v-if="a.status === 'ACCEPTED'&&(!a.dispute||a.ruling)">
          <div class="trade-actions">
            <button v-if="!a.dispute" @click="open(a,'dispute')">申请介入</button>
            <button v-if="!a.delivery&&!a.sellerConfirmed&&!a.buyerConfirmed" class="danger" @click="open(a, 'cancel')">取消预约</button>
            <button v-if="returning(a)&&!returned(a)" class="publish" @click="open(a,'confirm')">确认归还</button>
            <button v-if="!a.delivery&&!confirmed(a)" data-reason="双方确认交接地点后即可交接" :disabled="needsPlace(a)" class="publish" @click="open(a, 'confirm')">确认交接</button>
          </div>
        </template>
        <template v-if="a.status === 'COMPLETED'">
          <DealCard class="won" :events="a.events" :price="a.agreedPrice" :original="a.originalPrice" :title="a.listing.title" :zone="a.listing.zone" :selling="selling(a)"/><button class="meeting" @click="saveTicket(a)">✓ 保存图片凭证 ↓</button>
          <div v-for="r in a.reviews" :key="r.authorId" class="feedback">
            {{ r.authorId === me ? '我的评价' : '对方的评价' }} <b>{{ '★'.repeat(r.rating) }}</b>
            <p>{{ r.content }}</p>
          </div>
          <button v-if="!reviewed(a)" class="publish" @click="open(a, 'review')">评价对方</button>
        </template>
        <ReportButton :target-user-id="selling(a) ? a.buyer.id : a.seller.id" :name="selling(a) ? a.buyer.displayName : a.seller.displayName" @expired="emit('expired')">举报交易对方</ReportButton>
      </article>
    </div>
    <dialog v-sheet ref="modal" aria-label="交易操作" @cancel="busy && $event.preventDefault()">
      <form class="listing-form" v-if="current" @submit.prevent="submit">
        <h2>{{ verb }}</h2>
        <Schedule v-if="planned==='accept'" :exclude="current.id" :time="current.scheduledAt" :locations="[place(current)]"/>
        <p v-if="planned==='confirm'&&!current.delivery">{{place(current)}}</p><h3>{{ current.listing.title }} · ¥{{ current.agreedPrice??current.listing.price }}</h3>
        <template v-if="planned in changeLabels">
          <p>原时间 · {{new Date(current.scheduledAt).toLocaleString('zh-CN')}}</p>
          <label v-if="planned==='propose'">新见面时间<input required type="datetime-local" v-model="proposed"></label>
          <p v-else-if="current.proposedAt">提议时间 · {{new Date(current.proposedAt).toLocaleString('zh-CN')}}</p>
          <Schedule v-if="planned==='propose'||planned==='approve'" :exclude="current.id" :time="planned==='propose'?proposed:current.proposedAt" :locations="[place(current)]"/>
          <p>双方同意后生效，未同意前仍按原时间见面。{{current.returnAt?'归还时间同步平移，租金不变。':''}}</p>
        </template>
        <p v-if="planned === 'accept'">商品将为这位买家保留，其他待处理预约将自动取消。</p>
        <p v-if="planned === 'cancel'">{{ current.status === 'ACCEPTED' ? '取消后商品将重新上架。请先与对方确认尚未交接。' : '本次预约将结束。' }}</p>
        <p v-if="planned === 'confirm' && current.delivery">请确认已收到并检查商品，配送费 ¥{{current.delivery.fee}} 由你线下结算。签收后交易完成。</p>
        <p v-else-if="planned === 'confirm'">{{current.returnAt?(returning(current)?'双方确认物品已归还后，租赁结束，商品重新上架。':'双方交接后将开始租赁。'):'请确认已当面完成交易。双方确认后，商品将标记为已售出。'}}</p>
        <label v-if="planned==='confirm'&&current.delivery">签收码<input v-model="signCode" pattern="[0-9]{6}" required inputmode="numeric" maxlength="6" placeholder="验货后请配送员出示"></label>
        <template v-if="planned==='dispute'">
          <label>图片凭证（选填，仅处理申诉的管理员可见）<input type="file" accept="image/jpeg,image/png,image/webp" @change="proofFile" :disabled="processing||busy"></label>
          <img v-if="proof" :src="proof" alt="申诉图片预览" style="max-width:100%;max-height:150px">
          <p>提交后双方将暂停交接，管理员核实后恢复或取消预约。请勿提交证件或支付信息。</p>
          <label>申诉说明（双方可见）<textarea v-model="content" required rows="4" maxlength="500"></textarea></label>
        </template>
        <template v-if="planned === 'review'">
          <div class="stars">
            <button v-for="n in 5" :key="n" type="button" :aria-label="n+'星'" :aria-pressed="stars === n" :class="{lit:n <= stars}" @click="stars = n">{{ n <= stars ? '★' : '☆' }}</button>
          </div>
          <div class="review-tags" aria-label="快捷评价标签">
            <button v-for="label in ['守时','沟通顺畅','描述准确','包装仔细','交易愉快']" :key="label" type="button" :aria-pressed="reviewTags.includes(label)" @click="toggleTag(label)">{{label}}</button>
          </div>
          <small role="status" :class="{danger:reviewText.length>1000}">含标签 {{reviewText.length}} / 1000 字</small>
          <label>交易评价（选填）<textarea maxlength="1000" rows="3" v-model="content" placeholder="对方是否守时？交易体验如何？"></textarea></label>
        </template>
        <p v-if="issue" role="alert">{{ issue }}</p>
        <div class="trade-actions">
          <button type="button" :disabled="busy" @click="modal?.close()">返回</button>
          <button :class="['cancel','withdraw','decline'].includes(planned)?'danger':'publish'" :aria-busy="busy" :data-reason="busy?undefined:processing?'凭证图片处理中':!stars?'请先选择评分':'评价与标签合计最多 1000 字'" :disabled="busy || processing || (planned === 'review' && (!stars||reviewText.length>1000))"><span class="submit-text">{{planned==='review'?'提交评价':'确定'}}</span></button>
        </div>
      </form>
    </dialog>
  </section>
</template>

<style scoped>
.trade-grid .next-action{display:flex;align-items:baseline;gap:9px;padding:10px 12px;border-radius:12px;background:var(--wash);color:var(--ink);font-size:13px}
.next-action b{white-space:nowrap;font-size:12px;border-radius:8px;padding:3px 7px;background:var(--action);color:var(--on-action)}
.order-log{list-style:none;padding:0 0 0 6px;font-size:13px}
.order-log li{padding:0 0 14px 16px;position:relative;border-left:2px solid var(--line)}
.order-log li:last-child{border-color:transparent;padding-bottom:0}
.order-log li::before{content:'';position:absolute;left:-5px;top:4px;width:8px;height:8px;background:var(--line);border-radius:50%}
.order-log li:last-child::before{background:var(--action);box-shadow:0 0 0 3px var(--wash)}
.order-log time{display:block;color:var(--mute);font-variant-numeric:tabular-nums}
.trip-portal{margin-bottom:18px}
.trip-portal h2{font-size:21px}
.delivery-modes{background:var(--dim);padding:4px;border-radius:14px;display:flex;margin:14px 0}
.delivery-modes button{flex:1;padding:10px 2px;font-size:14px;border-radius:11px;font-weight:650}
.delivery-modes [aria-pressed=true]{background:var(--paper);color:var(--accent);box-shadow:var(--shadow)}
.meeting{border-radius:14px;background:var(--wash);padding:12px;font-weight:650;width:100%}
.trades{max-width:1000px;margin:24px auto}
.trade-top,.trade-actions,.stars{display:flex;align-items:center;justify-content:space-between;gap:10px}
.trade-top{font-size:14px;color:#6b6b6b}
.trade-top strong{flex:none;background:#eeeeee;padding:6px 12px;border-radius:15px;color:#444444}
.trades .chips{margin:20px 0;flex-wrap:wrap;gap:4px;overflow:visible}
@media(max-width:520px){.trades .chips button{padding:8px 6px;font-size:13px}}
.trade-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px;align-items:start}
article{background:white;border:1px solid #e8e8e8;border-radius:20px;padding:24px;overflow-wrap:anywhere}
h3{margin:17px 0 10px;font-size:19px}
.price{display:inline-block;font-size:18px;margin:0 0 0 6px}
p{line-height:1.7;white-space:pre-wrap;margin:5px 0;color:#5f5f5f}
.trade-actions{margin-top:20px;font-size:14px;justify-content:flex-end;flex-wrap:wrap}
.trade-actions button{height:40px;padding:0 16px;border-radius:10px}
.feedback{padding:12px;background:#f7f7f7;border-radius:10px;margin:14px 0;font-size:14px}
.feedback b,.stars button.lit{color:var(--ink)}
.stars{justify-content:center;margin:20px 0}
.stars button{font-size:34px;color:var(--line)}
.review-tags{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.review-tags button{min-height:36px;padding:6px 10px;border:1px solid var(--line);border-radius:11px;background:var(--paper);font-size:13px}.review-tags button[aria-pressed=true]{background:var(--action);color:var(--on-action);border-color:transparent}
@media(max-width:740px){.trade-grid{grid-template-columns:1fr}article{padding:17px}.trades{margin:18px auto}}
</style>
