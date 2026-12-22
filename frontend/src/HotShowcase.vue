<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import {play,quiet} from './motion'
import {coverTone,liftIllustration,queueArtwork} from './color'
import ItemArt from './ItemArt.vue'
import type { Highlight } from './listings'
import ListingAmount from './ListingAmount.vue'
import HeatValue from './HeatValue.vue'

const props = defineProps<{ items: Highlight[]; period:string; label:string; blocked: boolean; local:boolean; hint:string }>()
const emit = defineEmits<{ ranking:[];open: [id: string,event:MouseEvent] }>()
const root = ref<HTMLElement>()
const glow=ref('#ffbd33')
function artReady(event:Event){
  const image=event.target
  if(!(image instanceof HTMLImageElement)||!image.matches('.real'))return
  const visual=image.closest('.visual')
  if(!visual)return
  visual.querySelector('canvas')?.remove()
  queueArtwork(image,()=>{
    if(quiet())return
    if(image.closest('.feature'))illuminate()
    let cutout:HTMLCanvasElement|undefined
    try{cutout=liftIllustration(image)}catch{return}
    if(cutout){
      cutout.setAttribute('aria-hidden','true')
      visual.append(cutout)
    }
  },!!image.closest('.feature'))
}
function illuminate(){
  if(quiet())return
  const tile=root.value?.querySelector<HTMLElement>('.feature')
  if(!tile)return
  const img=tile.querySelector<HTMLImageElement>('img.real')
  const fills=Array.from(tile.querySelectorAll<SVGElement>('svg.art [fill]:not([opacity])'),el=>el.getAttribute('fill'))
  glow.value=(img?coverTone(img):fills.find(c=>c?.startsWith('#')&&!/^#fff/i.test(c)))||'#ffbd33'
}
function lean(e:PointerEvent){
  const el=e.currentTarget as HTMLElement
  if(e.pointerType!=='mouse'||e.buttons||quiet()||!el.matches('.feature'))return
  const box=el.getBoundingClientRect()
  el.style.setProperty('--lean',((e.clientX-box.left)/box.width-.5)*6+'deg')
  el.style.setProperty('--pitch',(.5-(e.clientY-box.top)/box.height)*5+'deg')
}
function level(e:PointerEvent){
  const el=e.currentTarget as HTMLElement
  el.style.removeProperty('--lean');el.style.removeProperty('--pitch')
}
const climbs=ref<Record<string,number>>({})
let riseTimer=0
const metric=(entry:Highlight)=>props.local||props.period==='hot'?entry.heat:entry.score??0
const positionLabel=(n:number)=>props.local?props.label+'第 '+(n+1)+' 件':'热榜第 '+(n+1)+' 名'
let rankPeriod=props.period
const remembered=new Map<string,string>()
const fast=ref(false)
let scrollAt=0,scrollY0=window.scrollY,resume=0
function onScroll(){
  const now=performance.now(),delta=Math.abs(window.scrollY-scrollY0)
  if(delta>Math.max(35,1.3*Math.min(100,now-scrollAt)))fast.value=true
  scrollAt=now;scrollY0=window.scrollY
  if(!fast.value)return
  clearTimeout(resume)
  resume=window.setTimeout(()=>fast.value=false,150)
}
watch(()=>props.items.map(i=>i.id),(ids,old)=>{
  const rises:Record<string,number>={}
  if(!props.local&&rankPeriod===props.period&&ids.join()!==old.join()&&!motion.matches&&!dragging.value&&!quiet()){
    const tiles=root.value?.querySelectorAll<HTMLElement>('.tile:not(.feature)')
    const positions=Array.from(tiles??[],el=>({el,from:el.getBoundingClientRect().left}))
    void nextTick(()=>{
      if(old.length)for(const el of root.value?.querySelectorAll<HTMLElement>('.tile')??[]){
        if(!old.includes(el.dataset.id!))play(el,'rank-new',[{scale:.68,translate:'0 15px',opacity:0},{scale:1,translate:'0 0'}],395)
      }
      for(const {el,from} of positions){
        if(!el.isConnected||el.classList.contains('feature'))continue
        const distance=from-el.getBoundingClientRect().left
        if(Math.abs(distance)>1)el.animate([{translate:distance+'px 0',opacity:.15},{translate:'0 0'}],{duration:320,easing:'ease-out'})
      }
    })
  }
  if(!props.local&&rankPeriod===props.period)ids.forEach((id,index)=>{
    const delta=old.indexOf(id)-index
    if(delta>0)rises[id]=delta
  })
  rankPeriod=props.period
  clearTimeout(riseTimer)
  climbs.value=rises
  if(Object.keys(rises).length)riseTimer=window.setTimeout(()=>climbs.value={},2600)
})
const count = computed(() => props.items.length)
const index = ref(0)
const position = ref(0)
watch(()=>props.items[index.value]?.id,()=>void nextTick(illuminate))
onMounted(illuminate)
const motion = matchMedia('(prefers-reduced-motion: reduce)')
const hover = ref(false)
const focused = ref(false)
const hidden = ref(document.hidden)
const onscreen = ref(true)
const dragging = ref(false)
let observer: IntersectionObserver | undefined
const interval=4000
const playing=ref(false)
const cycle=ref(0)
let remaining=interval
let startedAt=0
let timer = 0
let frame = 0
let pointer: { id: number; x: number; y: number; start: number; width: number; last:number; at:number; velocity:number } | undefined
let suppressClick = false,releaseSpeed=0,glide=0,lastRelease=-Infinity,lastDirection=0

const wrap = (n: number, size: number) => ((n % size) + size) % size
const nearest = (n: number, size: number) => wrap(n + size / 2, size) - size / 2

// The two passing cards spread apart halfway through their turn. The rear
// card fades before wrapping around, so it never flies across the front.
function pose(i: number) {
  const size = count.value
  const pair = size === 2
  const mix = 1 - Math.abs(wrap(position.value, 2) - 1)
  const d = pair ? i - mix : nearest(i - position.value, size)
  const distance = Math.abs(d)
  const side = Math.sign(d)
  const t = Math.min(distance, 1)
  const depth=t*t*(3-2*t)
  const rear = Math.min(1, Math.max(0, distance - 1))
  const x = side * Math.sin(t * Math.PI / 2) * (pair ? 69 : 64) * (1 + .67 * rear)
    + (pair ? (mix - .5) * 25 : 0)
  return {
    '--rim': (-side*t*3.4)+'px',
    '--x': x + '%',
    '--yaw': -side * t * (pair ? 34 : 47) + 'deg',
    '--depth': depth * 1.09 + rear * .74,
    '--scale': 1 - .1 * depth - .09 * rear,
    '--drift': side*depth*5+'%',
    '--offset': side * t * 13 + '%',
    '--lift': t * 50 + 'px',
    '--shade': depth * .18,
    '--shadow': (-side*t*7)+'px '+(16-depth*10)+'px '+(27-depth*14)+'px -9px rgba(101,63,6,'+(.32-t*.24)+')',
    '--caption': Math.max(0, 1 - distance * 1.7),
    zIndex: Math.round(100 - distance * 40),
    filter:quiet()||fast.value?'none':'blur('+(depth*(dragging.value?1.55:.65)+rear*1.1)+'px)',
    opacity: Math.min(1,Math.max(0,(2.5-distance)*2)) * (1 - depth * .34 - rear*.29),
    visibility: distance >= 2.5 ? 'hidden' as const : 'visible' as const,
  }
}

function syncPlayback() {
  const run=!fast.value&&!scrub&&!pointer && count.value>1 && !motion.matches && !hover.value && !focused.value &&
    !hidden.value && !props.blocked && onscreen.value && !dragging.value
  if(run===playing.value)return
  playing.value=run
  if(run){
    startedAt=performance.now()
    timer=window.setTimeout(()=>choose(index.value+1, true),remaining)
  }else{
    clearTimeout(timer)
    remaining=Math.max(0,remaining-(performance.now()-startedAt))
  }
}
function restart(){
  clearTimeout(timer)
  remaining=interval
  playing.value=false
  cycle.value++
  syncPlayback()
}
function animateTo(target: number, automatic: boolean) {
  cancelAnimationFrame(frame)
  const start = position.value
  const delta = target - start
  const speed=releaseSpeed
  const duration = quiet()?195:automatic?480:Math.min(730, 280 + Math.abs(delta) * 270) / (1+Math.min(.4,releaseSpeed*.16))
  const started = performance.now()
  function tick(now: number) {
    const t = Math.min(1, Math.max(0, (now - started) / duration))
    // Autoplay glides to rest. Only a gesture or explicit selection gets a rebound.
    const u=Math.min(1,t/.79)
    const settle=(t-.79)/.21
    const bounce=quiet()||count.value===2?0:(speed?Math.min(.047,.018+speed*.014):.012)/Math.max(1,Math.abs(delta))
    const progress=automatic ? t*t*(3-2*t) : speed>0&&t<.79 ? (1+bounce)*(1-(1-u)**(2+Math.min(1,speed))) : t<.79 ? (1+bounce)*u*u*(3-2*u) : 1+bounce*(1-settle*settle*(3-2*settle))
    position.value = start + delta * progress
    if (t < 1 && !motion.matches) frame = requestAnimationFrame(tick)
    else {
      position.value=index.value
      const face=root.value?.querySelector('.feature .visual')
      if(face&&!automatic&&!quiet())play(face,'seat',[{scale:1},{scale:1.026},{scale:1}],235)
    }
  }
  if (motion.matches || Math.abs(delta) < .001) position.value = index.value
  else frame = requestAnimationFrame(tick)
}
function choose(n: number, automatic=false) {
  if (count.value < 2) return
  index.value = wrap(n, count.value)
  animateTo(position.value + nearest(index.value - position.value, count.value), automatic)
  restart()
}
function move(step: number) { choose(index.value + step) }
let scrub:{id:number;start:number;x:number;moved:boolean}|undefined
let ignoreDot=false
function startScrub(e:PointerEvent){
  if(!e.isPrimary||e.button!==0||pointer||scrub)return
  ignoreDot=false
  scrub={id:e.pointerId,start:index.value,x:e.clientX,moved:false}
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  syncPlayback()
}
function slideScrub(e:PointerEvent){
  if(!scrub||scrub.id!==e.pointerId||!count.value)return
  if(!scrub.moved&&Math.abs(e.clientX-scrub.x)<4)return
  scrub.moved=true
  const dots=root.value!.querySelectorAll('.dot')
  if(!dots.length)return
  const rect=dots[0].getBoundingClientRect()
  const last=dots[dots.length-1].getBoundingClientRect()
  const width=(last.x-rect.x)/(dots.length-1)||rect.width
  if(!width)return
  const n=Math.max(0,Math.min(count.value-1,(e.clientX-rect.x-rect.width/2)/width))
  cancelAnimationFrame(frame)
  index.value=Math.round(n)
  position.value=quiet()?index.value:n
}
function finishScrub(e:PointerEvent){
  if(!scrub||scrub.id!==e.pointerId)return
  const {moved,start}=scrub
  scrub=undefined
  ignoreDot=moved
  if(moved)choose(e.type==='pointerup'?index.value:start)
  else syncPlayback()
}
function activate(i: number, event: MouseEvent) {
  if (event.detail && suppressClick) return
  if (i === index.value) emit('open', props.items[i].id,event)
  else {
    const outgoing=root.value?.querySelector('.feature .visual')
    if(outgoing&&!quiet())play(outgoing,'relay',[{scale:1},{scale:.93},{scale:1}],420)
    choose(i)
  }
}
function startDrag(event: PointerEvent) {
  if (scrub || count.value < 2 || !event.isPrimary || event.button !== 0) return
  level(event)
  suppressClick = false
  const el = event.currentTarget as HTMLElement
  el.setPointerCapture(event.pointerId)
  pointer = { id:event.pointerId, x:event.clientX, y:event.clientY, start:position.value, width:el.offsetWidth,last:event.clientX,at:event.timeStamp,velocity:0 }
  syncPlayback()
}
function drag(event: PointerEvent) {
  if (event.pointerId !== pointer?.id) return
  const dx = event.clientX - pointer.x
  if (!dragging.value && (Math.abs(dx) < 7 || Math.abs(dx) < Math.abs(event.clientY - pointer.y))) return
  if(!quiet()){
    const tile=event.currentTarget as HTMLElement,b=tile.getBoundingClientRect()
    tile.style.setProperty('--light-x',(event.clientX-b.left)/b.width*100+'%')
    tile.style.setProperty('--light-y',(event.clientY-b.top)/b.height*100+'%')
  }
  const elapsed=event.timeStamp-pointer.at
  if(elapsed>0)pointer.velocity=pointer.velocity*.32+(event.clientX-pointer.last)/elapsed*.68
  pointer.at=event.timeStamp
  pointer.last=event.clientX
  if(!dragging.value)pointer.start=position.value
  dragging.value = suppressClick = true
  cancelAnimationFrame(frame)
  if (!motion.matches) position.value = pointer.start - Math.max(-1, Math.min(1, dx / pointer.width))
}
function endDrag(event: PointerEvent) {
  if (event.pointerId !== pointer?.id) return
  const dx = event.clientX - pointer.x
  const momentum=quiet()||event.type!=='pointerup'||event.timeStamp-pointer.at>90?0:Math.max(-330,Math.min(330,pointer.velocity*110))
  releaseSpeed=Math.abs(momentum)/110
  const dir=Math.sign(dx+momentum)
  const repeat=dir===lastDirection&&event.timeStamp-lastRelease<410
  glide=dragging.value&&event.type==='pointerup'&&momentum?Math.min(1.25,Math.abs(momentum)/320+(repeat?glide*.65:0)):0
  lastDirection=dir;lastRelease=event.timeStamp
  const projected=dx+momentum*(1+glide)
  releaseSpeed+=glide
  const step=dragging.value&&event.type==='pointerup'&&Math.abs(projected)>Math.min(42,pointer.width*.22)
    ? -Math.sign(projected)*(Math.abs(projected)>pointer.width*1.45&&count.value>=5?2:1):0
  pointer = undefined
  if (dragging.value) {
    dragging.value = false
    move(step)
  }else syncPlayback()
  releaseSpeed=0
}
function visibility() { hidden.value = document.hidden }
function leave(event: FocusEvent) {
  if (!root.value?.contains(event.relatedTarget as Node | null)) focused.value = false
}
watch([fast,hover,focused,hidden,onscreen,() => props.blocked], syncPlayback)
watch([()=>props.period,() => props.items.map(i => i.id).join(',')], ([period],[oldPeriod]) => {
  const current=root.value?.querySelector('[data-front="true"]')?.getAttribute('data-id')
  if(current)remembered.set(oldPeriod,current)
  const active=remembered.get(period)
  scrub=undefined
  cancelAnimationFrame(frame)
  pointer = undefined
  dragging.value = false
  position.value = index.value = Math.max(0,props.items.findIndex(i=>i.id===active))
  restart()
})
onMounted(() => {
  window.addEventListener('scroll',onScroll,{passive:true})
  document.addEventListener('visibilitychange',visibility)
  motion.addEventListener('change',syncPlayback)
  observer = new IntersectionObserver(entries => { onscreen.value = entries[0].isIntersecting })
  if (root.value) observer.observe(root.value)
  restart()
})
onUnmounted(() => {
  clearTimeout(timer)
  cancelAnimationFrame(frame)
  clearTimeout(riseTimer)
  clearTimeout(resume)
  window.removeEventListener('scroll',onScroll)
  observer?.disconnect()
  document.removeEventListener('visibilitychange',visibility)
  motion.removeEventListener('change',syncPlayback)
})
</script>

<template>
  <section ref="root" class="showcase" :class="{fast}" @load.capture="artReady" :style="{'--glow':glow}" :aria-label="label" aria-roledescription="轮播"
    @keydown.left.prevent="move(-1)" @keydown.right.prevent="move(1)"
    @pointerenter="hover=$event.pointerType==='mouse'" @pointerleave="hover=false"
    @focusin="focused=($event.target as HTMLElement).matches(':focus-visible')" @focusout="leave"
    @touchstart.passive.stop @touchend.passive.stop @touchmove.passive.stop>
    <div class="deck" :class="{dragging, solo:count===1}">
      <span v-if="!count" class="deck-hint" role="status">{{hint}}</span>
      <button v-for="(entry,i) in items" :key="entry.id" type="button" class="tile" :data-front="i===index" :data-id="entry.id"
        :class="{feature:i===index}" :style="pose(i)" :tabindex="i===index?0:-1"
        :aria-label="(i===index?'查看':'切换到')+positionLabel(i)+' '+entry.title"
        :aria-current="i===index?'true':undefined"
        @pointerdown="startDrag" @pointermove="drag($event);lean($event)" @pointerleave="level" @pointerup="endDrag"
        @pointercancel="endDrag" @lostpointercapture="endDrag" @dragstart.prevent @click="activate(i,$event)">
        <span class="visual" :key="entry.image||entry.id"><ItemArt :item="entry" :priority="i===index" showcase skeleton/></span>
        <span class="rank" :data-rank="i+1" :title="local?label:'根据浏览、收藏、分享、私聊和成功预约计算'">
          <svg v-if="!local" viewBox="0 0 24 24" aria-hidden="true"><path v-if="i===0" d="M2 5l6 5 4-8 4 8 6-5-2 14H4ZM5 20h14v2H5Z"/><path v-else d="M11 1c1 7-9 10-6 17 3 7 15 5 15-4 0-4-2-7-4-8 1 3 0 5-1 6 0-5-1-8-4-11Z"/></svg>
          {{entry.promoted&&period==='hot'?'编辑推荐':label}} <b :key="i">{{local?(i+1)+' / '+count:'NO. '+(i+1)}}</b><small v-if="climbs[entry.id]" :aria-label="'上升'+climbs[entry.id]+'名'">↑{{climbs[entry.id]}}</small>
        </span>
        <span class="copy">
          <strong :title="entry.title">{{entry.title}}</strong>
          <span class="offer"><span><ListingAmount :item="entry"/></span><em v-if="(metric(entry))>0"><svg class="live-fire" viewBox="0 0 20 24" aria-hidden="true"><path fill="#f85919" d="M9 0Q20 8 14 13L19 9Q23 23 10 24Q-5 23 3 8L6 12Q11 7 9 0"/><path fill="#ffcf30" d="M10 12Q20 23 10 23Q2 22 10 12"/></svg>{{period==='rising'?'日增 +':'热度 '}}<HeatValue :value="metric(entry)"/></em></span>
        </span>
      </button>
    </div>
    <div class="controls"><button class="rank-title" :aria-label="local?'查看当前商品列表':'查看完整'+label" @click="emit('ranking')">{{local?'列表':'热榜'}} ›</button><slot/><template v-if="count>1">
      <button :aria-label="local?'上一件商品':'上一件热门商品'" @click="move(-1)"><svg class="arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg></button>
      <div class="progress-track"><button v-for="(entry,n) in items" :key="entry.id" class="dot" @pointerdown="startScrub" @pointermove="slideScrub" @pointerup="finishScrub" @pointercancel="finishScrub" @lostpointercapture="finishScrub" :aria-label="positionLabel(n)" :aria-pressed="index===n" @click="!$event.detail||!ignoreDot?choose(n):undefined"><i><span v-if="index===n" :key="cycle" :style="{animationDuration:interval+'ms',animationPlayState:playing?'running':'paused'}"/></i></button></div>
      <button :aria-label="local?'下一件商品':'下一件热门商品'" @click="move(1)"><svg class="arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button>
    </template>
    </div>
  </section>
</template>

<style scoped>
.showcase{--lens:660px;--back:-170px;min-width:0;align-self:center;position:relative;isolation:isolate;user-select:none}
.deck-hint{padding:10px 18px;border-radius:20px;background:#fff8d8ab;color:#654910;font-size:14px;font-weight:600}
.deck{position:relative;height:176px;display:grid;place-items:center;touch-action:pan-y pinch-zoom}
.tile{
  position:absolute;width:52%;height:100%;display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) auto;
  overflow:hidden;text-align:left;border:3px solid var(--paper);border-radius:19px;background:var(--paper);
  box-shadow:var(--rim) 1px 0 #c4a566,var(--shadow),0 2px 5px #6e390013;
  transform:perspective(var(--lens)) translate3d(var(--x),0,calc(var(--back) * var(--depth))) rotateY(calc(var(--yaw) + var(--lean,0deg))) rotateX(var(--pitch,0deg)) scale(var(--scale));
  backface-visibility:hidden;will-change:transform;touch-action:pan-y pinch-zoom
}
.tile::after{content:'';position:absolute;inset:0;background:#65360d;opacity:var(--shade);pointer-events:none}
.market.bazaar .showcase .tile:active{scale:1}
.deck.dragging .tile{cursor:grabbing}
.solo .tile{width:78%}
.tile>*{pointer-events:none}
.visual{isolation:isolate;height:calc(100% + var(--lift));min-height:0;align-self:start;position:relative;overflow:hidden;border-radius:15px 15px 10px 10px;background:radial-gradient(ellipse at calc(50% - var(--offset)) 40%,#fffefa,#fff1b8)}
.copy{position:relative}
.visual :deep(.art){position:absolute;inset:0;width:100%;height:100%;max-height:none;object-fit:cover}
.visual :deep(svg.art){background:none;transform:translateX(var(--offset)) scale(1.15);padding:3px 0}
.rank,.copy{opacity:var(--caption)}
@media(prefers-reduced-motion:no-preference){
 .visual :deep(img.art){transform:translateX(var(--drift)) scale(calc(1 + var(--depth) * .12))}
}
.tile:not(.feature) .visual :deep(img){object-position:center}
.rank{position:absolute;top:6px;left:6px;display:flex;align-items:center;gap:3px;font-weight:700;color:#ffeb92;background:#35250ef5;padding:4px 7px;border-radius:9px;font-size:11px;white-space:nowrap}
.rank svg{width:13px;fill:#ffbe37}
.rank[data-rank="1"]{background:linear-gradient(120deg,#ffe99b,#ffc33c);color:#492d00}
.rank[data-rank="2"]{background:linear-gradient(120deg,#f8fbff,#c2cedf);color:#2c4059}
.rank[data-rank="3"]{background:linear-gradient(120deg,#ffdfc1,#eeaa76);color:#592b16}
.rank:is([data-rank="1"],[data-rank="2"],[data-rank="3"]) svg{fill:currentColor}
.rank small{color:inherit;font-weight:800}
@media(prefers-reduced-motion:no-preference){
 .rank small{display:inline-block;animation:rise-rank 2.6s both}
 @keyframes rise-rank{0%{opacity:0;translate:0 6px}14%,82%{opacity:1;translate:0 0}100%{opacity:0;translate:0 -6px}}
}
.rank b{color:inherit;font-size:10px;margin-left:1px}
.copy{display:block;min-width:0;width:100%;padding:5px 10px 4px}
.copy strong,.offer>span{display:block;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.copy strong{font-size:16px;line-height:1.35}
.offer{display:flex;justify-content:space-between;align-items:center;gap:6px;margin-top:2px;font-size:16px;line-height:1.25;color:var(--price);font-weight:800}
.offer em{flex:none;font-size:12px;color:var(--mute);font-weight:500;font-style:normal}
.controls{display:flex;align-items:center;justify-content:center;position:relative;margin-top:2px}
html[data-skin] .showcase .controls button{flex:0 0 44px;height:44px;color:#412d0e;border-radius:50%}
.controls .arrow{width:20px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linejoin:round;stroke-linecap:round}
html[data-skin] .showcase .controls .dot{flex:0 1 30px;min-width:24px;border-radius:10px}
.dot i{width:62%;height:4px;border-radius:8px;background:#55340938;overflow:hidden}
.dot[aria-pressed=true] i{width:88%;height:5px;background:#55340963}
.dot i span{display:block;width:100%;height:100%;background:#412d0e;border-radius:inherit;transform-origin:left}
@media(prefers-reduced-motion:no-preference){
  .dot i span{animation:progress linear both}
  @keyframes progress{from{transform:scaleX(.12)}to{transform:scaleX(1)}}
}
html[data-skin] .market .showcase button:focus-visible{outline:2px solid #55360a;outline-offset:1px}
@media(prefers-reduced-motion:no-preference){.dot i{transition:width .22s}}
@media(hover:hover){.tile:not(.feature):hover::after{opacity:.05}.controls button:not(.dot):hover{background:#fff6c3}}
@media(max-width:960px){
 .showcase{--lens:480px;--back:-130px}
 .deck{height:154px}
 .copy{padding:4px 6px}.copy strong,.offer{font-size:14px}.offer em{font-size:11px}
 .rank{font-size:10px;left:4px;top:4px;padding:3px 5px}
 .visual :deep(svg.art){transform:translateX(var(--offset)) translateY(5%) scale(1.04)}.rank b{font-size:9px}
}
@media(max-width:660px){
 .showcase{width:100%;max-width:480px;margin:0 auto}
 .deck{height:clamp(100px,13.5dvh,128px)}
 .controls{margin-top:0}
 .tile{border-radius:15px;border-width:2px}
 .visual{border-radius:12px 12px 8px 8px}
 .copy{padding:2px 6px 3px}
 .copy strong{line-height:1.25}
 .offer{margin-top:1px}
 .rank{border-radius:8px}
}
.showcase{container-type:inline-size}
@container (max-width:323px){
  .controls{flex-wrap:wrap}
  .deck{height:clamp(95px,12.5dvh,102px)}
  html[data-skin] .showcase .controls .dot{order:1;flex:1 1 10%;max-width:42px;height:28px;min-height:28px}
  .controls::after{content:'';order:0;flex-basis:100%;height:0}
}
.deck{overflow:clip;mask-image:linear-gradient(to right,transparent,#000 5%,#000 95%,transparent);padding-bottom:12px;box-sizing:content-box}
.deck .tile{height:calc(100% - 12px);top:0}
.controls{position:static;gap:4px;flex-wrap:nowrap;padding-block:2px}
.controls::after{display:none}
.progress-track{display:flex;justify-content:center;position:absolute;bottom:38px;left:0;right:0;z-index:102;pointer-events:none}
html[data-skin] .showcase .controls .dot{pointer-events:auto;flex:0 1 30px;height:24px;min-height:24px}
.dot i,.dot[aria-pressed=true] i{height:3px;box-shadow:0 0 0 1px #fff7;background:#fff9}
html[data-skin] .showcase .controls button:has(.arrow){position:absolute;top:calc(50% - 48px);z-index:3;left:-7px;width:44px;background:radial-gradient(circle,#fff9e1ed 45%,transparent 49%)}
html[data-skin] .showcase .controls .progress-track+button{left:auto;right:-7px}
html[data-skin] .showcase .controls button:has(.arrow) svg{pointer-events:none}
@container (max-width:305px){.controls{gap:1px}}
@property --glow{syntax:'<color>';inherits:true;initial-value:#ffbd33}
@property --lean{syntax:'<angle>';inherits:false;initial-value:0deg}
@property --pitch{syntax:'<angle>';inherits:false;initial-value:0deg}
@media(prefers-reduced-motion:no-preference){
 .showcase{transition:--glow .52s ease}
 .showcase::before{content:'';position:absolute;pointer-events:none;inset:0 0 36px;z-index:-1;background:radial-gradient(ellipse,var(--glow),transparent 70%);opacity:.24}
 .tile{transition:--lean .16s,--pitch .16s}
 .dot i{transition:width .24s,background .2s,scale .24s;scale:.94 1}
 .dot[aria-pressed=true] i{scale:1.05 1.2;transition-timing-function:cubic-bezier(.22,1.45,.36,1)}
}
.dot{touch-action:pan-y pinch-zoom}
.fast .tile{box-shadow:none}
@media(prefers-reduced-motion:no-preference){
 .deck.dragging .tile:active::after{background:radial-gradient(circle at var(--light-x,50%) var(--light-y,50%),#fff9,transparent 48%),rgb(101 54 13 / var(--shade));opacity:1}
}
html[data-skin] .market.bazaar .showcase .controls .rank-title{min-width:52px;min-height:40px;border-radius:13px;background:#382704;color:#ffdf46;font-weight:800;font-size:13px}
.deck{background:radial-gradient(ellipse 48% 100% at 50% 10%,#fffbd785,transparent)}
.deck .tile:not(.feature) .visual :deep(svg.art){transform:translateX(var(--offset)) scale(.94)}
.deck .feature:has(svg.art),.deck .feature:has(canvas){overflow:visible;background:transparent;border-color:transparent;box-shadow:none}
.feature:has(svg.art) .visual,.feature .visual:has(canvas){background:transparent;overflow:visible}
.feature:has(svg.art) .copy,.feature:has(canvas) .copy{background:var(--paper);border-radius:12px;box-shadow:0 4px 12px -3px #60350530}
.deck .feature .visual :deep(svg.art){transform:translateX(var(--offset)) scale(1.25);filter:drop-shadow(0 4px 4px #65332135)}
.deck .visual :deep(img.real){translate:calc(var(--offset) * .35);object-fit:contain;object-position:center!important}
.deck .visual:has(canvas) :deep(img.art){opacity:0!important;animation:none}
.deck .visual :deep(canvas){position:absolute;inset:0;width:100%;height:100%;object-fit:contain;translate:calc(var(--offset) * .6);scale:1.1;filter:drop-shadow(0 3px 3px #65332138)}
.deck .feature .visual :deep(canvas){scale:1.19;translate:8% 0}
.showcase .deck .feature .copy{isolation:isolate;background:var(--paper)}
.deck .feature:has(canvas) .rank,.deck .feature:has(svg.art) .rank{left:-12%;top:1px}
.feature .rank{box-shadow:0 2px 5px #6c450527}
.live-fire{height:1em;width:.85em;vertical-align:-1px;margin-right:2px;transform-origin:bottom}
@media(prefers-reduced-motion:no-preference) and (hover:hover) and (pointer:fine){
 html:not([data-light-motion]) .feature:hover .live-fire{animation:flame .42s ease-out}
 @keyframes flame{40%{scale:.87 1.2;rotate:6deg}72%{scale:1.07 .92;rotate:-4deg}}
}
</style>
