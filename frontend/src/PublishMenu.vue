<script setup lang="ts">
import {quiet,play} from './motion'
import {ref} from 'vue'
import {zones,type Zone} from './listings'
const emit=defineEmits<{choose:[zone:Zone];closed:[]}>()
const menu=ref<HTMLDialogElement>()
const icons:Record<Zone,string>={
 SALE:'M4 8h16l1 13H3ZM8 10V7a4 4 0 0 1 8 0v3',
 WANTED:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6M7 10h6m-3-3v6',
 GRAD:'M2 9 12 4l10 5-10 5ZM6 11v6q6 5 12 0v-6m4-2v8',
 GIFT:'M3 9h18v4H3Zm2 4v8h14v-8M12 21V9C2 9 6-2 12 9c6-11 10 0 0 0',
 LOST:'M19 10c0 5-7 12-7 12S5 15 5 10a7 7 0 0 1 14 0ZM10 8a2 2 0 1 1 3 2l-1 1m0 3v.1',
 FOUND:'M19 10c0 5-7 12-7 12S5 15 5 10a7 7 0 0 1 14 0ZM9 10l2 2 4-4',
 SWAP:'M3 8h17l-4-4M21 16H4l4 4',
 RENT:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 6v6l4 2'
}
function open(){
  const box=menu.value
  if(!box)return
  const from=document.querySelector('.nav-add b')?.getBoundingClientRect()
  box.showModal()
  if(!from?.width||quiet())return
  const to=box.getBoundingClientRect()
  play(box,'launch-morph',[{transformOrigin:'top left',transform:'translate('+(from.x-to.x)+'px,'+(from.y-to.y)+'px) scale('+from.width/to.width+','+from.height/to.height+')',borderRadius:'50%',background:'#ffda32'},{transformOrigin:'top left',transform:'none'}],320)
  const buttons=Array.from(box.querySelectorAll('.launch-grid button'))
  for(const [i,button] of buttons.entries()){
    const b=button.getBoundingClientRect(),side=i%4-1.5
    const dx=from.x+from.width/2-b.x-b.width/2,dy=from.y+from.height/2-b.y-b.height/2
    play(button,'fan',[
      {translate:dx+'px '+dy+'px',rotate:side*25+'deg',scale:.18,opacity:0},
      {translate:dx*.38+'px '+dy*.29+'px',rotate:side*9+'deg',scale:.78,opacity:1},
      {translate:'0 -3px',scale:1.03},{translate:'0 0',rotate:'0deg',scale:1}
    ],365,Math.abs(side)*28+(i<4?0:36))
  }
}
defineExpose({open})
</script>
<template>
  <dialog ref="menu" class="launch" aria-label="选择发布类型" @close="emit('closed')" @click.self="menu?.close()">
    <div>
      <div class="launch-head"><strong>你想发布什么？</strong><button aria-label="取消发布" @click="menu?.close()">×</button></div>
      <div class="launch-grid">
        <button type="button" v-for="(label,k) in zones" :key="k" @click="menu?.close();emit('choose',k)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="icons[k]"/></svg>{{label}}
        </button>
      </div>
    </div>
  </dialog>
</template>
<style scoped>
html[data-skin] .market.bazaar dialog.launch[open]::backdrop{backdrop-filter:none;background:linear-gradient(#1e190d66,#1e190d52 80%,#1e190d22)}
html[data-skin] .market.bazaar dialog.launch[open]{inset:auto 0 calc(90px + env(safe-area-inset-bottom));margin:0 auto;width:min(420px,96vw);padding:0;max-height:calc(100dvh - 122px);border-radius:24px;background:var(--paper)}
.launch>div{padding:8px 12px 20px}
.launch-head,.launch-grid{display:flex;align-items:center;justify-content:space-between}
.launch-head{padding:0 0 8px 6px;font-size:17px}
.launch-head button{width:44px;height:44px;font-size:24px}
.launch-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px 4px}
.market .launch-grid button{display:flex;align-items:center;flex-direction:column;padding:0;gap:6px;font-size:13px;color:var(--ink)}
.launch-grid svg{box-sizing:border-box;width:47px;height:47px;padding:11px;border-radius:16px;background:var(--wash);color:var(--ink);fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.launch-grid button:is(:first-child,:hover,:focus-visible) svg{background:var(--action);color:var(--on-action)}
@media(max-width:350px){.launch-grid button{font-size:12px}}
@media(prefers-reduced-motion:no-preference){
 @media(min-height:420px){html[data-skin] .market.bazaar dialog.launch[open]{overflow:visible}}
}
</style>
