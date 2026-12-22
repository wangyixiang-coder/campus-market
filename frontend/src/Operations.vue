<script setup lang="ts">
import {notifySuccess} from './feedback'
import {computed,ref,watch} from 'vue'
import {api,ApiError} from './api'
import {categories} from './listings'
const props=defineProps<{revision:number}>()
const emit=defineEmits<{expired:[];refresh:[]}>()
type Person={id:string;displayName:string}
type School=Person & {school:string;email:string;campus:string}
type Case={id:string;listing:{title:string};buyer:Person;seller:Person;buyerConfirmed:boolean;sellerConfirmed:boolean;agreedPrice:string;raisedBy:string;dispute:string;evidence?:{photo:string}}
const metrics={listings:'发布',users:'注册',trades:'成交',searches:'搜索'}
type Trend=Record<keyof typeof metrics,number>&{day:string}
const data=ref<{schools:School[];disputes:Case[];byCategory:{category:keyof typeof categories;_count:number}[];completed:number;trend:Trend[]}>()
const metric=ref<keyof typeof metrics>('listings')
const max=computed(()=>Math.max(1,...(data.value?.trend.map(r=>r[metric.value])??[])))
const total=computed(()=>data.value?.byCategory.reduce((n,c)=>n+c._count,0)??0)
const error=ref(''),issue=ref(''),saving=ref(false),note=ref(''),target=ref<School|Case>(),dialog=ref<HTMLDialogElement>(),result=ref('')
function failure(e:unknown){if(e instanceof ApiError&&e.status===401)emit('expired');return (e as Error).message}
watch(()=>props.revision,async rev=>{
  if(!rev)return
  try{
    const d=await api<typeof data.value>('admin/operations')
    if(rev===props.revision){data.value=d;error.value=''}
  }catch(e){error.value=failure(e)}
},{immediate:true})
function open(row:School|Case){
  target.value=row;issue.value=note.value=result.value=''
  dialog.value?.showModal()
}
async function save(){
  const row=target.value
  if(!row||saving.value||!result.value)return
  saving.value=true
  try{
    if('school' in row)await api('admin/verify/'+row.id,'POST',{approve:result.value==='yes',school:row.school,campus:row.campus,note:note.value})
    else await api('admin/disputes/'+row.id,'POST',{cancel:result.value!=='resume',noShow:['buyer','seller'].includes(result.value)?result.value:undefined,note:note.value})
    dialog.value?.close();notifySuccess('处理结果已保存');emit('refresh')
  }catch(e){issue.value=failure(e)}finally{saving.value=false}
}
</script>
<template>
<p v-if="error" role="alert">{{error}}</p>
<section class="operations" v-if="data">
  <div class="charts">
    <div><div class="chart-title"><b>近七日趋势</b><select v-model="metric" aria-label="统计指标"><option v-for="(v,k) in metrics" :key="k" :value="k">{{v}}</option></select></div>
      <div class="bars"><div v-for="d in data.trend" :key="d.day"><b>{{d[metric]}}</b><span :style="{height:d[metric]/max*98+'px'}"/>{{d.day}}</div></div>
    </div>
    <div><div class="chart-title"><b>在售分类</b>累计成交 {{data.completed}} 笔</div>
      <div class="barline" v-for="c in data.byCategory" :key="c.category">{{categories[c.category]}}<meter min="0" :max="total" :value="c._count"/>{{c._count}}</div>
      <p v-if="!total">暂无在售商品</p>
    </div>
  </div>
  <details :open="!!data.schools.length"><summary>校园认证 · {{data.schools.length}} 待审</summary>
    <div v-for="s in data.schools" :key="s.id" class="task"><span>{{s.displayName}} · {{s.school}} · {{s.campus}}<br>{{s.email}}</span><button class="publish" @click="open(s)">核验</button></div>
  </details>
  <details :open="!!data.disputes.length"><summary>交易申诉 · {{data.disputes.length}} 待处理</summary>
    <div v-for="d in data.disputes" :key="d.id" class="task"><span>{{d.listing.title}} · ¥{{d.agreedPrice}}<br>{{d.raisedBy===d.buyer.id?'买家':d.raisedBy===d.seller.id?'卖家':'配送员'}}提出申诉 · {{d.dispute}}<img v-if="d.evidence" :src="d.evidence.photo" alt="申诉凭证" style="display:block;max-width:100%;max-height:320px;object-fit:contain"></span><button class="publish" @click="open(d)">处理申诉</button></div>
  </details>
  <dialog v-sheet ref="dialog" @cancel="saving&&$event.preventDefault()">
    <form v-if="target" class="listing-form" @submit.prevent="save">
      <template v-if="'school' in target">
        <h2>核验校园身份</h2><p>请当面核对校园证件、登录邮箱及校区。请勿记录证件号码。</p>
        <p>{{target.displayName}} · {{target.school}} · {{target.campus}} · {{target.email}}</p>
        <label>审核结论<select required v-model="result"><option value="">请选择</option><option value="yes">核验通过</option><option value="no">退回申请</option></select></label>
      </template>
      <template v-else>
        <h2>处理申诉</h2><p>{{target.listing.title}} · ¥{{target.agreedPrice}}</p>
        <p>买家 {{target.buyer.displayName}} · {{target.buyerConfirmed?'已确认':'未确认'}}<br>卖家 {{target.seller.displayName}} · {{target.sellerConfirmed?'已确认':'未确认'}}</p>
        <p>{{target.dispute}}</p><label>处理方式<select required v-model="result"><option value="">核实后请选择</option><option value="resume">恢复交接</option><option value="cancel">取消预约并重新上架</option><option value="buyer">已核实买家爽约，取消预约</option><option value="seller">已核实卖家爽约，取消预约</option></select></label>
      </template>
      <label>处理说明<textarea v-model.trim="note" :maxlength="'school' in target?200:500" required/></label>
      <p v-if="issue" role="alert">{{issue}}</p>
      <div class="pair"><button type="button" :disabled="saving" @click="dialog?.close()">返回</button><button class="publish" :disabled="saving">提交结论</button></div>
    </form>
  </dialog>
</section>
</template>
<style scoped>
.operations{margin:18px 0 24px}.charts{grid-template-columns:1.25fr 1fr;gap:12px;display:grid}.charts>div,details{background:#fff;border:1px solid #e8e8e8;border-radius:18px;min-width:0;padding:18px}.chart-title,.task,.bars,.bars>div,.barline{justify-content:space-between;align-items:center;gap:8px;display:flex}.chart-title{min-height:38px;margin-bottom:13px;font-size:14px}.chart-title b{font-size:17px}.chart-title select{padding:6px 10px}.bars{font-variant-numeric:tabular-nums;align-items:end;gap:2px;height:148px;font-size:12px}.bars>div{color:#6b6b6b;flex-direction:column;flex:1}.bars span{background:#b0b0b0;border-radius:7px 7px 2px 2px;width:70%;min-height:2px}.bars>div:last-child span{background:#4b4b4b}.barline{min-height:24px;font-size:13px}meter{accent-color:#656565;flex:1;min-width:0}details{margin-top:12px}summary{cursor:pointer;font-weight:600}.task{padding-top:14px;font-size:14px;line-height:1.7}.task button{flex:none}p,.pair{margin-top:12px;line-height:1.65}@media (width<=730px){.charts{grid-template-columns:1fr}.charts>div,details{padding:13px}.bars{font-size:11px}}
</style>