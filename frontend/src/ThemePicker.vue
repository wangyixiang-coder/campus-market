<script setup lang="ts">
import {quiet} from './motion'
import {nextTick,ref,onMounted,onUnmounted} from 'vue'
import {density,fontSize,contrast} from './appearance'
const theme=defineModel<string>({required:true})
const menu=ref<HTMLDetailsElement>()
let revision=0
function switchTheme(event:Event){
  const select=event.target as HTMLSelectElement
  const next=select.value,version=++revision
  if(quiet()||!document.startViewTransition){theme.value=next;return}
  const b=select.getBoundingClientRect()
  const x=b.x+b.width/2,y=b.y+b.height/2
  const radius=Math.hypot(Math.max(x,innerWidth-x),Math.max(y,innerHeight-y))
  const root=document.documentElement
  root.style.setProperty('--theme-origin',x+'px '+y+'px')
  root.style.setProperty('--theme-radius',radius+'px')
  document.startViewTransition(async()=>{
    if(version===revision)theme.value=next
    await nextTick()
  })
}
function outside(e:Event){if(menu.value?.open&&!menu.value.contains(e.target as Node))menu.value.open=false}
function close(){
  if(!menu.value?.open)return
  menu.value.open=false
  menu.value.querySelector('summary')?.focus()
}
onMounted(()=>{document.addEventListener('pointerdown',outside);document.addEventListener('focusin',outside)})
onUnmounted(()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('focusin',outside)})
</script>
<template>
  <details class="skin" ref="menu" @keydown.esc.stop.prevent="close">
    <summary aria-label="外观与显示设置" title="外观与显示设置">
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
      <path v-if="theme==='dark'" d="M20 15A9 9 0 0 1 9 4a8.6 8.6 0 1 0 11 11Z"/>
      <g v-else-if="theme==='light'"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></g>
      <g v-else><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18Z" fill="currentColor" stroke="none"/></g>
    </svg>
    </summary>
    <div class="skin-menu">
      <label>主题<select aria-label="外观主题" :value="theme" @change="switchTheme"><option value="system">跟随系统</option><option value="light">明亮黄</option><option value="dark">深色黄</option></select></label>
      <label>卡片密度<select aria-label="卡片密度" v-model="density"><option value="comfortable">舒适</option><option value="compact">紧凑</option><option value="list">列表</option></select></label>
      <label>文字大小<select aria-label="文字大小" v-model="fontSize"><option value="normal">标准</option><option value="large">大字</option><option value="xlarge">特大</option></select></label>
      <label>对比度<select aria-label="颜色对比度" v-model="contrast"><option value="normal">标准</option><option value="high">高对比度</option></select></label>
    </div>
  </details>
</template>
<style scoped>
.skin{position:fixed;right:14px;bottom:18px;z-index:30;margin:0;display:block;background:var(--paper);border:1px solid var(--line);border-radius:50%;width:44px;height:44px;flex:none;box-shadow:var(--shadow)}
header .skin{position:relative;inset:auto;z-index:40}
header .skin-menu{bottom:auto;top:calc(100% + 8px)}
.skin[open] .skin-menu{width:min(244px,calc(100vw - 28px));max-height:calc(100dvh - 98px);overflow:auto;overscroll-behavior:contain}
.skin[open] .skin-menu label{font-size:.875rem;grid-template-columns:auto minmax(116px,1fr)}
.skin[open] .skin-menu select{min-height:42px}
.skin summary{display:grid;place-items:center;width:100%;height:100%;list-style:none;cursor:pointer;border-radius:50%}
.skin summary::-webkit-details-marker{display:none}
.skin summary:focus-visible{outline:3px solid #d69e00;outline-offset:2px}
.skin svg{width:20px;height:20px}
.skin-menu{position:absolute;right:0;bottom:52px;display:grid;gap:8px;width:190px;padding:12px;border:1px solid var(--line);border-radius:15px;background:var(--paper);box-shadow:0 12px 30px #3c2b0d1f}
.skin-menu label{display:grid;grid-template-columns:1fr 1fr;align-items:center;gap:8px;margin:0;font-size:12px;font-weight:650;color:var(--mute)}
.skin-menu select{min-width:0;width:100%;padding:7px;border:1px solid var(--line);border-radius:9px;background:var(--raised);color:var(--ink);font:inherit}
.skin:hover{background:var(--wash)}
@media(max-width:660px){.skin{width:40px;height:40px}.skin-menu{bottom:48px;width:180px}}
</style>
