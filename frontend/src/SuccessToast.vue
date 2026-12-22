<script setup lang="ts">
import {ref,watch,nextTick,onUnmounted,shallowRef} from 'vue'
import Mascot from './Mascot.vue'
import ItemArt from './ItemArt.vue'
import {publishedCover,repeats,celebration,successText,dismissSuccess} from './feedback'
const toast=ref<HTMLElement>()
let startX=0,startY=0
function start(e:PointerEvent){
  if(!e.isPrimary||e.button!==0)return
  toast.value?.setPointerCapture(e.pointerId)
  startX=e.clientX;startY=e.clientY
}
function move(e:PointerEvent){
  const el=toast.value
  if(!el?.hasPointerCapture(e.pointerId))return
  const dx=e.clientX-startX
  el.style.transform='translateX('+dx+'px)'
  el.style.opacity=String(Math.max(.4,1-Math.abs(dx)/160))
}
function end(e:PointerEvent){
  const el=toast.value
  if(!el?.hasPointerCapture(e.pointerId))return
  el.style.transform=el.style.opacity=''
  if(e.type==='pointerup'&&Math.hypot(e.clientX-startX,e.clientY-startY)>38)dismissSuccess()
}
// A modal makes siblings inert, including top-layer popovers outside the dialog.
const host=shallowRef<HTMLElement>(document.body)
function resetHost(){host.value=document.body}
function detach(){host.value.removeEventListener('close',resetHost)}
onUnmounted(detach)
watch(successText,async message=>{
  detach()
  if(!message){resetHost();return}
  host.value=document.activeElement?.closest<HTMLDialogElement>('dialog:modal')??document.querySelector<HTMLDialogElement>('dialog:modal')??document.body
  if(host.value!==document.body)host.value.addEventListener('close',resetHost,{once:true})
  await nextTick()
  const el=toast.value
  if(!el?.isConnected||typeof el.showPopover!=='function')return
  if(el.matches(':popover-open'))el.hidePopover()
  el.showPopover()
},{flush:'post'})
</script>
<template>
  <Teleport :to="host"><Transition name="success">
    <div v-if="successText" ref="toast" popover="manual" class="success-toast" role="status" @pointerdown="start" @pointermove="move" @pointerup="end" @pointercancel="end">
      <div v-if="celebration==='deal'||celebration==='publish'" class="cheer" :class="celebration" aria-hidden="true">
        <template v-if="celebration==='deal'"><Mascot mode="highfive"/><Mascot mode="highfive"/></template>
        <Mascot v-else mode="welcome"/>
        <span v-if="celebration==='publish'&&publishedCover" class="gift-photo"><ItemArt :item="publishedCover" priority/></span>
        <i v-for="n in 12" :key="n" :style="{'--angle':30*n+'deg','--length':(n%2?66:85)+'px'}"/>
      </div>
      <Mascot v-if="celebration==='online'||celebration==='saved'||celebration==='auth'" :key="celebration" :mode="celebration==='saved'?'hug':celebration==='auth'?'done':'welcome'" class="reconnected"/>
      <svg v-else viewBox="0 0 20 20" aria-hidden="true"><path d="M5 10l3 3 7-7"/></svg>{{successText}}<b v-if="repeats>1" :key="repeats">×{{repeats}}</b>
    </div>
  </Transition></Teleport>
</template>
<style scoped>
.success-toast { position:fixed;inset:auto 0 max(36px,env(safe-area-inset-bottom));margin:0 auto;display:flex;align-items:center;gap:9px;z-index:1000;width:max-content;max-width:calc(100vw - 32px);padding:11px 16px;border:1px solid #fff2;border-radius:16px;background:#2a261ff5;color:#fffdf3;box-shadow:0 6px 22px #1e160b26;font-size:14px;line-height:1.45;touch-action:none;pointer-events:auto;user-select:none;overflow-wrap:anywhere }
.success-toast{overflow:visible}
.success-toast .reconnected{width:46px;margin:0;flex:none}
@media(prefers-reduced-motion:no-preference){
 html:not([data-light-motion]) .success-toast .reconnected{animation:land .48s ease-out}
 @keyframes land{0%{scale:.68;translate:0 8px}50%{scale:1.04;translate:0 -5px}76%{scale:1.06 .93}}
}
.cheer{position:absolute;bottom:100%;left:50%;translate:-50% 0;display:flex;pointer-events:none;filter:drop-shadow(0 1px 2px #fff9)}
.cheer .buddy{width:94px;margin:0}
.gift-photo{position:absolute;left:25%;width:50%;top:-39%;border:2px solid white;border-radius:9px;overflow:hidden;background:var(--paper);rotate:-7deg;box-shadow:0 3px 8px #41220026}
.gift-photo :deep(.real),.gift-photo :deep(svg.art){height:36px;object-fit:cover;width:100%}
@media(prefers-reduced-motion:no-preference){.gift-photo{animation:gift-up .75s .1s both}@keyframes gift-up{from{translate:0 58px;scale:.2;opacity:0}48%{translate:0 -19px;scale:1.04;opacity:1}to{translate:0 0}}}
.cheer.deal .buddy{width:80px}
.cheer.deal .buddy:last-of-type{scale:-1 1}
.cheer i{position:absolute;left:50%;top:35%;background:#ffce20;width:6px;height:10px;border-radius:2px;opacity:0}
.cheer i:nth-child(3n){background:#ff8746}
@media(prefers-reduced-motion:no-preference){
 .cheer{animation:cheer-out 1.12s both}
 .cheer.publish .buddy{animation:bounce-bag .78s ease-out}
 .cheer.deal .buddy{animation:tap .8s ease-out both}
 .cheer i{animation:toss .62s .3s both}
 @keyframes cheer-out{0%,100%{opacity:0}12%,78%{opacity:1}}
 @keyframes bounce-bag{0%{translate:0 12px}38%{translate:0 -26px;rotate:8deg}70%{translate:0 0}84%{translate:0 -5px}}
 @keyframes tap{0%{transform:translateX(-18px) rotate(-8deg)}18%{transform:scale(1.05,.9)}45%{transform:translate(6px,-18px) rotate(5deg)}73%{transform:scale(1.08,.91)}87%{transform:translateY(-3px)}}
 @keyframes toss{0%{transform:rotate(var(--angle)) translateY(-6px)}15%{opacity:1}100%{transform:rotate(var(--angle)) translateY(calc(-1 * var(--length))) rotate(195deg);opacity:0}}
}
.success-toast>svg:not(.buddy){flex:none;width:21px;height:21px;stroke:#362914;fill:none;stroke-linecap:round;stroke-linejoin:round;stroke-width:2;border-radius:50%;background:#ffda32}
@media(max-width:760px){.success-toast{bottom:calc(96px + env(safe-area-inset-bottom))}}
@media(prefers-reduced-motion:no-preference){
  .success-enter-active,.success-leave-active{transition:opacity .2s,translate .2s}
  .success-enter-from,.success-leave-to{opacity:0;translate:0 6px}
}
</style>
