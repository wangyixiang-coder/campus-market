<script setup lang="ts">
import {notifySuccess} from './feedback'
import Eta from './Eta.vue'
import CampusMap from './CampusMap.vue'
import TripChat from './TripChat.vue'
import {suggestFee} from './qdu'
import {play,quiet} from './motion'
import {computed,ref,watch} from 'vue'
import {dateText,feeText,tripStates,type TradeRequest,type Trip} from './delivery'
const props = defineProps<{
  canDispute?:boolean;meetingVersion:number;uid:string;amount:string;events:{id:number;label:string;createdAt:string}[];campus?:string;order:string; selling:boolean; pickup:string; time:string; trip:Trip|null; paused:boolean; request:TradeRequest
}>()
const emit=defineEmits<{refresh:[];sign:[];dispute:[]}>()
const groupChat=ref<InstanceType<typeof TripChat>>()
const fee=ref(''),destination=ref(''),instructions=ref('')
const code=ref(''),size=ref('小件'),increase=ref(''),comment=ref(''),rating=ref(5),feedback=ref('')
const estimate=computed(()=>suggestFee(props.pickup,destination.value,size.value))
async function extra(action:'fee'|'rate'){
  if(!props.trip||busy.value)return
  busy.value=true
  feedback.value=''
  try{
    await props.request('/delivery/trips/'+props.trip.id,'POST',action==='fee'?{action,fee:increase.value}:{action,comment:comment.value,rating:rating.value})
    increase.value=''
    emit('refresh')
  }catch(e){feedback.value=(e as Error).message}
  finally{busy.value=false}
}
const busy=ref(false),error=ref('')
const actions={request:'申请校园配送',approve:'同意配送',withdraw:'取消配送',handover:'确认已交件'}
const action=ref<keyof typeof actions>('request')
const modal=ref<HTMLDialogElement>()
const current=ref<Trip|null>()
const stage=computed(()=>props.trip ? Object.keys(tripStates).indexOf(props.trip.status) : -1)
const tripBlock=ref<HTMLElement>()
watch([stage,()=>props.paused],()=>{
  if(quiet()||!tripBlock.value)return
  const status=tripBlock.value.querySelector('.trip-line strong')
  if(status)play(status,'delivery-status',[{opacity:0,translate:'0 6px'},{opacity:1,translate:'0 0'}],240)
  const step=tripBlock.value.querySelector('.timeline [aria-current]')
  if(step)play(step,'delivery-step',[{backgroundColor:'#ffde5077',scale:.94},{backgroundColor:'transparent',scale:1}],370)
  if(props.paused)return
  const stop=tripBlock.value.querySelector('.trip-road i.here')
  if(stop)play(stop,'delivery-arrival',[{boxShadow:'0 0 0 0 var(--action)'},{boxShadow:'0 0 0 9px transparent'}],510,370)
  const icon=tripBlock.value.querySelector('.trip-road svg')
  if(icon)play(icon,'delivery-ride',[{rotate:'0deg'},{rotate:'-9deg',translate:'-50% -3px'},{rotate:'0deg'}],340)
},{flush:'post'})
const total=(value:string)=>((Math.round(+props.amount*100)+Math.round(+value*100))/100).toFixed(2)
const progress=computed(()=>{
  const milestones=[
    ['申请配送',/^买家申请校园配送/],['等待接单',/^卖家同意配送|^配送员已退单/],['已接单',/^配送员 .* 已接单$/],
    ['到达取件点',/^配送员已到取件点/],['已取件 · 配送中',/^卖家已将物品交给配送员/],
    ['已送达',/^配送员已到送达点/],['买家已签收',/^买家已签收/]
  ] as const
  const recent=[...props.events].reverse()
  return milestones.map(([name,pattern],i)=>({name,time:i<=stage.value?recent.find(e=>pattern.test(e.label))?.createdAt:null}))
})
const heading=computed(()=>action.value==='withdraw'&&props.selling&&current.value?.status==='REQUESTED'?'拒绝配送':actions[action.value])
function open(intent:keyof typeof actions){
  current.value=props.trip
  code.value=''
  action.value=intent
  error.value=''
  modal.value?.showModal()
}
async function save(){
  if(busy.value)return
  busy.value=true
  error.value=''
  try{
    const d=current.value
    if(d)await props.request('/delivery/'+d.id+'/action','POST',{action:action.value,version:d.version,code:code.value||undefined})
    else await props.request('/delivery/request/'+props.order,'POST',{meetingVersion:props.meetingVersion,size:size.value,destination:destination.value,fee:String(fee.value),instructions:instructions.value})
    modal.value?.close()
    notifySuccess(d?'配送状态已更新':'配送申请已提交')
    emit('refresh')
  }catch(e){error.value=(e as Error).message}
  finally{busy.value=false}
}
</script>
<template>
  <div v-if="trip" ref="tripBlock" class="trip-block">
    <div class="trip-line"><b>校园配送</b><strong>{{paused?'暂停交接':tripStates[trip.status]}}</strong></div>
    <div v-if="stage>=0" class="trip-road" :class="{paused}" :style="{'--part':(stage/(progress.length-1))*100+'%'}" aria-hidden="true">
      <i v-for="(node,i) in progress" :key="node.name" :style="{left:i/(progress.length-1)*100+'%'}" :class="{passed:i<=stage,here:i===stage}"/>
      <svg viewBox="0 -9 38 39" fill="none" stroke="#30281a" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="8" cy="23" r="5" fill="white"/><circle cx="30" cy="23" r="5" fill="white"/>
        <path d="M8 23l8-10h10l-6 10H8Zm15-14h4l3 14M12 13h6"/>
        <path d="M3 7h9v9H3zM14 14l2-6h4l3 4 4-1m-12 3 5 3-2 5" fill="#ffda32"/>
        <path d="M12 0h14l1 10q0 2-2 2H13q-2 0-2-2Z" fill="#ffda32"/>
        <path d="M11 1a8 8 0 0 1 16 0h3Z" fill="#ff754e"/><path d="M16 5v.3m6-.3v.3M17 8q2 2 4 0" stroke-width="1.5"/>
      </svg>
    </div>
    <Eta :trip="trip" :pickup="pickup" :time="time" :paused="paused"/>
    <details class="trip-log" v-if="stage<6&&!paused">
      <summary>配送异常怎么办？</summary>
      <p>{{stage<4?'未交件时可以取消配送，重新约定当面交接。':'延误或物品异常时，请联系配送员并保留聊天与交接记录，核实前请勿签收。'}}</p>
      <button type="button" v-if="canDispute" class="danger" @click="emit('dispute')">申请管理员介入</button>
    </details>
    <ol class="timeline" aria-label="配送进度">
      <li v-for="(p,i) in progress" :key="p.name" :class="{past:i<=stage}" :aria-current="stage===i?'step':undefined">
        {{p.name}} <time v-if="p.time" :datetime="p.time">{{dateText(p.time)}}</time>
      </li>
    </ol>
    <div class="route-stop"><b>取</b>{{pickup}} · {{dateText(time)}}</div>
    <div class="route-stop"><b>送</b>{{trip.destination}}</div>
    <p v-if="trip.instructions">{{trip.instructions}}</p>
    <p>{{trip.size}} · 配送费 {{feeText(trip.fee)}} · 含商品合计 ¥{{total(trip.fee)}}</p>
    <p v-if="trip.courier">配送员 {{trip.courier.user.displayName}} · 单号尾号 {{trip.id.slice(-8)}}
      <button v-if="stage<6&&!paused" class="contact-rider" @click="groupChat?.contact()">联系配送员</button></p>
    <small v-if="trip.stats">配送信用 {{trip.stats.score??'待积累'}} · {{trip.stats.count}} 单 · 好评 {{trip.stats.positive==null?'暂无':trip.stats.positive+'%'}} · 准时取件 {{trip.stats.punctual==null?'暂无':trip.stats.punctual+'%'}}</small>
    <details class="trip-log"><summary>全部配送记录</summary>
      <p v-for="e in events.filter(e=>/配送|签收|接单|取件/.test(e.label))" :key="e.id"><small>{{dateText(e.createdAt)}}</small> {{e.label}}</p>
    </details>
    <TripChat ref="groupChat" v-if="trip.courier&&stage<6&&!paused" :key="trip.id" :id="trip.id" :request="request"/>
    <form v-if="stage===6&&!selling&&!trip.rating" class="listing-form" @submit.prevent="extra('rate')">
      <label>配送员评价<select v-model.number="rating"><option v-for="r in 5" :key="r" :value="r">{{r}} 星</option></select></label>
      <input v-model="comment" maxlength="200" placeholder="配送体验（选填）">
      <div class="trip-controls"><button class="publish" :disabled="busy" :aria-busy="busy"><span class="submit-text">提交配送评价</span></button></div>
    </form>
    <p v-if="trip.rating">配送评价 {{'★'.repeat(trip.rating)}} {{trip.comment}}</p>
    <p v-if="feedback" role="alert">{{feedback}}</p>
    <template v-if="!paused&&stage<6">
      <details v-if="stage===1&&!selling" class="trip-log"><summary>提高配送费</summary>
        <form @submit.prevent="extra('fee')" class="listing-form"><label>新配送费（元）<input inputmode="decimal" v-model.trim="increase" required></label><div class="trip-controls"><button class="publish" :data-reason="!busy?'新配送费需要高于原金额':undefined" :disabled="busy||Number(increase)<=Number(trip.fee)">确认加价</button></div></form>
      </details>
      <p v-if="stage===0">{{selling?'确认取件时间和地点后，配送员就可以接单。':'等卖家同意后，配送单将进入接单大厅。'}}</p>
      <p v-if="stage===1">还没有配送员接单。取件前可改回当面交接。</p>
      <p v-if="stage===3&&selling">请核对配送员昵称和单号尾号，交出商品后再确认。</p>
      <p v-if="stage===5&&!selling">配送员已到，请验货并结清约定费用后签收。</p>
      <div class="trip-controls">
        <button v-if="stage<4" class="danger" @click="open('withdraw')">{{selling&&stage===0?'拒绝配送':'取消配送'}}</button>
        <button v-if="selling&&stage===0" class="publish" @click="open('approve')">同意配送</button>
        <button v-if="selling&&stage===3" class="publish" @click="open('handover')">确认已交件</button>
        <button v-if="!selling&&stage===5" class="publish" @click="emit('sign')">确认签收</button>
      </div>
    </template>
  </div>
  <button v-else-if="!selling&&!paused" class="delivery-link" @click="open('request')">申请校园配送 <span>送到校内公共地点 ›</span></button>
  <dialog v-sheet ref="modal" aria-label="校园配送操作" @cancel="busy&&$event.preventDefault()">
    <form class="listing-form" @submit.prevent="save">
      <h2>{{heading}}</h2>
      <p>取件 · {{dateText(time)}} · {{pickup}}</p>
      <template v-if="action==='request'">
        <label>送达点<input required maxlength="80" v-model.trim="destination" placeholder="例如 图书馆南门"></label>
        <CampusMap :uid="uid" :origin="pickup" :campus="campus" :selected="destination" @choose="destination=$event"/>
        <label>物品大小<select v-model="size"><option>小件</option><option>中件</option><option>大件</option></select></label>
        <button type="button" v-if="destination" class="fee-hint" @click="fee=String(estimate.cost)">{{estimate.range}} · {{size}} · 采用建议价 ¥{{estimate.cost}}</button>
        <small>{{estimate.range}}基础费 ¥{{estimate.base}} ＋ {{size}}加价 ¥{{estimate.extra}}，可自行改价。</small>
        <label>配送费（元）<input required v-model="fee" inputmode="decimal" pattern="(0|[1-9][0-9]{0,2})([.][0-9]{1,2})?" placeholder="0 至 999.99，免费填 0"></label>
        <div class="bill" role="status">
          <span>商品 ¥{{amount}}</span><span>配送 {{fee===''?'待填写':feeText(fee)}}</span>
          <b v-if="/^\d{1,3}(\.\d{1,2})?$/.test(fee)">合计 ¥{{total(fee)}}</b>
        </div>
        <label>配送备注（选填）<textarea rows="2" v-model="instructions" maxlength="160" placeholder="例如 在门口自行车棚旁等"></textarea></label>
        <p>卖家同意后，符合条件的配送员可看到商品名、公共取送点、时间和费用。备注仅交易双方及接单人可见，请勿填写手机号或宿舍房号。</p>
        <p>配送费由买家线下支付给配送员，商品款另行结算。</p>
      </template>
      <template v-else-if="current">
        <p>送达 · {{current.destination}} · 配送费 {{feeText(current.fee)}}</p>
        <p v-if="action==='handover'">请确认已将商品交给 {{current.courier?.user.displayName}}，单号尾号 {{current.id.slice(-8)}}。确认后将进入配送，遇到问题可申请介入。</p>
        <p v-else-if="action==='approve'">同意后，取件地点将展示给符合条件的配送员，请确保是校园公共地点。</p>
        <p v-else>请确认物品仍在卖家手中。取消配送后，原预约保留，双方当面交接。</p>
      </template>
      <label v-if="action==='handover'">取件码<input v-model.trim="code" inputmode="numeric" maxlength="6" pattern="[0-9]{6}" required placeholder="请配送员当面出示"></label>
      <p v-if="error" role="alert">{{error}}</p>
      <div class="trip-controls">
        <button type="button" :disabled="busy" @click="modal?.close();emit('refresh')">返回</button>
        <button :class="action==='withdraw'?'danger':'publish'" :aria-busy="busy" :disabled="busy"><span class="submit-text">{{action==='request'?'提交申请':'确定'}}</span></button>
      </div>
    </form>
  </dialog>
