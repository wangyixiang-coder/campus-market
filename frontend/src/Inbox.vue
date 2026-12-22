<script setup lang="ts">
import {play,quiet,vCapsule} from './motion'
import CopyIcon from './CopyIcon.vue'
import QuickReplies from './QuickReplies.vue'
import {notifySuccess,usePageMotion,useConfirmation} from './feedback'
import {ref,computed,watch,onMounted,onUnmounted,nextTick} from 'vue'
import {vHold} from './press'
import Mascot from './Mascot.vue'
import {live} from './live'
import {api,ApiError} from './api'
import CampusMap from './CampusMap.vue'
import {lookup,pointOf} from './qdu'
import {amount,statuses,photo,type Item} from './listings'
const props=defineProps<{me:string;start:string}>()
const emit=defineEmits<{view:[id:string];expired:[];change:[];trades:[];order:[kind:string,id?:string]}>()
type Msg={clientId?:string|null;saved:boolean;place?:string;reply?:{id:string;body:string;withdrawn:boolean}|null;systemAction:boolean;withdrawn:boolean;id:string;senderId:string;seen:boolean;body:string;photo?:string;offer:string|null;decision:'PENDING'|'ACCEPTED'|'DECLINED'|'EXPIRED';createdAt:string}
type Thread={firstUnread?:string;muted:boolean;blocked:boolean;pinned:boolean;id:string;guest:{avatar:string|null;id:string;displayName:string};listing:Item;price:string|null;messages:Msg[];more:boolean;_count:{messages:number}}
type Inbox={threads:Thread[];notices:{kind:string;target?:string;id:string;body:string;listingId:string|null;createdAt:string;seen:boolean}[]}
const inbox=ref<Inbox>({threads:[],notices:[]})
const noticeGroup=ref('')
const visible=computed(()=>inbox.value.notices.filter(n=>!noticeGroup.value||(noticeGroup.value==='delivery'?['delivery','courier'].includes(n.kind):n.kind===noticeGroup.value)))
const storageIssue=ref('')
const failed=ref(false)
const clientId=ref('')
function newId(){
  return Array.from(crypto.getRandomValues(new Uint32Array(4)),v=>v.toString(16).padStart(8,'0')).join('')
}
const quote=ref<string>(),composer=ref<HTMLInputElement>()
const now=ref(Date.now())
let tick:number
async function act(action:'withdraw'|'pin',messageId?:string){
  if(!room.value||busy.value)return
  error.value=''
  busy.value=true
  try{
    await api('community/chat/'+id.value+'/'+action,'POST',action==='pin'?{pinned:!room.value.pinned}:{messageId})
    notifySuccess(action==='withdraw'?'消息已撤回':room.value.pinned?'已取消置顶':'已置顶会话')
    await refresh()
  }catch(e){error.value=fail(e)}
  finally{busy.value=false}
}
function quick(text:string){draft.value=(draft.value+text).slice(0,600);composer.value?.focus()}
const id=ref(props.start),room=ref<Thread>(),notices=ref(false)
const draft=ref(''),price=ref(''),attachment=ref(''),error=ref(''),syncError=ref('')
const busy=ref(false),pending=ref(true),log=ref<HTMLElement>()
const userAvatar=(t:Thread,id:string)=>id===t.guest.id?t.guest.avatar:t.listing.seller.avatar
const party=(t:Thread)=>t.guest.id===props.me?t.listing.seller:t.guest
const time=(v:string)=>new Date(v).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})
let timer:number,version=0
let updating=false
function fail(e:unknown){
  if(e instanceof ApiError&&e.status===401)emit('expired')
  return (e as Error).message
}
const {checked,confirmAction}=useConfirmation()
const fresh=ref(new Set<string>())
const savedOnly=ref(false),activeId=ref(''),copied=ref(''),messageDialog=ref<HTMLDialogElement>()
const active=computed(()=>room.value?.messages.find(m=>m.id===activeId.value&&!m.withdrawn))
function menu(m:Msg,target?:Element,x?:number,y?:number){
  if(m.withdrawn)return
  checked.value=false;copied.value='';activeId.value=m.id;messageDialog.value?.showModal()
  const bubble=target?.closest('.bubble')
  if(bubble&&!quiet()&&x!=null&&y!=null){
    play(bubble,'bubble-lift',[{translate:'0 0'},{translate:'0 -5px',scale:1.025},{translate:'0 0'}],290)
    void nextTick(()=>{
      const el=messageDialog.value
      if(!el?.open)return
      const rect=el.getBoundingClientRect()
      const transformOrigin=(x-rect.left)+'px '+(y-rect.top)+'px'
      play(el,'bubble-menu',[{transformOrigin,transform:'scale(.42)',opacity:.12},{transformOrigin,transform:'none',opacity:1}],245)
    })
  }
}
async function copyMessage(m:Msg){
  try{await navigator.clipboard.writeText(m.body);copied.value='';confirmAction('已复制')}catch{copied.value='无法自动复制，请选中上方文字手动复制'}
}
async function bookmark(m:Msg){
  const path='community/chat/'+id.value
  busy.value=true;error.value=''
  try{
    await api(path+'/bookmark','POST',{messageId:m.id,saved:!m.saved})
    notifySuccess(m.saved?'已取消消息收藏':'已收藏消息')
    if(savedOnly.value)findMessages()
    else {const row=room.value?.messages.find(x=>x.id===m.id);if(row)row.saved=!m.saved}
  }catch(e){error.value=fail(e)}finally{busy.value=false;messageDialog.value?.close()}
}
const dayKey=(ms:number)=>new Date(ms+28800000).toISOString().slice(0,10)
function dayLabel(date:string){
  const d=dayKey(Date.parse(date))
  return d===dayKey(now.value)?'今天':d===dayKey(now.value-86400000)?'昨天':d
}
const offerDialog=ref<HTMLDialogElement>()
const expandedItem=ref(false)
watch(id,()=>expandedItem.value=false)
const bids=ref<{price:string|null;listing:{price:string};messages:(Msg&{quotedPrice?:string})[]}>()
async function offers(){
  try{
    bids.value=await api('community/chat/'+id.value+'/offers')
    offerDialog.value?.showModal()
  }catch(e){error.value=fail(e)}
}
const searchText=ref(''),searchDay=ref(''),images=ref(false),filter=ref('')
const shareMap=ref(false),place=ref('')
const waitingBelow=ref(0)
const unreadStart=ref('')
const clockText=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit'})
function separated(m:Msg,prev?:Msg){
  return !prev||dayLabel(m.createdAt)!==dayLabel(prev.createdAt)||Date.parse(m.createdAt)-Date.parse(prev.createdAt)>300000
}
function checkBottom(){
  const el=log.value
  if(el&&el.scrollHeight-el.scrollTop-el.clientHeight<60)waitingBelow.value=0
}
function jumpToNew(){
  const el=log.value
  if(el)el.scrollTo({top:el.scrollHeight,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'})
}
function messageNode(key:string){
  return log.value?.querySelector<HTMLElement>('[data-message="'+CSS.escape(key)+'"]')
}
const locating=ref(false)
const matchText=computed(()=>new URLSearchParams(filter.value).get('q')||'')
function highlight(body:string){
  const q=matchText.value.toLowerCase()
  if(!q||!body)return [body]
  const parts:string[]=[]
  let i=0
  const text=body.toLowerCase()
  for(let found=text.indexOf(q);found>=0;found=text.indexOf(q,i)){
    parts.push(body.slice(i,found),body.slice(found,found+q.length))
    i=found+q.length
  }
  return [...parts,body.slice(i)]
}
async function locateReply(key:string,context=false){
  if(locating.value||busy.value)return
  locating.value=true
  const roomId=id.value
  error.value=''
  try{
    if((context||!messageNode(key))&&filter.value){
      const expected=version+1
      await findMessages(true)
      if(expected!==version||roomId!==id.value||syncError.value)return
    }
    while(!messageNode(key)&&room.value?.more&&room.value.messages.length){
      const first=room.value.messages[0].id
      const expected=version+1
      await refresh(true)
      if(expected!==version||roomId!==id.value||syncError.value||room.value?.messages[0]?.id===first)return
    }
    const target=messageNode(key)
    if(!target||!log.value){error.value='暂时找不到原消息';return}
    const el=log.value,b=target.getBoundingClientRect(),rect=el.getBoundingClientRect()
    el.scrollTo({top:el.scrollTop+b.top-rect.top+(b.height-rect.height)/2,behavior:quiet()?'instant':'smooth'})
    target.focus({preventScroll:true})
    if(!quiet())play(target,'reply-focus',[{boxShadow:'0 0 0 4px #ffbf00'},{boxShadow:'0 0 0 4px #ffbf00',offset:.56},{boxShadow:'0 0 0 0 transparent'}],1300)
  }finally{locating.value=false}
}
function submitKeyword(event:KeyboardEvent){
  if(event.isComposing)return
  event.preventDefault()
  ;(event.currentTarget as HTMLInputElement).blur()
  void findMessages()
}
function findMessages(clear=false){
  unreadStart.value=''
  waitingBelow.value=0
  if(clear){searchText.value=searchDay.value='';images.value=savedOnly.value=false}
  const p=new URLSearchParams()
  if(searchText.value)p.set('q',searchText.value)
  if(searchDay.value)p.set('date',searchDay.value)
  if(images.value)p.set('images','1')
  if(savedOnly.value)p.set('saved','1')
  filter.value=p.toString()
  if(room.value){room.value.messages=[];room.value.more=false}
  return refresh()
}
async function refresh(older=false){
  const seq=++version
  updating=true
  try{
    if(!id.value){
      const result=await api<Inbox>('community/inbox')
      if(seq!==version)return
      inbox.value=result
    }else{
      const path='community/chat/'+id.value
      const params=new URLSearchParams(filter.value)
      const opening=!room.value&&!filter.value&&!older
      if(opening)params.set('open','1')
      if(older)params.set('before',room.value!.messages[0].id)
      const batch=await api<Thread>(path+'?'+params)
      if(seq!==version)return
      const incoming=batch.messages
      const unread=incoming.filter(m=>!m.seen&&m.senderId!==props.me).map(m=>m.id)
      const previous=room.value?.messages??[]
      const el=log.value, height=el?.scrollHeight??0
      const bottom=!el||height-el.scrollTop-el.clientHeight<60
      const index=previous.findIndex(m=>m.id===incoming[0]?.id)
      const revoked=new Set(incoming.filter(m=>m.withdrawn).map(m=>m.id))
      for(const m of previous)if(m.reply&&revoked.has(m.reply.id))m.reply={body:'消息已撤回',withdrawn:true,id:m.reply.id}
      if(older)batch.messages=[...incoming,...previous]
      else if(index>0){
        batch.messages=[...previous.slice(0,index),...incoming]
        batch.more=room.value!.more
      }
      if(!older&&!pending.value&&!filter.value){
        const known=new Set(previous.map(m=>m.id))
        const arriving=incoming.filter(m=>!known.has(m.id))
        if(!bottom&&previous.length)waitingBelow.value+=arriving.filter(m=>m.senderId!==props.me&&!m.withdrawn).length
        else waitingBelow.value=0
        fresh.value=new Set(arriving.slice(-4).map(m=>m.id))
      }else fresh.value.clear()
      const changed=new Map<string,string>()
      if(!older&&previous.length&&!quiet()){
        const byId=new Map(previous.map(m=>[m.id,m]))
        for(const m of incoming){
          const old=byId.get(m.id)
          if(!old)continue
          if(m.withdrawn&&!old.withdrawn)changed.set(m.id,'recall')
          else if(m.offer&&m.decision==='ACCEPTED'&&old.decision!=='ACCEPTED')changed.set(m.id,'agreed')
        }
      }
      if(opening)unreadStart.value=batch.firstUnread||unread[0]||''
      room.value=batch
      pending.value=false
      if(quote.value&&!batch.messages.some(m=>m.id===quote.value&&!m.withdrawn))quote.value=undefined
      await nextTick()
      if(log.value){
        if(changed.size)for(const bubble of log.value.querySelectorAll<HTMLElement>('[data-message]')){
          const effect=changed.get(bubble.dataset.message!)
          if(effect==='recall')play(bubble,effect,[{scale:1},{scale:.55,opacity:.15,offset:.4},{scale:1,opacity:1}],290)
          if(effect==='agreed')play(bubble,effect,[{scale:.97},{scale:1.025,boxShadow:'0 0 0 5px #ffcc3980'},{scale:1}],360)
        }
        if(older)log.value.scrollTop+=log.value.scrollHeight-height
        else if(opening&&unreadStart.value){
          const marker=log.value.querySelector('.unread-start')
          log.value.scrollTop=marker?log.value.scrollTop+marker.getBoundingClientRect().top-log.value.getBoundingClientRect().top-12:0
        }else if(bottom)log.value.scrollTop=log.value.scrollHeight
      }
      if(unread.length&&!document.hidden){
        await api(path+'/read','POST',{ids:unread})
        emit('change')
      }
    }
    syncError.value=''
  }catch(e){if(seq===version)syncError.value=fail(e)}
  finally{if(seq===version)pending.value=updating=false}
}
const risk=(body:string)=>/验证码|保证金|先付|预付|定金|订金|先转|扫码付款|私下转账|解冻|屏幕共享|https?:\/\//i.test(body.replace(/\s/g,''))
function restore(){
  failed.value=false
  clientId.value=''
  const key='chat:'+props.me+':'+id.value
  try{
    const v=JSON.parse(localStorage.getItem(key)||sessionStorage.getItem(key)||'{}')
    if(v.until&&v.until<Date.now()){localStorage.removeItem(key);return}
    draft.value=v.draft||''
    price.value=v.price||''
    attachment.value=v.attachment||''
    failed.value=!!(v.failed||v.clientId)
    clientId.value=v.clientId||''
    quote.value=v.quote
  }catch{}
}
restore()
watch([draft,attachment,quote],()=>{
  if(!busy.value&&!pending.value){failed.value=false;clientId.value=''}
},{flush:'sync'})
watch([draft,price,attachment,failed,clientId,quote],()=>{
  if(!id.value)return
  const key='chat:'+props.me+':'+id.value
  try{
    sessionStorage.removeItem(key)
    if(!draft.value&&!price.value&&!attachment.value)localStorage.removeItem(key)
    else localStorage.setItem(key,JSON.stringify({until:Date.now()+86400000,draft:draft.value,price:price.value,attachment:attachment.value,failed:failed.value,clientId:clientId.value,quote:quote.value}))
    storageIssue.value=''
  }catch{storageIssue.value='本机存储不足，离开页面可能丢失草稿。'}
})
async function preference(key:'muted'|'blocked'){
  const r=room.value
  if(!r||busy.value)return
  busy.value=true
  error.value=''
  try{
    await api('community/contacts/'+party(r).id,'POST',{[key]:!r[key]})
    notifySuccess('消息偏好已更新')
    await refresh()
    emit('change')
  }catch(e){error.value=fail(e)}finally{busy.value=false}
}
usePageMotion(()=>id.value?1:0,'.inbox>.headline,.inbox>.log,.inbox>.thread')
const peerTyping=ref(false)
let peerTimeout=0,idleTimeout=0,lastSignal=0,typingRoom=''
function onTyping(event:Event){
  const detail=(event as CustomEvent<{id:string;active:boolean}>).detail
  if(detail.id!==room.value?.id||room.value.blocked)return
  clearTimeout(peerTimeout)
  peerTyping.value=detail.active
  peerTimeout=window.setTimeout(()=>peerTyping.value=false,4500)
}
function signalTyping(key:string,active:boolean){
  void api('community/chat/'+key+'/typing','POST',{active},3000).catch(()=>{})
}
function stopTyping(){
  clearTimeout(idleTimeout)
  if(typingRoom)signalTyping(typingRoom,false)
  typingRoom=''
}
function typingInput(e:Event){
  if(!room.value||room.value.blocked||!(e.target as HTMLInputElement).value.trim())return stopTyping()
  if(!typingRoom||Date.now()-lastSignal>1800){
    typingRoom=room.value.id
    lastSignal=Date.now()
    signalTyping(typingRoom,true)
  }
  clearTimeout(idleTimeout)
  idleTimeout=window.setTimeout(stopTyping,2600)
}
onMounted(()=>window.addEventListener('market-typing',onTyping))
onUnmounted(()=>{window.removeEventListener('market-typing',onTyping);clearTimeout(peerTimeout);stopTyping()})
function enter(next=''){
  if(busy.value)return
  stopTyping();peerTyping.value=false
  storageIssue.value=''
  pending.value=true
  quote.value=undefined
  filter.value=searchText.value=searchDay.value=place.value=''
  images.value=savedOnly.value=shareMap.value=false
  waitingBelow.value=0
  unreadStart.value=''
  id.value=next
  draft.value=error.value=price.value=attachment.value=''
  room.value=undefined
  restore()
  pending.value=true
  refresh()
}
const sendingMessage=ref(false)
async function send(body?:object){
  if(busy.value||(!body&&!draft.value.trim()&&!attachment.value))return
  stopTyping()
  sendingMessage.value=!body
  busy.value=true
  error.value=''
  if(!body&&!clientId.value)clientId.value=newId()
  const sentId=!body&&clientId.value,origin=sentId&&!quiet()?composer.value?.getBoundingClientRect():undefined
  try{
    await api('community/chat/'+id.value,'POST',body??{clientId:clientId.value,replyId:quote.value,body:draft.value.trim()||undefined,photo:attachment.value||undefined})
    if(!body){draft.value=attachment.value=clientId.value='';quote.value=undefined;failed.value=false}
    if(filter.value&&room.value)room.value.messages=[]
    price.value=filter.value=searchText.value=searchDay.value=place.value=''
    images.value=savedOnly.value=shareMap.value=false
    await refresh()
    waitingBelow.value=0
    if(log.value)log.value.scrollTop=log.value.scrollHeight
    const sent=sentId&&room.value?.messages.find(m=>m.senderId===props.me&&m.clientId===sentId&&!m.withdrawn)
    const bubble=sent&&messageNode(sent.id)
    if(origin&&bubble){
      const to=bubble.getBoundingClientRect()
      const dx=origin.left+origin.width/2-to.left-to.width/2,dy=origin.top-to.bottom
      play(bubble,'send-message',[{translate:dx+'px '+dy+'px',scale:.55,opacity:.25},
        {translate:dx*.35+'px '+(dy*.3-10)+'px',scale:.88,opacity:1},{translate:'0 0',scale:1}],310)
    }
  }catch(e){
    if(!body)failed.value=true
    error.value=!body&&e instanceof ApiError&&e.status===0?'发送未确认，已保留消息。联网后可重试。':fail(e)
  }
  finally{busy.value=sendingMessage.value=false}
}
async function upload(e:Event){
  const input=e.target as HTMLInputElement,file=input.files?.[0]
  if(!file)return
  busy.value=true
  input.value=''
  try{attachment.value=await photo(file);clientId.value='';failed.value=false}
  catch(e){error.value=fail(e)}
  finally{busy.value=false}
}
async function read(){
  try{await api('community/read','POST',{});await refresh();emit('change')}
  catch(e){error.value=fail(e)}
}
let deferred=0
function update(){
  clearTimeout(deferred)
  if(document.hidden||!navigator.onLine||filter.value)return
  if(updating||locating.value||busy.value){deferred=window.setTimeout(update,250);return}
  refresh()
}
onMounted(()=>{
  tick=window.setInterval(()=>{if(!document.hidden&&room.value)now.value=Date.now()},1000)
  window.addEventListener('market-refresh',update)
  refresh()
  timer=window.setInterval(()=>{if(!live.value&&navigator.onLine&&!document.hidden&&!busy.value&&!updating&&!locating.value&&!filter.value)refresh()},2500)
})
onUnmounted(()=>{clearInterval(tick);clearInterval(timer);clearTimeout(deferred);window.removeEventListener('market-refresh',update);version++})
</script>
<template>
  <section class="inbox" :class="{'chat-open':room}">
    <div class="headline">
      <button v-if="id" @click="enter()" :disabled="busy">← 消息列表</button>
      <small class="live-state" :class="{connected:live}">{{live?'实时在线':'正在重连'}}</small>
      <strong v-if="room">{{party(room).displayName}}</strong>
      <button v-if="room" :disabled="busy" :aria-pressed="room.pinned" @click="act('pin')">{{room.pinned?'取消置顶':'置顶'}}</button>
      <button v-if="!id" @click="emit('trades')">我的交易 →</button>
    </div>
    <slot v-if="!id"/>
    <p v-if="syncError" role="alert"><Mascot v-if="!room" mode="confused"/>{{syncError}} <button @click="refresh()">重试</button></p>
    <p v-if="pending" class="empty">同步中…</p>
    <template v-else-if="!id">
      <div class="chips slide-options" v-capsule="String(notices)" role="group" aria-label="消息类型">
        <button :aria-pressed="!notices" @click="notices=false">私信 {{inbox.threads.reduce((n,t)=>n+(t.muted||t.blocked?0:t._count.messages),0)||''}}</button>
        <button :aria-pressed="notices" @click="notices=true">通知 {{inbox.notices.filter(n=>!n.seen).length||''}}</button>
        <button v-if="notices" @click="read">全部已读</button>
      </div>
      <template v-if="notices">
        <div class="qdu-quick slide-options" v-capsule="noticeGroup"><button v-for="(label,k) in {'':'全部',trade:'交易',delivery:'配送',wish:'心愿',drop:'降价',system:'系统'}" :key="k" :aria-pressed="noticeGroup===k" @click="noticeGroup=k">{{label}}</button></div>
        <p class="empty" v-if="!visible.length&&!syncError"><Mascot mode="chat"/>暂无通知</p>
        <article v-for="n in visible" :key="n.id">
          <small>{{n.seen?'':'● 未读 · '}}{{time(n.createdAt)}}</small>
          <p>{{n.body}}</p><button v-if="['trade','delivery','courier'].includes(n.kind)" @click="emit('order',n.kind,n.target)">{{n.kind==='courier'?'查看配送':'查看交易'}} →</button><button v-else-if="n.listingId" @click="emit('view',n.listingId)">查看商品 →</button>
        </article>
      </template>
      <template v-else>
        <p class="empty" v-if="!inbox.threads.length&&!syncError"><Mascot mode="chat"/>还没有私信，打开商品详情即可联系发布者。</p>
        <button class="thread" v-for="t in inbox.threads" :key="t.id" @click="enter(t.id)">
          <img class="portrait" v-if="party(t).avatar" :src="party(t).avatar!" alt="头像">
          <span v-else class="initial" aria-hidden="true">{{Array.from(party(t).displayName)[0]}}</span>
          <span class="thread-text"><span><b v-if="t.pinned" class="pin-label">置顶</b><b>{{party(t).displayName}}</b> · {{t.listing.title}}</span><small>{{t.messages[0]?.body||'发一条消息吧'}}</small></span>
          <small v-if="t.blocked||t.muted">{{t.blocked?'已拉黑':'免打扰'}}</small>
          <b v-else-if="t._count.messages" class="count">{{t._count.messages}}</b>
        </button>
      </template>
    </template>
    <template v-else-if="room">
      <div class="chat-product" :class="{spread:expandedItem}">
      <button class="subject" data-reason="商品已不在售，暂时无法查看详情" :disabled="room.listing.status!=='AVAILABLE'" @click="emit('view',room.listing.id)">
        <img v-if="room.listing.image" :src="room.listing.image" alt="">
        <span>{{room.listing.title}}<b>{{amount(room.listing)}} {{room.price?' · 已议价 ¥'+room.price:''}}</b></span>
        <small>{{statuses[room.listing.status]}}{{room.listing.status==='AVAILABLE'?' ›':''}}</small>
      </button>
      <button class="chat-toggle" aria-label="展开聊天商品卡" :aria-expanded="expandedItem" @click="expandedItem=!expandedItem">{{expandedItem?'收起':'展开'}}</button>
      <div class="chat-price" v-if="expandedItem">{{room.listing.title}} · {{amount(room.listing)}}<span v-if="room.price"> · 已议价 ¥{{room.price}}</span>
        <p>{{statuses[room.listing.status]}} · {{party(room).displayName}}</p>
      </div>
      </div>
      <dialog v-sheet class="xy-popup" ref="messageDialog" aria-label="消息操作">
        <template v-if="active">
          <p class="copy-body">{{active.body}}</p>
          <div class="xy-line">
            <button class="copy-action" :class="{copied:checked}" @click="copyMessage(active)"><CopyIcon :done="checked"/>复制</button>
            <button v-if="room.listing.status!=='OFFLINE'" @click="quote=active.id;messageDialog?.close();composer?.focus()">引用消息</button>
            <button :disabled="busy" @click="bookmark(active)">{{active.saved?'取消收藏':'收藏消息'}}</button>
          </div>
          <p role="status">{{copied}}</p>
        </template>
        <p v-else>这条消息已不可用</p>
        <button class="publish" @click="messageDialog?.close()">关闭</button>
      </dialog>
      <dialog v-sheet class="xy-popup" ref="offerDialog" aria-label="议价记录">
        <h3>议价记录</h3>
        <template v-if="bids">
          <p>原价 {{bids.messages[0]?.quotedPrice?'¥'+bids.messages[0].quotedPrice:'暂无历史快照'}} · 当前标价 ¥{{bids.listing.price}}</p>
          <p v-if="!bids.messages.length">还没有报价</p>
          <div v-for="bid in bids.messages" :key="bid.id" class="xy-callout">
            <small>{{time(bid.createdAt)}} {{bid.quotedPrice?'· 当时标价 ¥'+bid.quotedPrice:''}}</small>
            <b>¥{{bid.offer}}</b> · {{({PENDING:'待回应',DECLINED:'已拒绝',ACCEPTED:'已接受',EXPIRED:'已失效'})[bid.decision]}}
          </div>
          <p><strong>{{bids.price?'最终约定价 ¥'+bids.price:'尚无有效约定价'}}</strong></p>
        </template>
        <button class="publish" @click="offerDialog?.close()">关闭</button>
      </dialog>
      <div class="contact-controls">
        <button v-if="['SALE','GRAD'].includes(room.listing.zone)" @click="offers">议价记录</button>
        <details><summary>查找聊天记录</summary>
          <form class="xy-line search-chat" @submit.prevent="findMessages()">
            <input aria-label="消息关键词" enterkeyhint="search" @keydown.enter="submitKeyword" placeholder="消息关键词" v-model.trim="searchText" maxlength="80">
            <input aria-label="消息日期" type="date" v-model="searchDay">
            <label><input type="checkbox" v-model="images"> 仅图片</label>
            <label><input type="checkbox" v-model="savedOnly"> 仅收藏</label>
            <button>查找</button><button type="button" @click="findMessages(true)">清空</button>
          </form>
        </details>
        <button v-if="filter" @click="findMessages(true)">返回全部消息</button>
        <button :disabled="busy" @click="preference('muted')">{{room.muted?'恢复提醒':'消息免打扰'}}</button>
        <button :disabled="busy" :class="{danger:!room.blocked}" @click="preference('blocked')">{{room.blocked?'解除拉黑':'拉黑用户'}}</button>
      </div>
      <div ref="log" @scroll.passive="checkBottom" class="log" role="log">
        <button v-if="unreadStart&&!room.messages.some(m=>m.id===unreadStart)&&room.more" class="jump-unread" :disabled="locating" @click="locateReply(unreadStart)">定位首条未读</button>
        <button v-if="room.more" :disabled="locating" @click="refresh(true)">{{locating?'正在定位原消息…':'加载更早消息'}}</button>
        <p v-if="!room.messages.length" class="empty">{{filter?'没有匹配的消息':'从这里开始聊天。请当面验货，避免提前转账。'}}</p>
        <div v-for="(m,index) in room.messages" :key="m.id" :class="{self:m.senderId===me,continued:index&&m.id!==unreadStart&&m.senderId===room.messages[index-1].senderId&&!separated(m,room.messages[index-1])}">
          <small class="day-line" v-if="!index||dayLabel(m.createdAt)!==dayLabel(room.messages[index-1].createdAt)">{{dayLabel(m.createdAt)}}</small>
          <small v-if="separated(m,room.messages[index-1])" class="time-separator">{{clockText.format(Date.parse(m.createdAt))}}</small>
          <small v-if="m.id===unreadStart" class="unread-start">以下是上次未读消息</small>
          <div class="speech"><img v-if="userAvatar(room,m.senderId)" class="portrait" :src="userAvatar(room,m.senderId)!" alt="">
          <span class="portrait" v-else>{{m.senderId===me?'我':party(room).displayName.slice(0,1)}}</span>
          <div class="bubble" tabindex="-1" :data-message="m.id" :class="{arriving:fresh.has(m.id),agreed:m.offer&&m.decision==='ACCEPTED',revoked:m.withdrawn}" v-hold="(el:Element,x:number,y:number)=>menu(m,el,x,y)">
            <img v-if="m.photo" :src="m.photo" alt="聊天图片">
            <blockquote v-if="m.reply"><template v-if="m.reply.withdrawn">消息已撤回</template><button type="button" v-else class="reply-link" :disabled="locating||busy" @click="locateReply(m.reply.id)">↩ {{m.reply.body||'查看原消息'}}</button></blockquote>
            <a class="place-card" v-if="m.place" :href="lookup(m.place)" target="_blank" rel="noreferrer">⌖ {{m.place}}<small>青岛大学 · 高德地图 ↗</small></a>
            <span v-else-if="matchText&&!m.withdrawn"><template v-for="(part,n) in highlight(m.body)" :key="n"><mark v-if="n%2">{{part}}</mark><template v-else>{{part}}</template></template></span>
            <template v-else>{{m.body}}</template>
            <small v-if="!m.withdrawn&&risk(m.body)" class="risk">留意转账和钓鱼风险，勿提供验证码，请当面验货。</small>
            <strong v-if="m.offer"> · {{ ({PENDING:'待回应',DECLINED:'已拒绝',ACCEPTED:'已接受',EXPIRED:'已失效'})[m.decision] }}</strong>
            <div class="pair" v-if="m.decision==='PENDING'&&m.senderId!==me&&room.listing.status==='AVAILABLE'">
              <button class="danger" :disabled="busy" @click="send({messageId:m.id,decision:'DECLINED'})">拒绝</button>
              <button class="publish" :disabled="busy" @click="send({messageId:m.id,decision:'ACCEPTED'})">接受报价</button>
            </div>
          </div>
          </div>
          <div class="msg-actions" v-if="!m.withdrawn">
            <button v-if="filter" :disabled="locating||busy" @click="locateReply(m.id,true)">查看上下文</button>
            <button aria-label="消息操作" @click="menu(m)">{{m.saved?'★ 已收藏':'···'}}</button>
            <small class="delivery-state" :class="{read:m.seen}" v-if="m.senderId===me">{{m.seen?'已读':'已发送'}}</small>
            <button v-if="room.listing.status!=='OFFLINE'" @click="quote=m.id;composer?.focus()">引用</button>
            <button v-if="m.senderId===me&&!m.systemAction&&!m.offer&&now-Date.parse(m.createdAt)<120000" :disabled="busy" class="danger" @click="act('withdraw',m.id)">撤回</button>
          </div>
        </div>
      </div>
      <div v-if="waitingBelow" class="new-messages" role="status"><button type="button" @click="jumpToNew">↓ {{waitingBelow}} 条新消息</button></div>
      <div v-if="room.listing.status!=='OFFLINE'&&!room.blocked">
        <p v-if="storageIssue" role="alert">{{storageIssue}}</p>
        <small v-else-if="failed">未确认送达 · 本机保存 24 小时，重试会核对是否已发送。</small>
        <small v-if="sendingMessage" class="sending-state" role="status">正在发送，确认后会显示在消息列表中…</small>
        <p class="risk" v-if="risk(draft)">请勿分享验证码或提前转账。</p>
        <div v-if="shareMap" class="xy-callout">
          <CampusMap :selected="place" @choose="place=$event"/>
          <p>仅发送选定的公共地点，请勿分享私人地址。</p>
          <button class="publish" :data-reason="!pointOf(place)?'请先在地图上选择交接点':undefined" :disabled="busy||!pointOf(place)" @click="send({place,clientId:newId()})">发送位置卡片</button>
        </div>
        <div class="quick"><button @click="shareMap=!shareMap">{{shareMap?'收起地图':'发位置'}}</button><QuickReplies :busy="busy" @insert="quick"/><button v-for="q in (room.guest.id===me?['还在吗？','可以便宜点吗？','今天能交易吗？','方便在哪里见面？','我到了']:['还在的。','可以当面验货。','什么时候方便？','我到了'])" :key="q" :disabled="busy" @click="quick(q)">{{q}}</button></div>
        <button v-if="quote" class="quote" @click="quote=undefined">取消引用 × · {{room.messages.find(m=>m.id===quote)?.body.slice(0,40)}}</button>
        <small class="typing-note" role="status">{{peerTyping?'对方正在输入…':''}}</small>
        <form class="composer" @submit.prevent="send()">
          <label>图片<input type="file" :disabled="busy" @change="upload" accept="image/jpeg,image/png,image/webp"></label>
          <input ref="composer" @input="typingInput" @blur="stopTyping" aria-label="聊天内容" v-model="draft" placeholder="输入消息…" maxlength="600" :disabled="busy">
          <button class="publish" :data-reason="!busy?'请输入消息或选择照片':undefined" :disabled="busy||(!draft.trim()&&!attachment)" :aria-busy="sendingMessage"><span class="submit-text">{{failed?'重试发送':'发送'}}</span></button>
        </form>
        <button v-if="attachment" class="danger" @click="attachment=''"><img :src="attachment" width="50" alt="待发送"> 移除</button>
        <form class="composer" v-if="room.listing.deal!=='不议价'&&room.guest.id===me&&room.listing.status==='AVAILABLE'&&['SALE','GRAD'].includes(room.listing.zone)" @submit.prevent="send({offer:price})">
          <input required aria-label="我的报价" inputmode="decimal" placeholder="输入期望成交价（元）" v-model="price">
          <button :disabled="busy">发送报价</button>
        </form>
      </div>
    </template>
    <p v-if="error" role="alert">{{error}}</p>
  </section>
</template>
<style scoped>
.bubble mark{border-radius:3px;color:#382800;background:#ffdb43}
.unread-start{display:flex;gap:12px;align-items:center;color:var(--mute);margin:12px auto;font-size:12px}
.unread-start::before,.unread-start::after{content:'';height:1px;background:var(--line);flex:1}
.log .continued .speech .portrait{visibility:hidden}
.log .continued .speech .bubble{border-radius:15px}
.log .jump-unread{display:block;margin:0 auto 8px;background:var(--wash);border-radius:24px;padding:6px 14px}
.log .speech .bubble{overflow-wrap:anywhere;min-width:0;line-height:1.58}
.log .time-separator{font-variant-numeric:tabular-nums;letter-spacing:.04em}
.log .speech .bubble.agreed{box-shadow:inset 0 0 0 2px #d49e28;background:var(--wash);color:var(--ink)}
.bubble.agreed strong::before{content:'✓ '}
.log .speech .bubble.revoked{font-size:.86em;color:var(--mute);background:var(--dim);padding-block:6px}

@media(prefers-reduced-motion:no-preference){
 .bubble.arriving{animation:arrive .24s ease-out}
 .self .arriving{--side:9px}
 .delivery-state{transition:color .24s}
 .sending-state{animation:pending .7s infinite alternate}
 @keyframes pending{to{opacity:.58}}
 @keyframes arrive{from{translate:var(--side,-9px) 4px;opacity:.3}}
}
.self .delivery-state.read{color:var(--accent);font-weight:650}
.self .delivery-state.read::before{content:'✓ ';font-weight:750}
.bubble{-webkit-touch-callout:none}.copy-body{user-select:text;white-space:pre-wrap}
.inbox .day-line{display:flex;align-items:center;justify-content:center;gap:12px;margin:16px auto;color:var(--mute)}
.day-line::before,.day-line::after{content:"";width:24%;height:1px;background:var(--line)}
.inbox{max-width:750px;margin:15px auto;background:white;border:1px solid #e9e9e9;border-radius:24px;padding:24px;overflow-wrap:anywhere}
.headline,.thread,.composer{display:flex;align-items:center;justify-content:space-between;gap:12px}
.headline{margin-bottom:18px}.headline button,.composer button,.composer label{flex:none}
article,.thread{border-top:1px solid #ebebeb;padding:18px 0;text-align:left;width:100%}
.thread span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
small{display:block;font-size:12px;color:#6d6d6d;margin:7px 0}
p{color:#454545;line-height:1.7}
.subject{background:#f1f1f1;border-radius:14px;padding:12px;width:100%;font-weight:650;font-size:14px}
.log{height:clamp(210px,43dvh,540px);overflow:auto;overscroll-behavior:contain;padding:12px 0;overflow-anchor:none}
.self{text-align:right}
.bubble{display:inline-block;background:#f2f2f2;border-radius:4px 16px 16px;padding:12px 15px;max-width:90%;text-align:left;white-space:pre-wrap}
.self .bubble{background:#ececec;border-radius:16px 4px 16px 16px}
.bubble img{max-width:100%;max-height:230px;display:block}
.bubble .pair{margin-top:10px;gap:6px}.bubble .pair button{padding:0 6px;font-size:14px}
.composer{margin-top:10px}.composer input{background:#f6f6f6;border-radius:10px;padding:12px;height:44px}
.composer label{margin:0;cursor:pointer;position:relative;overflow:hidden}
.composer label input{opacity:0;position:absolute;inset:0}
@media(max-width:620px){.inbox{padding:14px;margin-top:4px}.composer .publish{padding:0 10px}.composer{gap:7px}.composer input{font-size:16px}}
.headline,.quick,.msg-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.msg-actions{padding:0 41px;font-size:12px;color:var(--mute)}
.self .msg-actions{justify-content:flex-end}
.msg-actions button{padding:6px}
.quick{margin-top:10px;gap:5px}
.quick button,.quote{background:var(--dim);font-size:12px;padding:8px;border-radius:10px}
.bubble .reply-link{display:block;text-align:left;white-space:pre-wrap;font:inherit;color:inherit;padding:3px;background:none;min-height:28px;overflow-wrap:anywhere}
.bubble .reply-link:hover{text-decoration:underline}
blockquote{margin:0 0 6px;border-left:3px solid currentColor;padding:4px 8px;max-height:4.9em;overflow:auto;font-size:13px}
.inbox .subject{position:sticky;top:0;z-index:2;display:flex;gap:10px;align-items:center;padding:10px 12px;text-align:left;background:var(--wash);border-radius:14px;width:100%;height:auto;opacity:1}
.subject img{width:48px;height:48px;object-fit:cover;border-radius:10px}
.subject span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}
.subject small{flex-shrink:0}
.subject b{display:block;font-size:14px;color:var(--price)}
.inbox .quick{flex-wrap:nowrap;overflow:auto;scrollbar-width:none}
.quick button{flex:none}
.log{overscroll-behavior:contain}
@media(max-width:660px){.headline{font-size:13px}.log{height:clamp(185px,36dvh,400px)}.inbox{padding:12px}}
.place-card{display:grid;gap:5px;padding:12px;background:#fff4bf;color:#392e16;border-radius:10px;overflow-wrap:anywhere}
.search-chat input{padding:7px;border:1px solid var(--line);color:var(--ink);background:var(--paper);min-width:0;max-width:100%}
</style>
