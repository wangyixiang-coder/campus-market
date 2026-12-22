<script setup lang="ts">
import {onMounted,onUnmounted,ref,watch} from 'vue'
import {quiet} from './motion'
const props=defineProps<{page:number}>()
const layer=ref<HTMLElement>()
let nav:HTMLElement,hover:HTMLElement|null=null,frame=0
let x=0,width=0,last=0,velocity=0,goal=0,size=0
const observer=new ResizeObserver(()=>locate(!frame))
function render(){
  const el=layer.value!
  // Soften the ends of the stretch and tuck the tail back as the target settles.
  const stretch=Math.tanh(Math.abs(velocity)*3.6/width)
  const tail=Math.sign(velocity)*width*.85*stretch
  el.style.setProperty('--wake',String(Math.min(1,Math.abs(tail)/width*1.7)))
  el.style.setProperty('--trail',velocity>0?'-9%':'91%')
  el.style.left=x-Math.max(tail,0)+'px'
  el.style.width=width+Math.abs(tail)+'px'
  el.style.setProperty('--thin',String(1-.19*stretch))
  el.style.setProperty('--tip',velocity>0?'right':'left')
  el.style.setProperty('--shine',Math.max(12,Math.min(88,45+velocity))+'%')
}
function glide(now:number){
  if(quiet()){x=goal;width=size;velocity=frame=0;render();return}
  const dt=Math.min(2,Math.max(.2,(now-last)/16.67))
  last=now
  // Integrate in small steps so a dropped frame cannot fling the pill across a tab.
  const steps=Math.ceil(dt*2),step=dt/steps
  for(let i=0;i<steps;i++){
    if(velocity*(goal-x)<0)velocity*=Math.pow(.55,step)
    velocity=(velocity+(goal-x)*.155*step)*Math.pow(.55,step)
    x+=velocity*step
  }
  width+=(size-width)*(1-Math.pow(.72,dt))
  if(Math.abs(goal-x)+Math.abs(size-width)+Math.abs(velocity)<.32){
    x=goal;width=size;velocity=frame=0
  }else frame=requestAnimationFrame(glide)
  render()
}
function locate(snap=false){
  const target=hover||nav.querySelector<HTMLElement>('button.active')
  const el=layer.value!
  cancelAnimationFrame(frame)
  if(!target?.offsetWidth){frame=0;el.hidden=true;return}
  const r=target.getBoundingClientRect(),base=nav.getBoundingClientRect()
  goal=r.left-base.left+2-nav.clientLeft
  size=Math.max(1,r.width-4)
  el.style.top=r.top-base.top+2-nav.clientTop+'px'
  el.style.height=r.height-4+'px'
  if(snap||el.hidden||quiet()||!width){x=goal;width=size;frame=velocity=0;render()}
  else {last=performance.now();frame=requestAnimationFrame(glide)}
  el.hidden=false
}
function point(e:PointerEvent){
  const button=(e.target as Element).closest('button')
  if(e.pointerType!=='mouse'||!button||button===hover||button.matches('.nav-add'))return
  hover=button;locate()
}
function leave(){hover=null;locate()}
watch(()=>props.page,leave,{flush:'post'})
onMounted(()=>{
  nav=layer.value!.parentElement!
  nav.addEventListener('pointerover',point)
  nav.addEventListener('pointerleave',leave)
  observer.observe(nav)
  nav.querySelectorAll('button').forEach(b=>observer.observe(b))
  locate(true)
})
onUnmounted(()=>{
  cancelAnimationFrame(frame)
  observer.disconnect()
  nav.removeEventListener('pointerover',point)
  nav.removeEventListener('pointerleave',leave)
})
</script>
<template><span class="liquid" aria-hidden="true" ref="layer"></span></template>
<style scoped>
.liquid{position:absolute;pointer-events:none;z-index:-1;border-radius:999px;transform:scaleY(var(--thin));background:linear-gradient(165deg,#ffe667,var(--action) 72%);box-shadow:0 2px 5px #efb2001c}
.liquid:before{content:'';position:absolute;left:var(--trail);top:22%;height:56%;width:18%;opacity:var(--wake);border-radius:50%;background:linear-gradient(165deg,#fffec5,#ffd426 50%,#ffc41b);box-shadow:inset 0 1px 2px #fff,0 2px 4px #edb00030}
.liquid:after{content:'';position:absolute;inset:0;opacity:var(--wake);border-radius:inherit;background:radial-gradient(ellipse at var(--shine) 7%,#fff,transparent 42%),radial-gradient(ellipse at var(--tip) center,#fffb,transparent 35%);box-shadow:inset 0 2px 3px white,inset 0 -3px 5px #e0900077}
</style>
