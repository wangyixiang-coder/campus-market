<script setup lang="ts">
import {vCapsule} from './motion'
import {notifySuccess} from './feedback'
import Schedule from './Schedule.vue'
import {computed,ref,watch} from 'vue'
import {api,ApiError} from './api'
import {conditions,type Item} from './listings'
import TimeChoice from './TimeChoice.vue'
const props=defineProps<{uid:string;word:string;campus:string}>()
const emit=defineEmits<{booked:[]}>()
const tabs={cart:'购物车',wish:'心愿清单',time:'可约时段'}
const tab=ref<keyof typeof tabs>('cart'),dialog=ref<HTMLDialogElement>()
const busy=ref(false),hint=ref(''),loading=ref(false)
const key=computed(()=>'xyj:cart:'+props.uid)
const ids=ref<string[]>([])
watch(key,k=>{try{ids.value=JSON.parse(localStorage.getItem(k)||'[]')}catch{ids.value=[]}},{immediate:true})
const rows=ref<Item[]>([]),missing=ref<string[]>([])
const groups=computed(()=>{
  const bySeller=new Map<string,Item[]>()
  for(const r of rows.value)bySeller.set(r.seller.id,[...bySeller.get(r.seller.id)??[],r])
  return Array.from(bySeller.values())
})
const times=ref<Record<string,string>>({})
const price=(i:Item)=>i.agreedPrice??i.price
const total=(items:Item[])=>items.reduce((sum,i)=>sum+Math.round(Number(price(i))*100),0)/100
function save(){try{localStorage.setItem(key.value,JSON.stringify(ids.value))}catch{hint.value='本次更改仅在当前页有效'}}
function toggle(id:string){
  if(ids.value.includes(id)){
    ids.value=ids.value.filter(x=>x!==id)
    rows.value=rows.value.filter(x=>x.id!==id)
    missing.value=missing.value.filter(x=>x!==id)
  }else ids.value.push(id)
  save()
  if(!busy.value)notifySuccess(ids.value.includes(id)?'已加入购物车':'已移出购物车')
}
type Wish={id:string;name:string;budget:string;campus:string;condition:keyof typeof conditions|null}
const wishes=ref<Wish[]>([]),name=ref(''),budget=ref(''),place=ref(props.campus),condition=ref<Wish['condition']>(null)
const slots=ref<string[]>([]),day=ref(1),from=ref('17:30'),until=ref('19:30')
async function refresh(){
  if(tab.value==='cart'){
    rows.value=[];missing.value=[]
    for(const id of ids.value){
      try{rows.value.push((await api<{item:Item}>('listings/'+encodeURIComponent(id))).item)}
      catch(e){if(e instanceof ApiError&&e.status===404)missing.value.push(id);else throw e}
    }
  }else if(tab.value==='wish')wishes.value=await api('plus/wishes')
  else slots.value=await api('plus/slots')
}
async function open(k:keyof typeof tabs){
  if(busy.value||loading.value)return
  tab.value=k;hint.value='';name.value=props.word.slice(0,60)
  if(!dialog.value?.open)dialog.value?.showModal()
  loading.value=true
  try{await refresh()}catch(e){hint.value=(e as Error).message}finally{loading.value=false}
}
async function run(path:string,data:object,success:string,after?:()=>void){
  if(busy.value)return
  busy.value=true;hint.value=''
  try{await api(path,'POST',data);after?.();notifySuccess(success);await refresh()}
  catch(e){hint.value=(e as Error).message}
  finally{busy.value=false}
}
function book(group:Item[]){
  const a=group[0]
  const date=new Date(times.value[a.seller.id])
  if(!(+date>Date.now())){hint.value='请选择未来时间';return}
  const scheduledAt=date.toISOString()
  const many=group.length>1
  void run('trade/'+(many?'together':'appointments'),many?{scheduledAt,items:group.map(i=>({id:i.id,price:price(i)}))}:{scheduledAt,listingId:a.id,expectedPrice:price(a)},
    '已向 '+a.seller.displayName+' 提交预约，请在我的交易查看。',()=>{for(const i of group)toggle(i.id);emit('booked')})
}
function storeSlots(next:string[]){
  void run('plus/slots',{slots:next},'时段已更新')
}
defineExpose({toggle,open,ids})
</script>
<template>
<dialog v-sheet ref="dialog" class="pocket" aria-label="交易工具" @cancel="busy&&$event.preventDefault()">
  <button class="close" :disabled="busy" @click="dialog?.close()" aria-label="关闭交易工具">×</button>
  <h2>{{tabs[tab]}}</h2>
  <div class="xy-line slide-options" v-capsule="tab"><button v-for="(v,k) in tabs" :key="k" :disabled="busy||loading" @click="open(k)" :aria-pressed="tab===k">{{v}}</button></div>
  <p role="status" v-if="hint" class="xy-callout">{{hint}}</p>
  <p v-if="loading">正在更新…</p>
  <template v-else-if="tab==='cart'">
    <p>{{ids.length?'按卖家分别提交预约。每组最多 12 件，请核对价格和交接点。':'购物车还是空的。在商品详情里加入想买的好物吧。'}}</p>
    <button class="danger" v-for="id in missing" :key="id" @click="toggle(id)" :disabled="busy">已失效商品 · 移除</button>
    <form v-for="g in groups" :key="g[0].seller.id" class="listing-form xy-callout" @submit.prevent="book(g)">
      <b>{{g[0].seller.displayName}} · {{g.length}} 件 · ¥{{total(g).toFixed(2)}}</b>
      <div v-for="i in g" :key="i.id" class="xy-line">{{i.title}} · ¥{{price(i)}} <button type="button" :disabled="busy" class="danger" @click="toggle(i.id)">移除</button><small>{{i.location}}</small></div>
      <TimeChoice v-model="times[g[0].seller.id]" :slots="g[0].tradeSlots"/>
      <Schedule :time="times[g[0].seller.id]" :locations="g.map(i=>i.location)"/>
      <button :data-reason="g.length>12?'每组最多预约 12 件商品':undefined" :disabled="busy||g.length>12" class="publish">预约这组商品</button>
    </form>
  </template>
  <template v-else-if="tab==='wish'">
    <form class="listing-form" @submit.prevent="run('plus/wishes',{name,budget,condition,campus:place},'已保存，匹配后会收到站内通知')">
      <label>想找什么<input v-model.trim="name" maxlength="60" required placeholder="如 蓝牙耳机"></label>
      <label>最高预算（元）<input type="number" min="0" step=".01" v-model="budget" required></label>
      <label>指定成色<select v-model="condition"><option :value="null">不限</option><option v-for="(v,k) in conditions" :key="k" :value="k">{{v}}</option></select></label>
      <label>卖家校区<input v-model.trim="place" list="qdu-campuses" placeholder="留空不限" maxlength="80"></label>
      <button class="publish" :disabled="busy">添加心愿</button>
    </form>
    <div v-for="w in wishes" :key="w.id" class="xy-line">{{w.name}} · ≤ ¥{{w.budget}} · {{w.campus||'全部校区'}} · {{w.condition?conditions[w.condition]:'不限成色'}}
      <button :disabled="busy" class="danger" @click="run('plus/wishes/'+w.id+'/remove',{},'已移除')">移除</button></div>
  </template>
  <template v-else>
    <p>每周重复，按北京时间。留空时买家可自由选时间。更改会影响待接受的预约。</p>
    <form class="listing-form" @submit.prevent="storeSlots([...slots,day+' '+from+'-'+until])">
      <label>星期<select v-model="day"><option v-for="(v,i) in '日一二三四五六'" :value="i" :key="i">周{{v}}</option></select></label>
      <label>开始<input type="time" required v-model="from"></label><label>结束<input type="time" required v-model="until"></label>
      <button class="publish" :disabled="busy">添加时段</button>
    </form>
    <div v-for="s in slots" :key="s" class="xy-line">周{{'日一二三四五六'[+s[0]]}} {{s.slice(2)}}<button :disabled="busy" class="danger" @click="storeSlots(slots.filter(x=>x!==s))">移除</button></div>
  </template>
</dialog>
</template>
<style scoped>
.pocket{padding:24px;width:min(92vw,520px);overflow-wrap:anywhere}.pocket h2{margin:0 0 12px}.pocket p{font-size:14px;line-height:1.65}.pocket .listing-form{padding:12px 0}.pocket .xy-callout{padding:14px}
</style>