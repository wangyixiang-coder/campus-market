<script setup lang="ts">
import {onMounted,onUnmounted,ref} from 'vue'
import {quiet} from './motion'
import Mascot from './Mascot.vue'

const visible=ref(!quiet() && !location.search && !location.hash)
const leaving=ref(false)
let flight:Animation|undefined
let timer:number
function clear(){
  clearTimeout(timer)
  flight?.cancel()
  window.removeEventListener('keydown',finish)
  window.removeEventListener('pointerdown',finish)
}
function finish(){
  if(!visible.value)return
  visible.value=false
  clear()
  window.dispatchEvent(new Event('xyj:welcome-end'))
}
function land(event:AnimationEvent){
  if(!visible.value||leaving.value)return
  const bag=event.currentTarget as HTMLElement
  const from=bag.getBoundingClientRect()
  const to=document.querySelector('.brand-mark')?.getBoundingClientRect()
  const frames:Keyframe[]=[{transform:'none',opacity:1}]
  if(to?.width&&from.width&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
    const x=to.x+to.width/2-from.x-from.width/2,y=to.y+to.height/2-from.y-from.height/2
    const transform='translate('+x+'px,'+y+'px) scale('+(to.width*156/148/from.width)+')'
    frames.push({opacity:1,offset:.85},{transform,opacity:0})
  }else frames.push({transform:'scale(.94)',opacity:0})
  leaving.value=true
  window.dispatchEvent(new Event('xyj:welcome-reveal'))
  if(!bag.animate)return finish()
  flight=bag.animate(frames,{id:'logo-flight',duration:410,easing:'cubic-bezier(.36,0,.2,1)',fill:'forwards'})
  flight.onfinish=finish
}
onMounted(()=>{
  if(!visible.value)return
  // Fallback for interrupted CSS animations or a browser without Web Animations.
  timer=window.setTimeout(finish,1800)
  window.addEventListener('keydown',finish,{once:true})
  window.addEventListener('pointerdown',finish,{once:true})
})
onUnmounted(clear)
</script>
<template>
  <div v-if="visible" class="welcome" :class="{leaving}" aria-hidden="true">
    <div class="seal">
      <div class="flight" @animationend.self="land"><Mascot mode="welcome"/></div>
      <div class="caption">
        <strong><span>校</span><span>易</span><span>集</span></strong>
        <i>让闲置，在校园里流转</i>
      </div>
    </div>
  </div>
</template>
<style scoped>
.welcome{position:fixed;inset:0;z-index:99;display:grid;place-items:center;pointer-events:auto;color:#36260a;isolation:isolate}
.welcome::before{content:'';position:absolute;inset:0;z-index:-1;background:radial-gradient(circle at 50% 42%,#fff5bf,#ffdf48 75%);transition:opacity .38s ease-in-out}
.caption{transition:opacity .18s ease-out}
.leaving::before,.leaving .caption{opacity:0}
.seal{text-align:center;position:relative}
.seal:before{content:'';position:absolute;inset:-28px -45px;border-radius:50%;background:#fff8cf77;z-index:-1;animation:ripple .62s ease-out both}
.flight{width:154px;margin:0 auto 12px;will-change:transform,opacity;animation:hop .64s cubic-bezier(.31,.7,.48,1) both}
.flight .buddy{width:100%;margin:0}
.seal strong{display:flex;gap:.12em;justify-content:center;font-size:44px;line-height:1.3;font-weight:900}
.seal span,.seal i{display:block;animation:letter .26s ease-out .1s both}
.seal span:nth-child(2){animation-delay:.16s}.seal span:last-child{animation-delay:.22s}
.seal i{margin-top:11px;font-size:14px;letter-spacing:2px;font-style:normal;animation-delay:.29s}
@keyframes hop{0%{transform:translateY(32px) scale(.35) rotate(-18deg);opacity:0}46%{transform:translateY(-14px) scale(1.06) rotate(9deg);opacity:1}72%{transform:scale(1.04,.94) rotate(-4deg)}100%{transform:none}}
@keyframes letter{from{opacity:0;transform:translateY(16px)}}
@keyframes ripple{from{scale:.3;opacity:0}70%{opacity:.75}to{scale:1.16;opacity:0}}
@media(prefers-reduced-motion:reduce){.welcome{display:none}}
</style>
