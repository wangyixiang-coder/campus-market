<script setup lang="ts">
import {onMounted,ref} from 'vue'
import {api} from './api'
import {notifySuccess} from './feedback'
defineProps<{busy:boolean}>()
defineEmits<{insert:[text:string]}>()
const replies=ref<string[]>([]),draft=ref(''),dialog=ref<HTMLDialogElement>()
const saving=ref(false),error=ref(''),ready=ref(false)
async function sync(save=false){
 if(saving.value)return
 const quickReplies=draft.value.split('\n').map(s=>s.trim()).filter(Boolean)
 saving.value=true
 error.value=''
 try{
   const data=await api<{quickReplies:string[]}>('community/replies',save?'PUT':'GET',save?{quickReplies}:undefined)
   ready.value=true
   replies.value=data.quickReplies
   draft.value=replies.value.join('\n')
   if(save){dialog.value?.close();notifySuccess('常用语已保存')}
 }catch(e){error.value=(e as Error).message}
 finally{saving.value=false}
}
onMounted(()=>sync())
</script>
<template>
 <button type="button" @click="draft=replies.join('\n');dialog?.showModal()">编辑常用语</button>
 <button v-for="q in replies" :key="q" type="button" :disabled="busy" @click="$emit('insert',q)">{{q}}</button>
 <Teleport to="body">
  <dialog ref="dialog" class="xy-popup replies-editor" aria-label="编辑常用语">
   <form class="listing-form" @submit.prevent="sync(true)">
    <label>我的常用语<textarea v-model="draft" rows="8" :disabled="!ready||saving" placeholder="每行一条，留空删除"></textarea></label>
    <small>每行一条，最多 8 条，每条 60 字。点选后填入输入框，由你确认发送。</small>
    <p v-if="error" role="alert">{{error}}</p>
    <div class="xy-line"><button type="button" @click="dialog?.close()">取消</button><button v-if="ready" class="publish" :disabled="saving">保存常用语</button><button v-else type="button" :disabled="saving" @click="sync()">重试</button></div>
   </form>
  </dialog>
 </Teleport>
</template>
<style scoped>.replies-editor{width:min(420px,94vw);padding:18px;color:var(--ink);background:var(--paper);border:0;border-radius:18px}textarea{width:100%;padding:10px;resize:vertical}</style>