</template>
<style scoped>
.fee-hint,.trip-log{padding:10px;border-radius:12px;background:var(--wash);font-size:13px;margin:8px 0}
.trip-log summary{cursor:pointer}
.trip-log p{border-left:2px solid var(--action);padding-left:10px}
.delivery-link{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;width:100%;font-weight:700;border-radius:14px;padding:13px 14px;background:var(--wash);margin:12px 0;gap:4px}
.delivery-link span{font-size:12px;color:var(--accent)}
.trip-road{margin:30px 17px 5px;position:relative;height:4px;border-radius:4px;background:var(--line)}
.trip-road::before{content:'';display:block;width:var(--part);height:4px;background:var(--action);border-radius:4px}
.trip-road svg{position:absolute;width:38px;bottom:3px;left:var(--part);translate:-50% 0}
.trip-road i{position:absolute;top:50%;translate:-50% -50%;width:8px;height:8px;border-radius:50%;background:var(--line);outline:2px solid var(--paper)}
.trip-road i.passed{background:var(--action)}
.trip-road i.here{outline-color:var(--ink)}
.trip-road.paused{filter:grayscale(1)}
@media(prefers-reduced-motion:no-preference){
 html:not([data-light-motion]) .trip-road svg,html:not([data-light-motion]) .trip-road::before{transition:left .48s ease,width .48s ease}
}
.timeline{display:grid;gap:0;list-style:none;margin:14px 0;padding:0;font-size:13px}
.timeline li{position:relative;display:flex;justify-content:space-between;gap:4px;padding:5px 0 5px 20px;color:var(--mute);flex-wrap:wrap}
.timeline li:not(:last-child)::after{content:'';position:absolute;left:5px;top:16px;height:100%;width:2px;background:var(--line)}
.timeline li::before{content:'';position:absolute;left:1px;top:10px;width:10px;height:10px;border-radius:50%;background:var(--line);z-index:1}
.timeline li.past{color:var(--ink)}
.timeline li.past::before,.timeline .past:not([aria-current])::after{background:var(--action)}
.timeline [aria-current]{font-weight:750}
.timeline time{font-size:12px;color:var(--mute)}
.bill{display:flex;align-items:center;flex-wrap:wrap;gap:10px;background:var(--wash);padding:12px;border-radius:12px;font-size:13px}
.bill b{margin-left:auto;font-size:16px}
p{line-height:1.6;overflow-wrap:anywhere}
</style>
