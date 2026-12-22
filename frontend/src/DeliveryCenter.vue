<script setup lang="ts">
import {notifySuccess} from './feedback'
import Mascot from './Mascot.vue'
import Eta from './Eta.vue'
import Income from './Income.vue'
import TripChat from './TripChat.vue'
import {routeMatch,lookup,allPoints,pointOf,campusOf} from './qdu'
import {detour,metres,distance,walk} from './geo'
import {computed,onMounted,onUnmounted,ref} from 'vue'
import {dateText,feeText,riderStates,tripStates,type Job,type Rider,type TradeRequest} from './delivery'

type Board = {
  stats:{score:number|null;positive:number|null;punctual:number|null};profile:Rider|null;campus:string;canClaim:boolean;available:Job[];assigned:Job[];history:Job[]
  completed:number;fees:string|number
}
const props=defineProps<{target?:string;request:TradeRequest}>()
const board=ref<Board>(),error=ref(''),busy=ref(false),sending=ref(false)
const statement=ref(''),modal=ref<HTMLDialogElement>(),issue=ref('')
const profile=computed(()=>board.value?.profile)
const reapply=computed(()=>profile.value?.campus!==board.value?.campus&&profile.value?.status!=='PAUSED')
const tabs={assigned:'我的配送',available:'接单大厅',history:'已完成'}
const tab=ref<keyof typeof tabs>('available')
const route=ref('')
const start=ref(''),end=ref('')
const stops=computed(()=>allPoints.filter(p=>p.position&&p.c===campusOf(board.value?.campus)))
const pref=(b:Board)=>'xyj:route:'+b.profile?.userId+':'+b.campus
function saveRoute(){
 if(!board.value?.profile)return
 if(start.value===end.value)end.value=''
 try{localStorage.setItem(pref(board.value),JSON.stringify([start.value,end.value,route.value]))}catch{}
}
function loadRoute(b:Board){
 start.value=end.value=''
 route.value=b.profile?.statement||''
 if(!b.profile)return
 try{
   const [a,z,text]=JSON.parse(localStorage.getItem(pref(b))||'[]')
   if(typeof text==='string')route.value=text
   if(stops.value.some(p=>p.full===a))start.value=a
   if(stops.value.some(p=>p.full===z)&&a!==z)end.value=z
 }catch{}
}
const incident=ref(''),kind=ref('联系不上'),note=ref('')
async function problem(job:Job){
  sending.value=true
  try{
    await props.request('/delivery/'+job.id+'/problem','POST',{version:job.version,kind:kind.value,note:note.value})
    incident.value=note.value=''
    notifySuccess('已记录异常并通知交易双方')
    sending.value=false
    await load()
  }catch(e){error.value=(e as Error).message}finally{sending.value=false}
}
const pairings=computed(()=>{
  const options=board.value?.available??[]
  const all=[...(board.value?.assigned??[]).filter(j=>!j.paused&&['CLAIMED','PICKUP'].includes(j.status)),...options]
  const pairs=new Map<string,string>()
  for(const j of options){
    const pick=pointOf(j.appointment.listing.location),drop=pointOf(j.destination)
    if(!pick?.position||!drop?.position||pick.c!==drop.c)continue
    let best=Infinity
    for(const other of all){
      if(other.id===j.id||j.size==='大件'||other.size==='大件')continue
      const t=Date.parse(other.appointment.scheduledAt),u=Date.parse(j.appointment.scheduledAt)
      if(Math.abs(t-u)>1200000||Math.min(t,u)<Date.now()-300000)continue
      const a=pointOf(other.appointment.listing.location),b=pointOf(other.destination)
      if(!a?.position||!b?.position||a.c!==pick.c||b.c!==pick.c)continue
      const delta=distance(pick.position,a.position)+distance(drop.position,b.position)
      if(delta>=best||delta>450||!detour(a.position,b.position,pick.position,drop.position).forward)continue
      if(Math.ceil(distance(pick.position,a.position)/60)>Math.abs(t-u)/60000+5)continue
      best=delta
      pairs.set(j.id,'可与「'+other.appointment.listing.title+'」顺路 · 取件相差 '+Math.round(Math.abs(t-u)/60000)+' 分钟 · 两端步行差约 '+walk(delta))
    }
  }
  return pairs
})
const scores=computed(()=>{
 const a=pointOf(start.value)?.position,b=pointOf(end.value)?.position
 return new Map((board.value?.available||[]).map(j=>{
   const from=j.appointment.listing.location,to=j.destination
   const pick=pointOf(from)?.position,drop=pointOf(to)?.position
   if(a&&b){
     if(!pick||!drop)return [j.id,{score:0,label:'坐标待核实'}]
     const {extra,forward,recommended}=detour(a,b,pick,drop)
     return [j.id,{score:(recommended?30000:forward?20000:10000)-extra,
       label:(recommended?'顺路推荐':forward?'同向':'反向')+' · 预计多走'+(extra<10?'不足 10 米':'约 '+metres(extra))}]
   }
   const score=routeMatch(route.value,from,to)
   return [j.id,{score,label:score===2?'顺路推荐':score?'途经常用地点':''}]
 }))
})
const rank=(j:Job)=>(pairings.value.has(j.id)?50000:0)+(scores.value.get(j.id)?.score??0)
const jobs=computed(()=>[...(board.value?.[tab.value]||[])].sort((a,b)=>Number(b.id===props.target)-Number(a.id===props.target)||(tab.value==='available'?rank(b)-rank(a):0)))
async function refreshCode(id:string){
  if(sending.value)return
  sending.value=true
  try{await props.request('/delivery/trips/'+id,'POST',{action:'refresh'})}
  catch(e){error.value=(e as Error).message}
  finally{sending.value=false}
  await load()
}
const actions={claim:'确认接单',release:'退回大厅',pickup:'已到取件点',arrive:'已到送达点'}
const chosen=ref<Job>(),intent=ref<keyof typeof actions>('claim')
let timer:number
async function load(){
  if(busy.value||sending.value||modal.value?.open)return
  busy.value=true
  try{
    const data=await props.request<Board>('/delivery')
    if(!board.value&&(!data.canClaim||data.assigned.length))tab.value='assigned'
    if(data.canClaim&&!board.value?.canClaim&&!data.assigned.length)tab.value='available'
    const changed=!board.value||pref(board.value)!==pref(data)
    if(!board.value&&props.target&&data.history.some(j=>j.id===props.target))tab.value='history'
    board.value=data
    if(changed)loadRoute(data)
    error.value=''
  }catch(e){error.value=(e as Error).message}
  finally{busy.value=false}
}
function show(job:Job,action:keyof typeof actions){
  chosen.value=job
  intent.value=action
  issue.value=''
  modal.value?.showModal()
}
async function send(job?:Job){
  if(sending.value||busy.value)return
  error.value=issue.value=''
  sending.value=true
  try {
    if(job){
      await props.request('/delivery/'+job.id+'/action','POST',{action:intent.value,version:job.version})
      tab.value=intent.value==='release'?'available':'assigned'
      notifySuccess({claim:'接单成功，请按时取件。',release:'已退回接单大厅。',pickup:'已通知卖家前来交件。',arrive:'已通知买家前来验货签收。'}[intent.value])
      modal.value?.close()
    }else{
      await props.request('/delivery/apply','POST',{statement:statement.value})
      statement.value=''
      notifySuccess('申请已提交，审核结果将通过站内通知发送。')
    }
  }catch(e){
    if(job)issue.value=(e as Error).message
    else error.value=(e as Error).message
    return
  }finally{sending.value=false}
  await load()
}
onMounted(()=>{
  void load()
  timer=window.setInterval(()=>{if(!document.hidden)void load()},20000)
  window.addEventListener('market-refresh',load)
})
onUnmounted(()=>{clearInterval(timer);window.removeEventListener('market-refresh',load)})
defineExpose({load})
</script>
<template>
  <section class="rider">
    <div class="rider-banner">
      <div>
        <b>{{board?.campus}} · {{profile?riderStates[profile.status]:'招募中'}}</b>
        <h2>校园配送员</h2>
        <span v-if="board&&(profile||board.completed)">已完成 {{board.completed}} 单 · 约定配送费合计 ¥{{Number(board.fees).toFixed(2)}}</span>
        <span v-else>在熟悉的路线上，顺路帮同学送一程。</span>
      </div>
      <svg viewBox="0 0 180 120" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M10 105h160M5 65h16M15 55h17M28 44h16" opacity=".45"/>
        <circle cx="49" cy="81" r="23" fill="#fff8db"/><circle cx="136" cy="81" r="23" fill="#fff8db"/>
        <path d="M136 81l-20-52h-13m18 14L86 81H49l21-35h52M65 36l21 45m-30-45h20"/>
        <path d="M23 14h33v27H23z" fill="#fff8db"/><path d="M40 14v9"/>
        <path d="M153 46q-16-17-16-26a16 16 0 1 1 32 0q0 9-16 26Z" fill="#fff8db"/><circle cx="153" cy="20" r="4" fill="currentColor"/>
      </svg>
    </div>
    <p v-if="error" role="alert"><Mascot v-if="!board" mode="confused"/>{{error}} <button @click="load">重试</button></p>
    <p v-if="!board&&!error">正在加载校园配送…</p>
    <template v-if="board">
      <p v-if="board.completed">配送信用 {{board.stats.score??'待积累'}} · 好评 {{board.stats.positive==null?'暂无':board.stats.positive+'%'}} · 准时取件 {{board.stats.punctual==null?'暂无':board.stats.punctual+'%'}}</p>
      <p v-if="profile?.note" class="trip-note">审核反馈 · {{profile.note}}</p>
      <p v-if="reapply&&profile">校区已变更，请完成已有订单后重新申请。</p>
      <form v-if="!profile||profile.status==='REJECTED'||(reapply&&!board.assigned.length)" class="listing-form rider-apply" @submit.prevent="send()">
        <h3>申请成为配送员</h3>
        <p>管理员审核后，可接本校区的配送单。接单前请看清时间和路线，配送费由买家线下支付。已认证学校的订单只对同校认证配送员开放。</p>
        <label>常跑路线和空闲时间<textarea v-model.trim="statement" required maxlength="200" rows="3" placeholder="例如 周一至周五傍晚，常走教学楼到南区食堂"></textarea></label>
        <button class="publish" :data-reason="!statement?'请填写常跑路线和空闲时间':undefined" :disabled="sending||busy||!statement" :aria-busy="sending"><span class="submit-text">提交配送员申请</span></button>
      </form>
      <p v-else-if="profile.status==='PENDING'">管理员正在审核你的申请。申请路线为「{{profile.statement}}」。</p>
      <p v-else-if="profile.status==='PAUSED'">暂时无法接新单，已接订单可以继续配送。</p>
      <template v-if="board.canClaim||board.assigned.length||board.completed">
        <Income :count="board.completed"/>
        <div class="dispatch-tabs">
          <button v-for="(label,key) in tabs" :key="key" :aria-pressed="tab===key" @click="tab=key">{{label}} {{key==='history'?board.completed:board[key].length}}</button>
        </div>
        <div class="listing-form route-pref" v-if="tab==='available'">
          <label>常用起点<select v-model="start" @change="saveRoute"><option value="">选择起点</option><option v-for="p in stops" :key="p.full" :value="p.full">{{p.name}}</option></select></label>
          <label>常用终点<select v-model="end" @change="saveRoute"><option value="">选择终点</option><option v-for="p in stops" :key="p.full" :value="p.full" :disabled="p.full===start">{{p.name}}</option></select></label>
          <label v-if="!start||!end">顺路优先<input v-model="route" @change="saveRoute" placeholder="例如 图书馆到仁园餐厅" maxlength="200"></label>
          <small v-else>按取送方向与额外直线距离排序。实际路线请到高德地图核对。<button @click="start='';end='';saveRoute()">清除起终点</button></small>
        </div>
        <small v-if="tab==='available'">仅展示符合接单条件的订单 · 每 20 秒刷新</small>
        <small v-if="tab==='history'">最近 20 单 · 费用按线下约定统计</small>
        <div class="job-grid">
          <article v-for="j in jobs" :key="j.id" :class="{targeted:j.id===target}" class="trip-block">
            <div class="trip-line"><strong>{{j.paused?'申诉暂停':tripStates[j.status]}}</strong><b class="job-fee">配送费 {{feeText(j.fee)}}</b></div>
            <h3>{{j.appointment.listing.title}}</h3>
            <b v-if="tab==='available'&&scores.get(j.id)?.label" class="trip-note">{{scores.get(j.id)?.label}}</b>
            <p v-if="tab==='available'&&pairings.has(j.id)" class="xy-callout">{{pairings.get(j.id)}}。按直线距离估算，请先确认时间再分别接单。</p>
            <p>{{j.size}} · 约定取件 · {{dateText(j.appointment.scheduledAt)}}</p>
            <Eta :trip="j" :paused="j.paused" :time="j.appointment.scheduledAt" :pickup="j.appointment.meetingPlace||j.appointment.listing.location"/>
            <div class="route-stop"><b>取</b>{{j.appointment.listing.location}} {{j.appointment.seller?.displayName}}</div>
            <div class="route-stop"><b>送</b>{{j.destination}} {{j.appointment.buyer?.displayName}}</div>
            <div class="route-links" v-if="tab==='assigned'">
              <a v-if="lookup(j.appointment.listing.location)" target="_blank" rel="noreferrer" :href="lookup(j.appointment.listing.location)">高德地图 · 取件点 ↗</a>
              <a v-if="lookup(j.destination)" target="_blank" rel="noreferrer" :href="lookup(j.destination)">高德地图 · 送达点 ↗</a>
            </div>
            <p v-if="j.instructions">备注 · {{j.instructions}}</p>
            <small v-if="tab!=='available'">配送单尾号 {{j.id.slice(-8)}}</small>
            <p v-if="j.rating">配送评价 {{'★'.repeat(j.rating)}} {{j.comment}}</p>
            <template v-if="tab==='assigned'&&!j.paused">
              <button @click="incident=incident===j.id?'':j.id;note=''">报告配送异常</button>
              <form class="listing-form" v-if="incident===j.id" @submit.prevent="problem(j)">
                <label>异常类型<select v-model="kind"><option>联系不上</option><option>物品损坏</option><option>临时无法配送</option></select></label>
                <label>现场情况<input required maxlength="200" v-model.trim="note"></label>
                <small>{{kind==='临时无法配送'&&['CLAIMED','PICKUP'].includes(j.status)?'未取件，将退回大厅重新派单。':'将暂停交接并提交管理员处理，请妥善保管物品。'}}</small>
                <button class="publish" :disabled="sending" :aria-busy="sending&&!modal?.open"><span class="submit-text">确认报告</span></button>
              </form>
            </template>
            <TripChat v-if="tab==='assigned'&&!j.paused" :request="request" :id="j.id"/>
            <div v-if="j.handoff&&!j.paused" class="confirmation">
              {{j.status==='PICKUP'?'向卖家出示取件码':'向买家出示签收码'}}<strong>{{j.handoff.code}}</strong>
              <button type="button" @click="refreshCode(j.id)">刷新交接码</button>
            </div>
            <p v-if="j.paused">请暂停交接，等待管理员处理。</p>
            <template v-else>
              <p v-if="j.status==='PICKUP'">请向卖家出示单号尾号，等待卖家确认交件后再出发。</p>
              <p v-if="j.status==='ARRIVED'">等待买家验货签收，请当面结清配送费。</p>
              <div class="trip-controls">
                <button v-if="j.status==='OPEN'" class="publish" @click="show(j,'claim')">接单</button>
                <button class="danger" v-if="['CLAIMED','PICKUP'].includes(j.status)" @click="show(j,'release')">退回大厅</button>
                <button v-if="j.status==='CLAIMED'" class="publish" @click="show(j,'pickup')">已到取件点</button>
                <button v-if="j.status==='TRANSIT'" class="publish" @click="show(j,'arrive')">已到送达点</button>
              </div>
            </template>
          </article>
        </div>
        <p v-if="!board[tab].length" class="job-empty">{{tab==='assigned'?'暂时没有进行中的配送':tab==='available'?'暂时没有可接的校园配送单':'还没有已完成的配送单'}}</p>
      </template>
      <details class="delivery-guide"><summary>买家如何申请配送？</summary><p>卖家接受预约后，在「我的交易 → 我买的」选择「申请校园配送」。卖家同意后，配送员会在约定时间到商品标注的地点取件。未交件前可以取消配送，恢复当面交接。</p></details>
    </template>
    <dialog v-sheet ref="modal" aria-label="配送操作" @cancel="sending&&$event.preventDefault()">
      <form v-if="chosen" class="listing-form" @submit.prevent="send(chosen)">
        <h2>{{actions[intent]}}</h2>
        <b>{{chosen.appointment.listing.title}} · 配送费 {{feeText(chosen.fee)}}</b>
        <p>{{dateText(chosen.appointment.scheduledAt)}} · {{chosen.appointment.listing.location}} → {{chosen.destination}}</p>
        <p>{{ {claim:'请确认可按时取送，费用由买家线下结算。',release:'请先确认没有拿到商品。退回后将由其他同学接单。',pickup:'到达取件点后通知卖家，请当面核对单号。',arrive:'请确认已到送达点，再通知买家验货签收。'}[intent] }}</p>
        <p v-if="issue" role="alert">{{issue}}</p>
        <div class="trip-controls">
          <button type="button" :disabled="sending" @click="modal?.close();load()">返回</button>
          <button :disabled="sending||busy" :class="intent==='release'?'danger':'publish'" :aria-busy="sending"><span class="submit-text">确定</span></button>
        </div>
      </form>
    </dialog>
  </section>
