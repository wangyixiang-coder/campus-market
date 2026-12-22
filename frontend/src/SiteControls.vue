<script setup lang="ts">
import {notifySuccess} from './feedback'
import {onMounted,ref} from 'vue'
import {categories} from './listings'
import {api} from './api'
type Settings={entries:string[];slides:string[];slideCount:number;activity:string;announcement:string;version:string;maintenance:boolean;reason:string;recovery:string|null}
type Metrics={searches:number;misses:number;total:number;sold:number;hours:number|null;top:{category:keyof typeof categories;_count:number;_sum:{viewCount:number}}[]}
const sections:Record<string,string>={'':'全部闲置',suggest:'为你推荐',books:'教材专区',WANTED:'求购专区',history:'浏览记录',GRAD:'毕业季',GIFT:'免费赠送',FOUND:'失物招领',SWAP:'以物换物',RENT:'校园租赁'}
const s=ref<Settings>(),m=ref<Metrics>(),items=ref<{id:string;title:string}[]>([])
const hint=ref(''),busy=ref(false),recovery=ref(''),pick=ref('')
const rate=(n:number,d:number)=>d?(100*n/d).toFixed(1)+'%':'暂无'
onMounted(async()=>{
  try{
    const r=await api<{settings:Settings;choices:typeof items.value}>('admin/desk/settings')
    items.value=r.choices
    s.value=r.settings
    s.value.entries=[...new Set([...s.value.entries,...Object.keys(sections)])]
    if(s.value.recovery){
      const d=new Date(s.value.recovery)
      recovery.value=new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,16)
    }
    m.value=await api('admin/desk/metrics')
  }catch(e){hint.value=(e as Error).message}
})
async function save(){
  if(!s.value||busy.value)return
  busy.value=true;hint.value=''
  try{
    await api('admin/desk/settings','POST',{...s.value,recovery:s.value.maintenance?new Date(recovery.value).toISOString():null})
    notifySuccess('设置已保存，刷新首页即可查看。')
    window.dispatchEvent(new Event('site-change'))
  }catch(e){hint.value=(e as Error).message}finally{busy.value=false}
}
function move(list:string[],i:number){if(i>0)list.splice(i-1,0,...list.splice(i,1))}
</script>
<template>
<section class="site-controls">
  <div v-if="m" class="xy-callout">
    <b>集市表现</b>
    <p>搜索无结果率 {{rate(m.misses,m.searches)}} · {{m.misses||0}} / {{m.searches||0}} 次提交</p>
    <p>成交率 {{rate(m.sold,m.total)}} · {{m.sold}} / {{m.total}} 件 · 平均售出耗时 {{m.hours===null?'暂无':m.hours.toFixed(1)+' 小时'}}</p>
    <small>搜索从本次升级起统计，含纠错。成交按普通闲置和毕业季累计发布计算，耗时从发布算至完成。</small>
    <h4>热门分类 · 按累计浏览排序</h4>
    <div v-for="g in m.top" :key="g.category">{{categories[g.category]}} · {{g._sum.viewCount}} 次浏览 · {{g._count}} 件</div>
  </div>
  <form v-if="s" class="listing-form" @submit.prevent="save">
    <h3>首页与活动</h3>
    <label>活动文案<input v-model.trim="s.activity" maxlength="150" placeholder="留空隐藏活动条"></label>
    <label>轮播张数（0 关闭，最多 6）<input required type="number" min="0" max="6" v-model.number="s.slideCount"></label>
    <label>校园热榜优先展示，空位按热度补齐<select v-model="pick"><option value="">选择商品</option><option v-for="i in items" :key="i.id" :value="i.id">{{i.title}}</option></select></label>
    <button type="button" :data-reason="s.slides.length>=6?'最多展示 6 件商品':!pick?'请先选择商品':'这件商品已在轮播中'" :disabled="!pick||s.slides.includes(pick)||s.slides.length>=6" @click="s.slides.push(pick);pick=''">加入轮播</button>
    <div v-for="(id,i) in s.slides" :key="id" class="xy-line">{{items.find(v=>v.id===id)?.title||'商品已失效'}}<button type="button" data-reason="已经排在首位" :disabled="!i" @click="move(s.slides,i)">上移</button><button type="button" class="danger" @click="s.slides.splice(i,1)">移除</button></div>
    <b>入口顺序 · 前 5 个常显</b>
    <div class="xy-line"><button v-for="(k,i) in s.entries" :key="k" type="button" data-reason="已经排在首位" :disabled="!i" @click="move(s.entries,i)">{{sections[k]}} {{i?'↑':'首位'}}</button></div>
    <label>公告版本号<input required v-model.trim="s.version" maxlength="32"></label>
    <label>首次进入公告<textarea maxlength="500" v-model.trim="s.announcement" placeholder="换版本号后再次展示，留空隐藏"></textarea></label>
    <label><input type="checkbox" v-model="s.maintenance"> 开启维护 · 仅全权管理员可继续使用</label>
    <template v-if="s.maintenance">
      <label>维护原因<input required v-model.trim="s.reason" maxlength="160"></label>
      <label>预计恢复时间（需手动结束维护）<input type="datetime-local" required v-model="recovery"></label>
    </template>
    <button class="publish" :disabled="busy" :aria-busy="busy"><span class="submit-text">{{s.maintenance?'保存并进入维护':'保存运营设置'}}</span></button>
  </form>
  <p v-if="hint" role="status">{{hint}}</p>
</section>
</template>
<style scoped>.site-controls{max-width:680px;overflow-wrap:anywhere}.site-controls .listing-form{display:grid;gap:12px}.site-controls .xy-line{margin:0}.site-controls input[type=checkbox]{width:auto}</style>