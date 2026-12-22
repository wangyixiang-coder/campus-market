<script setup lang="ts">
import RollingText from './RollingText.vue'
import HeatValue from './HeatValue.vue'
import type {Counts} from './listings'
defineProps<{item:Counts;compact?:boolean}>()
const compactNumber=(n:number)=>n>=10000?(n/10000).toFixed(1)+'万':n
</script>
<template>
  <span class="metrics" :class="{mini:compact}" :title="'浏览 '+item.viewCount+' · 收藏 '+item.favoriteCount+' · 热度 '+item.heat">
    <span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/></svg><span :class="{sr:compact}">浏览</span><RollingText :text="String(compact?compactNumber(item.viewCount):item.viewCount)"/></span>
    <span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21 4 13C-2 6 6 0 12 7c6-7 14-1 8 6Z"/></svg><span :class="{sr:compact}">收藏</span><RollingText :text="String(compact?compactNumber(item.favoriteCount):item.favoriteCount)"/></span>
    <b v-if="item.heat>=5" :class="{trending:item.heat>=20}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 2c1 7-8 8-6 15 2 7 14 6 15-2 0-4-2-7-4-8 1 3 0 4-1 5 0-4-1-7-4-10Z"/></svg><span :class="{sr:compact}">热度</span><HeatValue :value="item.heat" :compact="compact"/></b>
  </span>
</template>
<style scoped>
.metrics,.metrics>span,.metrics>b{display:flex;align-items:center;gap:4px;flex-wrap:wrap}
.metrics{justify-content:flex-start;gap:8px 18px;line-height:1.5;color:var(--mute);font-size:13px;font-variant-numeric:tabular-nums}
.metrics svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linejoin:round}
.metrics b{color:var(--price)}
.metrics>span,.metrics>b{flex-wrap:nowrap;white-space:nowrap}
.metrics svg{flex:none;stroke-linecap:round}
.metrics.mini{justify-content:space-between;font-size:12px;gap:5px;margin:0 0 9px}
.sr{position:absolute;height:1px;width:1px;overflow:hidden;clip-path:inset(50%)}
@media(max-width:660px){.metrics{font-size:12px;gap:6px 10px}.metrics.mini{font-size:11px;gap:3px}.metrics.mini svg{width:14px;height:14px}}
.trending svg{fill:color-mix(in srgb,currentColor 16%,transparent);transform-origin:50% 90%}
@media(prefers-reduced-motion:no-preference){
 html:not([data-light-motion]) .product:focus-visible .trending svg{animation:heat-flicker .46s ease-out}
 @media(hover:hover) and (pointer:fine){
   html:not([data-light-motion]) .product:hover .trending svg{animation:heat-flicker .46s ease-out}
 }
 @keyframes heat-flicker{35%{scale:.91 1.19;rotate:-9deg}68%{scale:1.07 .94;rotate:5deg}}
}
</style>
