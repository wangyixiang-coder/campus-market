<script setup lang="ts">
import {notifySuccess} from './feedback'
import {onMounted,ref} from 'vue'
import {photo} from './listings'
import {api} from './api'
import {lookup,customPoint,campusOf} from './qdu'
const props=defineProps<{admin?:boolean;me:string}>()
type Row={publicPhoto?:boolean;entrance?:string;id:string;userId:string;user?:{displayName:string};body:string;image?:string;place?:string;lng:number;lat:number;reply:string;status:string;createdAt:string}
const rows=ref<Row[]>([]),note=ref(''),busy=ref(false),text=ref(''),shot=ref(''),open=ref('')
const answer=ref(''),status=ref('处理中'),filter=ref('全部')
const path=props.admin?'admin/desk/tickets':'center/tickets'
async function perform(work?:()=>Promise<void>){
 if(busy.value)return
 busy.value=true;note.value=''
 try{if(work)await work();rows.value=await api<Row[]>(path)}
 catch(e){note.value=(e as Error).message}
 finally{busy.value=false}
}
async function upload(e:Event){
 const input=e.target as HTMLInputElement,file=input.files?.[0]
 input.value=''
 if(file)await perform(async()=>{shot.value=await photo(file)})
}
function submit(){return perform(async()=>{
 await api(path,'POST',{body:text.value,image:shot.value||undefined})
 text.value=shot.value='';notifySuccess('已提交，可在下方查看进度')
})}
function resolve(id:string){return perform(async()=>{
 await api(path+'/'+id,'POST',{reply:answer.value,status:status.value})
 open.value='';notifySuccess('处理意见已发送')
})}
const point=(r:Row)=>lookup(customPoint(campusOf(r.place),[r.lng,r.lat])?.full||'')
onMounted(()=>perform())
</script>
<template>
  <section class="support">
    <form v-if="!admin" class="listing-form" @submit.prevent="submit">
      <label>意见反馈<textarea required maxlength="500" v-model.trim="text" rows="4" placeholder="遇到了什么问题？当时点了哪里？"/></label>
      <label>附上截图（选填）<input type="file" @change="upload" :disabled="busy" accept="image/jpeg,image/png,image/webp"></label>
      <small>截图仅自己和有权限的管理员可见，请遮住个人信息。</small>
      <div v-if="shot"><img :src="shot" alt="截图预览"><button type="button" class="danger" @click="shot=''">移除截图</button></div>
      <button class="publish" :data-reason="!text?'请先填写反馈内容':undefined" :disabled="busy||!text">提交反馈</button>
    </form>
    <div class="xy-line"><b>{{admin?'反馈与地图纠错':'我的反馈与纠错'}}</b><button @click="perform()" :disabled="busy">刷新进度</button>
      <select v-if="admin" v-model="filter" aria-label="按处理状态筛选"><option v-for="s in ['全部','待处理','处理中','已解决','已采纳','已退回']" :key="s">{{s}}</option></select>
    </div>
    <p role="status">{{note}}</p>
    <p v-if="!busy&&!rows.length">暂时没有记录</p>
    <div v-for="r in rows.filter(r=>filter==='全部'||r.status===filter)" :key="r.id" class="xy-entry">
      <small>{{new Date(r.createdAt).toLocaleString('zh-CN')}} · {{r.user?.displayName}} {{r.status}}</small>
      <p v-if="r.place">{{r.place}} → <a :href="point(r)" target="_blank" rel="noreferrer">在高德核对选点 ↗</a></p>
      <p>{{r.body}}</p>
      <p v-if="r.entrance">入口说明 · {{r.entrance}}</p>
      <b v-if="r.publicPhoto">采纳将公开实景图，请核对地点并检查人脸、车牌和隐私。</b>
      <a v-if="r.image" :href="r.image" target="_blank" rel="noreferrer"><img :src="r.image+'?size=small'" loading="lazy" alt="反馈截图"></a>
      <p v-if="r.reply">处理意见 · {{r.reply}}</p>
      <template v-if="admin&&r.userId!==me&&['待处理','处理中'].includes(r.status)">
        <button v-if="open!==r.id" @click="open=r.id;answer=r.reply;status='处理中'">处理反馈</button>
        <form v-else class="listing-form" @submit.prevent="resolve(r.id)">
          <select v-model="status" aria-label="反馈处理结果"><option>处理中</option><option>{{r.place?'已采纳':'已解决'}}</option><option>已退回</option></select>
          <label>处理意见<textarea v-model.trim="answer" required maxlength="300"/></label>
          <button :data-reason="!answer?'请先填写回复':undefined" :disabled="busy||!answer" class="publish">提交处理意见</button>
        </form>
      </template>
    </div>
  </section>
</template>
<style scoped>
.support{overflow-wrap:anywhere}.support img{display:block;max-width:100%;max-height:170px;margin:10px 0}.support :is(p,button,.xy-line){margin-block:10px}.support a{color:inherit;text-decoration:underline}
</style>
