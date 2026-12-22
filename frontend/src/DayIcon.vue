<script setup lang="ts">
defineProps<{light:'moon'|'dawn'|'sun'|'afternoon'}>()
</script>
<template>
  <svg class="day-icon" :data-light="light" width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true">
    <path v-if="light==='moon'" d="M20 15a9 9 0 0 1-11-12 9 9 0 1 0 11 12ZM17 3v6m-3-3h6" fill="#fff6ce"/>
    <path v-else-if="light==='dawn'" d="M2 16h20M6 20h12M6 16a6 6 0 1 1 12 0M12 3v3m-9 0 2 2m16-2-2 2"/>
    <g v-else>
      <circle cx="12" cy="12" r="5" fill="#fff6ce"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>
      <path v-if="light==='afternoon'" d="M9 21a3 3 0 1 1 1-6 5 5 0 0 1 9 1 2.5 2.5 0 1 1 0 5Z" fill="#fff6ce"/>
    </g>
  </svg>
</template>
<style scoped>.day-icon{margin-right:5px;flex:none}</style>
