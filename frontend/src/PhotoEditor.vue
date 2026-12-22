<script setup lang="ts">
import {onMounted,ref} from 'vue'
import {play,quiet} from './motion'
import {photo} from './listings'
const props=defineProps<{src:string}>()
const emit=defineEmits<{close:[],save:[data:string]}>()
const modal=ref<HTMLDialogElement>(),canvas=ref<HTMLCanvasElement>()
const ready=ref(false),busy=ref(false),error=ref(''),steps=ref(0)
const mode=ref<'涂抹'|'打码'|'裁剪'>('打码'),size=ref(8),color=ref('#ffcc22')
const history:ImageData[]=[]
type Point={x:number,y:number}
let start:Point|undefined,last:Point|undefined,original:ImageData|undefined
const ctx=()=>canvas.value!.getContext('2d',{willReadFrequently:true})!
function snapshot(){return ctx().getImageData(0,0,canvas.value!.width,canvas.value!.height)}
function remember(data:ImageData){
  if(history.length>=8)history.shift()
  history.push(data)
  steps.value=history.length
}
function restore(data:ImageData){
  const c=canvas.value!
  c.width=data.width;c.height=data.height
  ctx().putImageData(data,0,0)
}
function undo(){
  const data=history.pop()
  if(data){
    canvas.value!.getAnimations().filter(a=>a.id==='photo-turn').forEach(a=>a.cancel())
    restore(data)
  }
  steps.value=history.length
}
function rotate(){
  if(start)return
  const c=canvas.value!,before=c.offsetWidth
  remember(snapshot())
  const copy=document.createElement('canvas')
  copy.width=c.width;copy.height=c.height
  copy.getContext('2d')!.drawImage(c,0,0)
  c.width=copy.height;c.height=copy.width
  const brush=ctx()
  brush.save();brush.translate(c.width,0);brush.rotate(Math.PI/2);brush.drawImage(copy,0,0);brush.restore()
  if(!quiet())play(c,'photo-turn',[{transform:`rotate(-90deg) scale(${Math.min(1,before/Math.max(1,c.offsetHeight))})`},{transform:'none'}],245)
}
function pos(e:PointerEvent){
  const c=canvas.value!,r=c.getBoundingClientRect()
  return {x:Math.round(c.width*Math.min(1,Math.max(0,(e.clientX-r.left)/r.width))),
    y:Math.round(c.height*Math.min(1,Math.max(0,(e.clientY-r.top)/r.height)))}
}
function down(e:PointerEvent){
  if(!ready.value||busy.value||start||!e.isPrimary)return
  for(const a of canvas.value!.getAnimations())if(a.id==='photo-turn')a.finish()
  error.value=''
  canvas.value!.setPointerCapture(e.pointerId)
  start=last=pos(e)
  original=snapshot()
  draw(e)
}
function draw(e:PointerEvent){
  if(!start||!last||!original||!e.isPrimary)return
  const b=ctx(),p=pos(e),w=original.width,h=original.height
  const width=Math.max(2,Math.min(w,h)*size.value/100)
  if(mode.value==='裁剪'){
    b.putImageData(original,0,0)
    b.fillStyle='#0007'
    b.beginPath();b.rect(0,0,w,h);b.rect(start.x,start.y,p.x-start.x,p.y-start.y);b.fill('evenodd')
    b.strokeStyle='#ffdc43';b.lineWidth=3
    b.strokeRect(start.x,start.y,p.x-start.x,p.y-start.y)
  }else{
    // Redaction replaces the pixels with opaque ink, including between pointer events.
    b.lineWidth=width;b.lineCap='round'
    b.strokeStyle=mode.value==='打码'?'#171717':color.value
    b.beginPath();b.moveTo(last.x,last.y);b.lineTo(p.x+.01,p.y+.01);b.stroke()
  }
  last=p
}
function end(e:PointerEvent,cancel=false){
  if(!start||!original||!e.isPrimary)return
  const p=pos(e),prev=original
  const w=Math.abs(start.x-p.x),h=Math.abs(start.y-p.y)
  if(cancel)restore(prev)
  else if(mode.value==='裁剪'){
    restore(prev)
    if(w<30||h<30)error.value='拖动选取更大的区域'
    else{
      remember(prev)
      restore(ctx().getImageData(Math.min(start.x,p.x),Math.min(start.y,p.y),w,h))
    }
  }else{draw(e);remember(prev)}
  start=last=original=undefined
}
async function save(){
  busy.value=true
  try{
    const blob=await new Promise<Blob|null>(resolve=>canvas.value!.toBlob(resolve,'image/png'))
    if(!blob)throw Error('无法生成图片，请重试')
    emit('save',await photo(new File([blob],'edit.png',{type:'image/png'})))
  }catch(e){error.value=(e as Error).message}finally{busy.value=false}
}
onMounted(async()=>{
  modal.value?.showModal()
  const img=new Image()
  img.src=props.src
  try{
    await img.decode()
    if(!canvas.value)return
    canvas.value.width=img.naturalWidth;canvas.value.height=img.naturalHeight
    ctx().drawImage(img,0,0);ready.value=true
  }catch{error.value='照片加载失败，请重新选图'}
})
</script>
<template>
<dialog class="photo-edit" aria-label="编辑照片" ref="modal" @cancel.prevent="emit('close')">
  <h3>编辑照片</h3>
  <div class="xy-line">
    <button type="button" v-for="t in (['裁剪','涂抹','打码'] as const)" :key="t" :aria-pressed="mode===t" @click="mode=t">{{t}}</button>
    <button type="button" :data-reason="!ready?'请等待照片载入':undefined" :disabled="!ready||busy" @click="rotate">右转 90°</button>
    <button type="button" :data-reason="!steps?'没有可撤销的修改':undefined" :disabled="!steps||busy" @click="undo">撤销</button>
  </div>
  <p>{{mode==='裁剪'?'在图上拖出要保留的区域，松手裁剪。':mode==='打码'?'用不透明黑笔盖住姓名、学号等隐私。':'拖动手指或鼠标标注细节。'}}</p>
  <canvas ref="canvas" @pointerdown="down" @pointermove="draw" @pointerup="end" @pointercancel="end($event,true)"/>
  <div class="xy-line" v-if="mode!=='裁剪'">笔宽<input v-model.number="size" aria-label="笔宽" type="range" min="1" max="22"><input v-if="mode==='涂抹'" aria-label="笔色" type="color" v-model="color"></div>
  <p role="alert" v-if="error">{{error}}</p>
  <div class="xy-line"><button type="button" :disabled="busy" @click="emit('close')">取消</button>
    <button type="button" class="publish" :data-reason="!ready?'请等待照片载入':!steps?'请先编辑照片':undefined" :disabled="busy||!ready||!steps" @click="save">应用到照片</button></div>
</dialog>
</template>
<style scoped>
.photo-edit{width:min(94vw,560px);margin:auto;border:none;border-radius:22px;padding:18px;background:var(--paper);color:var(--ink);max-height:92dvh}
canvas{display:block;touch-action:none;margin:10px auto;max-width:100%;max-height:45dvh;cursor:crosshair}
input[type=range]{width:50%} input[type=color]{padding:2px;width:46px}
</style>
