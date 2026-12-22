<script setup lang="ts">
import {watch,ref} from 'vue'
import {api} from './api'
import type {Draft} from './listings'
const props=defineProps<{form:Draft;exclude?:string}>()
const emit=defineEmits<{book:[isbn:string,title:string,publisher:string]}>()
const refPrice=ref(''),note=ref(''),busy=ref(false)
const code=ref(props.form.isbn||'')
watch(()=>props.form.isbn,v=>code.value=v||'')
watch(()=>props.form.category,async cat=>{
  refPrice.value=''
  try{
    const r=await api<{sold:number;soldMedian:number|null;n:number;median:number;low:number;high:number}>('listings/reference?category='+cat+'&exclude='+(props.exclude||''))
    if(cat!==props.form.category)return
    refPrice.value=r.n?'同类在售 '+r.n+' 件 · 标价中位数 ¥'+r.median.toFixed(2)+' · ¥'+r.low+' 至 ¥'+r.high:'暂无同类在售价格'
    refPrice.value+=r.soldMedian!=null?' · '+r.sold+' 笔成交中位价 ¥'+r.soldMedian.toFixed(2):' · 成交不足 5 笔，暂不估价'
  }catch{}
},{immediate:true})
async function lookup(){
  const isbn=code.value.replace(/[-\s]/g,'')
  if(!/^97[89]\d{10}$/.test(isbn)||[...isbn].reduce((n,c,i)=>n+Number(c)*(i%2?3:1),0)%10){
    note.value='请核对 13 位 ISBN 和校验位'
    return
  }
  const current=props.form.title
  busy.value=true
  note.value='正在查书…'
  try{
    const r=await api<{title:string;publisher:string}>('listings/book/'+isbn)
    if(props.form.category!=='TEXTBOOK'||props.form.title!==current)return
    emit('book',isbn,r.title,r.publisher)
    note.value=r.title?'已填入书目，请核对版次和出版社。':'暂未查到书目，已保留 ISBN，请手动填写。'
  }catch{note.value='书目服务暂时不可用，请手动填写。'}
  finally{busy.value=false}
}
function scan(){
  const input=document.createElement('input')
  input.type='file'
  input.accept='image/*'
  input.onchange=async()=>{
    const file=input.files?.[0]
    if(!file)return
    const url=URL.createObjectURL(file)
    busy.value=true
    note.value='正在读取条码…'
    try{
      const {BrowserBarcodeReader}=await import('@zxing/library')
      const reader=new BrowserBarcodeReader()
      const result=await reader.decodeFromImageUrl(url)
      code.value=result.getText()
      await lookup()
    }catch{note.value='未识别条码，请让条码水平铺满画面，或输入 ISBN。'}
    finally{URL.revokeObjectURL(url);busy.value=false}
  }
  input.click()
}
</script>
<template>
<p v-if="['SALE','GRAD'].includes(form.zone)" class="reference">{{refPrice}}</p>
<details v-if="form.category==='TEXTBOOK'" class="book-search">
  <summary>扫描 ISBN 或查书名</summary>
  <label>ISBN<input v-model="code" :disabled="busy" inputmode="numeric" placeholder="13 位书号" maxlength="20"></label>
  <div class="pair">
    <button type="button" :disabled="busy" @click="scan">拍照 / 选条码图</button>
    <button type="button" :disabled="busy" class="publish" @click="lookup">查询书目</button>
  </div>
  <small>本机识别图片，仅凭书号查询公开书目。</small>
  <p role="status">{{note}}</p>
</details>
</template>
<style scoped>
.book-search,.reference{font-size:14px;margin-top:12px;line-height:1.6}
.book-search{padding:12px 14px;border-radius:12px;background:var(--wash)}
summary{cursor:pointer;font-weight:650}
</style>
