<script setup lang="ts">
import {computed,ref,watch,nextTick} from 'vue'
import type {Item} from './listings'
import {amount,conditions} from './listings'
import {play,quiet} from './motion'
import ItemArt from './ItemArt.vue'
const props=defineProps<{items:Item[];busy:boolean;more:boolean;loading:boolean;uid?:string;error:string}>()
const emit=defineEmits<{more:[];favorite:[item:Item,event:MouseEvent];view:[id:string];login:[]}>()
const box=ref<HTMLDialogElement>(),slide=ref<HTMLElement>(),index=ref(0),horizontal=ref(false)
const current=computed(()=>props.items[index.value])
const opened=ref(false)
let start:Touch|undefined,waiting=false,lastWheel=0
function open(id?:string){
  horizontal.value=!!id
  index.value=Math.max(0,props.items.findIndex(i=>i.id===id))
  if(!current.value)return
  opened.value=true
  box.value?.showModal()
  prefetch()
}
function close(){box.value?.close();waiting=false;opened.value=false}
function prefetch(){
  if(index.value>=props.items.length-2&&props.more&&!props.loading)emit('more')
}
async function move(dir:number){
  if(!opened.value)return
  if(index.value+dir<0)return
  if(index.value+dir>=props.items.length){
    waiting=props.more
    prefetch()
    return
  }
  waiting=false
  index.value+=dir
  prefetch()
  await nextTick()
  if(!quiet()&&slide.value)play(slide.value,'browse',[{translate:horizontal.value?dir*90+'px 0':'0 '+dir*105+'px',opacity:.35,scale:.96},{translate:'0 0',opacity:1,scale:1}],305)
}
watch(()=>props.items.length,(n,before)=>{
  if(waiting&&n>before)void move(1)
  else if(!n)close()
  else index.value=Math.min(index.value,n-1)
})
watch(()=>props.error,()=>{waiting=false})
function swipe(e:TouchEvent){
  const a=start,b=e.changedTouches[0]
  start=undefined
  if(!a||!b||e.touches.length||a.identifier!==b.identifier)return
  const x=a.clientX-b.clientX,y=a.clientY-b.clientY
  const [d,c]=horizontal.value?[x,y]:[y,x]
  if(Math.abs(d)>Math.max(44,Math.abs(c)))void move(Math.sign(d))
}
function wheel(e:WheelEvent){
  if(e.ctrlKey||Math.abs(e.deltaY)<25||e.timeStamp-lastWheel<490)return
  lastWheel=e.timeStamp
  void move(Math.sign(e.deltaY))
}
defineExpose({open,opened})
</script>
<template>
 <dialog class="stroll" ref="box" @close="close" :aria-label="horizontal?'连续看商品':'逛街模式'" @wheel.prevent="wheel"
 @keydown.left.prevent="move(-1)" @keydown.right.prevent="move(1)" @keydown.up.prevent="move(-1)" @keydown.down.prevent="move(1)">
  <div v-if="current&&opened" class="viewer">
    <div class="rail"><strong>{{horizontal?'左右滑动 · 连续看':'上下滑动 · 逛街'}}</strong><span>{{index+1}} / {{items.length}}{{more?'+':''}}</span><button @click="close" aria-label="退出连续浏览">×</button></div>
    <div class="scene" ref="slide" :key="current.id" @touchstart.passive="start=$event.touches.length===1?$event.touches[0]:undefined" @touchend="swipe" @touchcancel="start=undefined">
      <ItemArt :item="current" priority retryable/>
      <div aria-live="polite"><strong>{{current.title}}</strong><b>{{amount(current)}}</b>
        <small>{{conditions[current.condition]}} · {{current.location}}</small>
      </div>
    </div>
    <p v-if="error" role="alert">{{error}}</p>
    <div class="rail">
      <button aria-label="上一件" :disabled="!index" @click="move(-1)">{{horizontal?'←':'↑'}}</button>
      <button v-if="current.seller.id!==uid" :aria-pressed="!!current.favorite" :disabled="busy" @click="uid?emit('favorite',current,$event):(close(),emit('login'))">{{current.favorite?'♥ 已收藏':'♡ 收藏'}}</button>
      <button class="visit" @click="close();emit('view',current.id)">看详情</button>
      <button aria-label="下一件" :disabled="index===items.length-1&&!more" @click="move(1)">{{loading?'…':horizontal?'→':'↓'}}</button>
    </div>
  </div>
 </dialog>
</template>
<style scoped>
html[data-skin] .market.bazaar dialog.stroll[open]{inset:0;margin:auto;box-sizing:border-box;border:0;border-radius:0;width:100vw;height:100dvh;max-width:none;max-height:none;background:#181810;color:white;padding:0;overflow:hidden}
.viewer{height:100%;width:min(820px,100%);padding:calc(12px + env(safe-area-inset-top)) 14px calc(14px + env(safe-area-inset-bottom));margin:auto;display:flex;flex-direction:column;gap:10px}
.rail{display:flex;gap:6px;align-items:center;justify-content:space-between;font-size:14px}
html[data-skin] .market.bazaar .stroll .rail button{min-width:42px;padding:0 10px;min-height:46px;border-radius:24px;background:#ffffff24;color:white;font-weight:700}
html[data-skin] .market.bazaar .stroll .rail .visit{background:#ffda32;color:#322508;flex:1}
.rail button:disabled{opacity:.44}
.scene{min-height:0;flex:1;display:flex;gap:10px;flex-direction:column;justify-content:center;touch-action:pinch-zoom}
.scene :deep(.art){flex:1;min-height:0;object-fit:contain;width:100%;max-height:100%;background:#fff7dd;border-radius:22px}
html[data-skin] .stroll .scene strong,html[data-skin] .stroll .scene small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:white}
.scene b{display:block;font-size:22px;color:#ffda32;margin:3px 0}
</style>
