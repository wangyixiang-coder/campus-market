<script setup lang="ts">
import {onMounted,ref} from 'vue'
import {api} from './api'
import {amount,type Item} from './listings'
const props=defineProps<{id:string;compact?:boolean}>()
const emit=defineEmits<{profile:[value:Info];item:[id:string]}>()
type Info={online?:boolean;studyMajor?:string;studyGrade?:string;breakdown:{completed:number;positive:number;missed:number;violations:number;low:number};honors:string[];credit:number;delivery:{count:number;score:number|null};badge:string;kept:number|null;minutes:number|null;reused:number;noShows:number;completion:number|null;level:string;displayName:string;campus:string;bio:string;school:string|null;avatar:string|null;
  completed:number;positive:number|null;reviews:number;rating:number|null;listings:Item[];
  receivedReviews:{rating:number;content:string|null;createdAt:string}[]}
const info=ref<Info>()
const error=ref('')
onMounted(async()=>{
  try{info.value=await api<Info>('community/people/'+props.id);emit('profile',info.value)}
  catch(e){error.value=(e as Error).message}
})
</script>
<template>
  <p v-if="error" role="alert">{{error}}</p>
  <p v-else-if="!info">读取主页中…</p>
  <section class="person" v-else>
    <div class="identity">
      <img v-if="info.avatar" :src="info.avatar" alt="头像" class="portrait">
      <span v-else class="portrait">{{Array.from(info.displayName)[0]}}</span>
      <div><h2>{{info.displayName}}</h2><p>{{info.badge}} · {{info.level}} · {{info.campus}} <b v-if="info.school">✓ {{info.school}}已认证</b></p></div>
    </div>
    <p v-if="info.online!==undefined||info.studyMajor||info.studyGrade">{{[info.online===undefined?'':info.online?'● 在线':'离线',info.studyMajor,info.studyGrade].filter(Boolean).join(' · ')}}</p>
    <p class="bio" v-if="info.bio">{{info.bio}}</p>
    <div class="flags"><span v-for="name in info.honors" :key="name">{{name}}</span></div>
    <div class="scores">
      <div><strong>{{info.credit}}</strong>交易信用分</div>
      <div><strong>{{info.completed}}</strong>已成交</div>
      <div><strong>{{info.rating?.toFixed(1)??'—'}}</strong>评分 · {{info.reviews}} 条</div>
      <div><strong>{{info.positive===null?'—':info.positive+'%'}}</strong>好评率</div>
      <div><strong>{{info.completion==null?'—':info.completion+'%'}}</strong>完成率</div>
      <div><strong>{{info.kept==null?'—':info.kept+'%'}}</strong>守约率</div>
      <div><strong>{{info.minutes==null?'—':info.minutes<1?'&lt;1 分':info.minutes+' 分'}}</strong>平均回复</div>
      <div><strong>{{info.noShows}}</strong>核实爽约</div>
      <div><strong>{{info.reused}}</strong>流转商品</div>
    </div>
    <details class="xy-callout"><summary>{{info.level}} · 信用分怎么计算</summary>
      <p>基础 80 · 成交 +{{info.breakdown.completed}} · 好评 +{{info.breakdown.positive}} · 爽约 −{{info.breakdown.missed}} · 违规 −{{info.breakdown.violations}} · 低分评价 −{{info.breakdown.low}}</p>
      <small>每次成交和 4 星以上评价各加 2 分，两项各封顶 10 分。每次核实爽约扣 10 分，违规扣 8 分，低于 4 星扣 3 分。总分限制在 0 至 100 分。95 分起优秀，85 分起良好，低于 60 分需改善。</small>
    </details>
    <p v-if="info.delivery.count">已配送 {{info.delivery.count}} 单 · 配送信用 {{info.delivery.score??'待积累'}}</p>
    <small>交易信用根据成交、好评、核实爽约和违规记录计算。完成率按已接受并已结束的预约计算，4 星及以上为好评。守约率按成交和本人核实爽约计算。回复时间按对话中每次回应统计。</small>
    <div class="eco">♻ {{info.reused>=10?'循环达人':info.reused?'绿色行动者':'绿色新手'}} · {{info.reused?'已让 '+info.reused+' 件闲置继续使用':'完成第一笔交易，点亮环保成就'}}</div>
    <template v-if="!compact && info.listings.length">
      <h3>最近发布</h3>
      <button class="line" v-for="i in info.listings" :key="i.id" @click="$emit('item',i.id)">{{i.title}}<b>{{amount(i)}}</b></button>
    </template>
    <h3 v-if="info.receivedReviews.length">最近收到的评价</h3>
    <p class="review" v-for="r in info.receivedReviews" :key="r.createdAt">
      <strong>{{'★'.repeat(r.rating)}}</strong> {{r.content}}
    </p>
  </section>
</template>
<style scoped>
.eco{margin:14px 0;background:var(--wash);border-radius:14px;padding:13px;font-weight:600;font-size:14px}
.person{overflow-wrap:anywhere}
.identity,.line{display:flex;gap:14px;align-items:center}
.identity{padding-right:22px}
.identity h2{margin:0 0 5px}
.identity b{color:var(--ink)}
.line{justify-content:space-between;min-height:42px;border-top:1px solid #f0f0f0;text-align:left;width:100%}
.line b{white-space:nowrap;color:var(--ink)}
.scores{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:18px 0 8px}
.scores div{font-size:12px;background:#f5f5f5;border-radius:14px;padding:12px 3px;text-align:center}
.scores strong{font-weight:720;font-size:21px;display:block;margin-bottom:4px}
small{color:var(--ink)}
.review,.bio{padding:12px 0;line-height:1.6;white-space:pre-wrap}
.review strong{color:var(--ink)}
</style>
