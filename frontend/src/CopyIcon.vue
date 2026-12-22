<script setup lang="ts">
defineProps<{done:boolean}>()
</script>
<template>
  <svg viewBox="0 0 24 24" aria-hidden="true" :class="{done}">
    <rect class="paper" x="3" y="3" width="12" height="12" rx="2"/>
    <rect class="paper front" x="9" y="9" width="12" height="12" rx="2"/>
    <path class="check" d="M4 12l5 5L20 6" pathLength="1"/>
  </svg>
</template>
<style scoped>
.check{stroke-dasharray:1;stroke-dashoffset:1;opacity:0}
.done .check{opacity:1;stroke-dashoffset:0}
.done .paper{translate:3px 3px;opacity:0}
.done .front{translate:-3px -3px}
@media(prefers-reduced-motion:no-preference){
 .paper{transition:translate .17s,opacity .12s}
 .done .paper{transition-delay:0s,.11s}
 .check{transition:stroke-dashoffset .2s,opacity .08s}
 .done .check{transition-delay:.14s,.14s}
}
</style>
