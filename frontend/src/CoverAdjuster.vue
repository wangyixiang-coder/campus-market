<script setup lang="ts">
import {onMounted,ref} from 'vue'
const props=defineProps<{src:string;x:number;y:number}>()
const emit=defineEmits<{close:[];save:[position:{x:number;y:number}]}>()
const modal=ref<HTMLDialogElement>()
const position=ref({x:props.x,y:props.y})
const frame=ref<HTMLElement>()
const photo=ref<HTMLImageElement>()
let pointer:number|undefined,startX=0,startY=0,originX=0,originY=0
const clamp=(value:number)=>Math.max(0,Math.min(100,Math.round(value)))
function start(event:PointerEvent){
  if(!event.isPrimary||event.button!==0)return
  event.preventDefault()
  pointer=event.pointerId;startX=event.clientX;startY=event.clientY
  originX=position.value.x;originY=position.value.y
  frame.value?.setPointerCapture(pointer)
}
function move(event:PointerEvent){
  if(event.pointerId!==pointer)return
  const box=frame.value?.getBoundingClientRect()
  if(!box)return
  const image=photo.value
  const scale=image&&image.naturalWidth&&image.naturalHeight
    ?Math.max(box.width/image.naturalWidth,box.height/image.naturalHeight):0
  const overflowX=scale?Math.max(0,image!.naturalWidth*scale-box.width):0
  const overflowY=scale?Math.max(0,image!.naturalHeight*scale-box.height):0
  position.value={
    x:overflowX?clamp(originX-(event.clientX-startX)*100/overflowX):50,
    y:overflowY?clamp(originY-(event.clientY-startY)*100/overflowY):50,
  }
}
function end(event:PointerEvent){if(event.pointerId===pointer)pointer=undefined}
function center(){position.value={x:50,y:50}}
function close(){pointer=undefined;emit('close')}
function save(){pointer=undefined;emit('save',{...position.value})}
onMounted(()=>modal.value?.showModal())
</script>
<template>
  <dialog v-sheet ref="modal" class="cover-adjuster" aria-label="调整商品封面" @cancel.prevent="close">
    <div class="cover-adjust-head"><div><strong>调整列表封面</strong><small>拖动照片，选出卡片里要展示的部分</small></div><button type="button" class="close" aria-label="取消调整" @click="close">×</button></div>
    <div ref="frame" class="cover-adjust-frame" @pointerdown="start" @pointermove="move" @pointerup="end" @pointercancel="end">
      <img ref="photo" :src="src" draggable="false" :style="{objectPosition:position.x+'% '+position.y+'%'}" alt="商品封面裁切预览">
      <span aria-hidden="true">卡片预览</span>
    </div>
    <div class="cover-axis"><label for="cover-focus-x">左右位置</label><input id="cover-focus-x" v-model.number="position.x" type="range" min="0" max="100" aria-label="左右位置"><output>{{position.x}}%</output></div>
    <div class="cover-axis"><label for="cover-focus-y">上下位置</label><input id="cover-focus-y" v-model.number="position.y" type="range" min="0" max="100" aria-label="上下位置"><output>{{position.y}}%</output></div>
    <p class="cover-adjust-note">只调整列表和热榜里的图片构图，不会裁掉原始照片。</p>
    <div class="xy-line cover-adjust-actions"><button type="button" @click="center">恢复居中</button><button type="button" class="publish" @click="save">保存封面</button></div>
  </dialog>
</template>
<style scoped>
.cover-adjuster{position:fixed;inset:0;margin:auto;width:min(94vw,520px);max-height:min(90dvh,680px);overflow:auto;border:1px solid var(--line);border-radius:23px;padding:22px;background:var(--paper);color:var(--ink);box-shadow:0 24px 80px #211c1033}
.cover-adjust-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:15px;padding-right:43px}.cover-adjust-head>div{display:grid;gap:4px}.cover-adjust-head strong{font-size:18px}.cover-adjust-head small,.cover-adjust-note{color:var(--mute);font-size:13px;line-height:1.55}
.cover-adjust-head .close{position:absolute;right:13px;top:13px;width:42px;height:42px}
.cover-adjust-frame{position:relative;width:100%;aspect-ratio:1.62;overflow:hidden;border:1px solid var(--line);border-radius:17px;background:var(--dim);touch-action:none;cursor:grab}.cover-adjust-frame:active{cursor:grabbing}.cover-adjust-frame img{display:block;width:100%;height:100%;object-fit:cover;pointer-events:none;user-select:none}.cover-adjust-frame>span{position:absolute;top:9px;left:9px;border-radius:9px;padding:5px 8px;background:#fff4cde8;color:#423215;font-size:11px;font-weight:700}
.cover-axis{display:grid;grid-template-columns:70px minmax(0,1fr) 42px;align-items:center;gap:10px;margin:16px 0}.cover-axis label,.cover-axis output{font-size:13px;color:var(--mute);font-variant-numeric:tabular-nums}.cover-axis output{text-align:right}.cover-axis input{width:100%;accent-color:#c49000;min-height:36px}.cover-adjust-note{margin:13px 0}.cover-adjust-actions{justify-content:flex-end;gap:8px}.cover-adjust-actions button{min-height:44px}
@media(max-width:760px){.cover-adjuster{padding:20px 16px;border-radius:20px}.cover-adjust-frame{aspect-ratio:1.52}.cover-adjust-actions{display:grid;grid-template-columns:1fr 1fr}.cover-adjust-actions button{padding-inline:8px}}
@media(prefers-reduced-motion:reduce){.cover-adjuster{scroll-behavior:auto}}
</style>
