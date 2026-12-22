<script setup lang="ts">
import {ref,watch} from 'vue'
import {api} from './api'
const props=defineProps<{revision:number}>()
const emit=defineEmits<{refresh:[];user:[name:string]}>()
type Topic={id?:string;title:string;body:string;filter:string;enabled:boolean}
type Stats={active:number;done:number;closed:number;terms:{term:string;hits:number}[];campaigns:Topic[];
  flags:{id:string;name:string;missed:number;reported:number;repeated:number}[]}
const stats=ref<Stats>(),note=ref(''),topic=ref<Topic>(),busy=ref(false)
const options={ALL:'全部闲置',LIVING:'生活用品',START:'开学用品',GRAD:'毕业季',SPORTS:'运动户外',TEXTBOOK:'教材书籍'}
watch(()=>props.revision,async n=>{
  if(!n)return
  try{stats.value=await api<Stats>('admin/insights');note.value=''}catch(e){note.value=(e as Error).message}
},{immediate:true})
async function save(){
  if(!topic.value||busy.value)return
  busy.value=true
  try{
    const {id,title,body,filter,enabled}=topic.value
    await api('admin/campaigns','POST',{id,title,body,filter,enabled})
    topic.value=undefined
    emit('refresh')
  }catch(e){note.value=(e as Error).message}finally{busy.value=false}
}
</script>
<template>
<section class="insights" v-if="stats">
  <div class="figures">
    <div>近七日活跃用户 <b>{{stats.active}}</b></div>
    <div>近七日预约成交率 <b>{{stats.closed?Math.round(100*stats.done/stats.closed)+'%':'—'}}</b> <small>{{stats.done}} 笔成交 / {{stats.closed}} 笔结束</small></div>
  </div>
  <p>七日热搜　{{stats.terms.map(s=>s.term+' × '+s.hits).join('　')||'暂无搜索'}}</p>
  <details :open="!!stats.flags.length">
    <summary>异常账号提醒 · {{stats.flags.length}}</summary>
    <p v-if="!stats.flags.length">暂无需核实的账号</p>
    <button class="flag-user" v-for="u in stats.flags" :key="u.id" @click="emit('user',u.name)">{{u.name}} · 近 30 天爽约 {{u.missed}} · 未处理举报 {{u.reported}} · 重复标题 {{u.repeated}} ›</button>
  </details>
  <details><summary>首页专题与校园活动</summary>
    <div class="topics">
      <button v-for="c in stats.campaigns" :key="c.id" @click="topic={...c}">{{c.title}} · {{c.enabled?'展示中':'已隐藏'}}</button>
      <button @click="topic={title:'',body:'',enabled:true,filter:'ALL'}">＋ 新建活动</button>
    </div>
    <form v-if="topic" class="listing-form" @submit.prevent="save">
      <label>活动名称<input v-model="topic.title" maxlength="30" required></label>
      <label>活动说明<textarea v-model="topic.body" maxlength="180" required/></label>
      <label>关联商品<select v-model="topic.filter"><option v-for="(v,k) in options" :key="k" :value="k">{{v}}</option></select></label>
      <label>展示状态<select v-model="topic.enabled"><option :value="true">展示中</option><option :value="false">隐藏</option></select></label>
      <div class="pair"><button type="button" @click="topic=undefined">取消</button><button class="publish" :disabled="busy">保存活动</button></div>
    </form>
  </details>
</section>
<p v-if="note" role="alert">{{note}}</p>
</template>
<style scoped>
.insights{line-height:1.7;font-size:14px;margin-bottom:18px}
.figures{display:flex;gap:10px;flex-wrap:wrap}
.figures>div{padding:14px 18px;flex:auto;border-radius:16px;background:var(--wash)}
.figures b{font-size:23px;margin-inline:6px}
summary,.flag-user,.topics button{cursor:pointer;padding:10px;font-weight:650}
.flag-user,.topics button{background:var(--wash);border-radius:12px}
details{border-top:1px solid var(--line)}
</style>
