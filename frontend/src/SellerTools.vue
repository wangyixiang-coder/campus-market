<script setup lang="ts">
import {notifySuccess} from './feedback'
import {computed,ref,watch} from 'vue'
import {play,quiet} from './motion'
import {api} from './api'
import {amount,statuses,type Item,type Results} from './listings'
const emit=defineEmits<{changed:[]}>()
const modal=ref<HTMLDialogElement>(),report=ref(false),busy=ref(false),confirm=ref(false)
const actions={offline:'下架',relist:'重新上架',price:'统一调价',confirm:'确认在售'}
const action=ref<keyof typeof actions>('offline')
const selected=ref<string[]>([]),price=ref(''),items=ref<Item[]>([]),status=ref(''),errors=ref<string[]>([])
watch(selected,(next,prev)=>{
 if(quiet()||!modal.value?.open)return
 const before=new Set(prev),after=new Set(next)
 let i=0
 for(const input of modal.value.querySelectorAll<HTMLInputElement>('.batch-rows input')){
   if(before.has(input.value)===after.has(input.value))continue
   play(input,'batch-tick',[{scale:.78},{scale:1.23},{scale:1}],230,Math.min(180,i++*24))
 }
 const total=modal.value.querySelector('.submit-text')
 if(total)play(total,'batch-count',[{translate:'0 4px',opacity:.6},{translate:'0 0',opacity:1}],205)
},{flush:'post'})
type Metric={id:string;title:string;viewCount:number;favoriteCount:number;chats:number;bookings:number}
const metrics=ref<Metric[]>([])
const eligible=computed(()=>items.value.filter(i=>action.value==='relist'?i.status==='OFFLINE'&&!i.moderated:
  i.status==='AVAILABLE'&&(action.value==='offline'||(action.value==='price'?Number(i.price)>0:['SALE','GRAD'].includes(i.zone)))))
const totals=computed(()=>metrics.value.reduce((s,r)=>({id:'',title:'全部发布',viewCount:s.viewCount+r.viewCount,
 favoriteCount:s.favoriteCount+r.favoriteCount,chats:s.chats+r.chats,bookings:s.bookings+r.bookings}),
 {id:'',title:'全部发布',viewCount:0,favoriteCount:0,chats:0,bookings:0}))