</template>
<style scoped>
.route-pref{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:12px 0}
.route-pref label{min-width:0}.route-pref :last-child:is(label,small){grid-column:1/-1}.route-pref select{width:100%;min-width:0}.route-pref button{color:var(--accent);text-decoration:underline}
.route-links{display:flex;flex-wrap:wrap;gap:14px}
.route-links a{color:var(--accent);font-size:13px;font-weight:650}
.confirmation{background:var(--wash);border-radius:12px;padding:12px;text-align:center}
.confirmation strong{display:block;font-size:24px;letter-spacing:.16em;margin:5px 0}
.confirmation button{font-size:13px;text-decoration:underline}
.rider{margin:18px 0;overflow-wrap:anywhere}
.rider-banner{background:linear-gradient(116deg,#ffda2d,#ffea8c);border-radius:22px;display:flex;align-items:center;justify-content:space-between;color:#2a220b;padding:24px 6%;gap:12px;font-size:14px}
.rider-banner h2{color:#2a220b;font-size:clamp(22px,4vw,32px);margin:8px 0}
.rider-banner svg{width:26%;max-width:182px;flex:none}
.rider-banner b{font-size:13px}
.rider p{line-height:1.7}
.trip-note{padding:10px 14px;background:var(--wash);border-radius:12px;font-size:14px}
.rider-apply,.delivery-guide{padding:20px;background:var(--paper);border:1px solid var(--line);border-radius:18px;margin:16px 0}
.rider-apply p,.delivery-guide p{font-size:14px;margin:4px 0}
.rider-apply button{padding:12px 18px;border-radius:14px;justify-self:start}
.delivery-guide summary{cursor:pointer;font-weight:650}
.job-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
.job-fee{color:var(--price)}
.job-empty{text-align:center;padding:32px 0}
.job-grid h3{font-size:18px;margin:14px 0 6px}
.dispatch-tabs{display:flex;flex-wrap:wrap;gap:6px;margin:20px 0 12px}
.dispatch-tabs button{padding:10px;border-radius:12px;color:var(--mute);font-weight:650;font-size:14px}
.dispatch-tabs [aria-pressed=true]{background:var(--wash);color:var(--ink)}
@media(max-width:680px){
 .job-grid{grid-template-columns:1fr;gap:0}
 .rider-banner{padding:18px 14px;font-size:12px}
 .rider-apply,.delivery-guide{padding:14px}
 .dispatch-tabs button{padding:10px 6px;font-size:12px}
}
</style>