async function load(){
 if(report.value){metrics.value=await api<Metric[]>('listings/metrics');return}
 const rows:Item[]=[]
 for(let page=1;;page++){
  const r=await api<Results>('listings/mine?page='+page)
  rows.push(...r.items)
  if(page*r.pageSize>=r.total||!r.items.length)break
 }
 items.value=rows
}
async function show(stats:boolean){
 report.value=stats;busy.value=true;confirm.value=false
 items.value=[];selected.value=[];errors.value=[];metrics.value=[];status.value=''
 modal.value?.showModal()
 try{await load()}catch(e){errors.value=[(e as Error).message]}finally{busy.value=false}
}
async function apply(){
 if(!selected.value.length||busy.value)return
 if(!confirm.value){confirm.value=true;return}
 busy.value=true;errors.value=[];status.value=''
 const act=action.value
 let success=0
 try{
  for(const row of eligible.value.filter(r=>selected.value.includes(r.id))){
   const base='listings/'+row.id
   try{
    if(act==='price')await api(base,'PATCH',{price:price.value})
    else await api(act==='confirm'?'plus/confirm/'+row.id:base+'/'+act,'POST',{})
    success++
   }catch(e){errors.value.push(row.title+' · '+(e as Error).message)}
  }
  if(errors.value.length)status.value='已'+actions[act]+' '+success+' 件，失败 '+errors.value.length+' 件'
  else notifySuccess('已'+actions[act]+' '+success+' 件')
  selected.value=[];confirm.value=false
  emit('changed')
  await load()
 }catch(e){errors.value.push((e as Error).message)}finally{busy.value=false}
}
</script>
<template>
 <button @click="show(false)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zm10 3 2 2 5-5"/></svg>批量管理</button>
 <button @click="show(true)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4v16h17M9 15v-4m5 4V5m5 10V9"/></svg>曝光分析</button>
 <dialog v-sheet ref="modal" class="xy-popup seller-tools" aria-label="卖家工具" @cancel="busy&&$event.preventDefault()">
  <div class="xy-line"><h3>{{report?'曝光与转化':'批量管理'}}</h3><button style="margin-left:auto" :disabled="busy" @click="modal?.close()">关闭</button></div>
  <p v-if="busy" role="status">正在处理…</p>
  <p v-if="status" role="status">{{status}}</p>
  <p v-for="(e,i) in errors" :key="i" role="alert">{{e}}</p>
  <template v-if="report">
    <small>浏览按每日独立访客统计，收藏为当前人数，咨询为发过消息的买家数，预约含已取消的记录。转化率按各项次数除以浏览量计算。</small>
    <div v-for="r in [totals,...metrics]" :key="r.id" class="metric">
     <h4>{{r.title}}</h4>
     <div class="metric-row">
      <span>浏览<b>{{r.viewCount}}</b></span>
      <span v-for="(n,label) in {'收藏':r.favoriteCount,'咨询':r.chats,'预约':r.bookings}" :key="label">{{label}}<b>{{n}}</b><small>{{r.viewCount?(n/r.viewCount*100).toFixed(1)+'%':'—'}}</small></span>
     </div>
    </div>
  </template>
  <form v-else @submit.prevent="apply">
   <div class="xy-line">
    <button type="button" v-for="(label,k) in actions" :key="k" :disabled="busy" :aria-pressed="action===k" @click="action=k;selected=[];confirm=false;status=''">{{label}}</button>
   </div>
   <label v-if="action==='price'">统一新价格（元）<input :disabled="busy||confirm" v-model="price" required inputmode="decimal" pattern="(0|[1-9][0-9]{0,7})([.][0-9]{1,2})?"></label>
   <small v-if="action==='offline'">下架将取消对应的待处理预约。</small>
   <p v-if="!busy&&!eligible.length">没有可{{actions[action]}}的商品</p>
   <button v-if="eligible.length" type="button" class="clean" :data-reason="confirm?'请先返回选择，再调整商品':undefined" :disabled="busy||confirm" @click="selected=selected.length===eligible.length?[]:eligible.map(i=>i.id)">{{selected.length===eligible.length?'取消全选':'全选'}}</button>
   <div class="batch-rows">
    <label :class="{picked:selected.includes(i.id)}" v-for="i in eligible" :key="i.id" v-show="!confirm||selected.includes(i.id)">
     <input :disabled="busy||confirm" type="checkbox" v-model="selected" :value="i.id">
     {{i.title}} · {{statuses[i.status]}} · {{amount(i)}}
    </label>
   </div>
   <div class="xy-line">
    <button v-if="confirm" :disabled="busy" type="button" @click="confirm=false">返回选择</button>
    <button :class="action==='offline'&&confirm?'danger':'publish'" :aria-busy="busy&&confirm" :data-reason="!selected.length?'请先选择商品':!busy?'请填写大于零的新价格':undefined" :disabled="busy||!selected.length||action==='price'&&!(Number(price)>0)"><span class="submit-text">{{confirm?'确认':'核对'}}{{actions[action]}} {{selected.length}} 件 {{action==='price'&&price?'至 ¥'+price:''}}</span></button>
   </div>
  </form>
 </dialog>
</template>
<style scoped>
.metric{border-top:1px solid var(--line);margin-top:12px}
.metric-row{display:grid;grid-template-columns:repeat(4,1fr);text-align:center}
.metric-row b{display:block;font-size:20px;margin-top:4px}
.batch-rows{max-height:39dvh;overflow:auto}
.batch-rows label{display:flex;align-items:center;gap:8px;padding:12px 0;border-top:1px solid var(--line)}
.batch-rows label.picked{background:var(--wash)}
.batch-rows label{border-radius:8px;padding-inline:6px}
.batch-rows input{accent-color:var(--accent)}
@media(prefers-reduced-motion:no-preference){.batch-rows label{transition:background-color .2s}}
.batch-rows input{width:20px;height:20px;flex:none}
</style>
