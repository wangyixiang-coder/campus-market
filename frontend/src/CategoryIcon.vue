<script setup lang="ts">
import type {categories} from './listings'
defineProps<{k:keyof typeof categories}>()
</script>
<template><svg aria-hidden="true" viewBox="0 0 24 24"><path :d="({TEXTBOOK:'M2 4l10 3 10-3v15l-10 3-10-3zM12 7v15',ELECTRONICS:'M2 4h20v13H2zM7 21h10M12 17v4',SPORTS:'M2 12a10 10 0 1 0 20 0a10 10 0 1 0-20 0M2 12h20M12 2v20M5 5q8 7 0 14M19 5q-8 7 0 14',LIVING:'M4 4h13v13q0 4-6 4t-7-4zM17 7q9 4 0 8',CREATIVE:'M4 17 17 4l4 4L8 21H4zM12 9l4 4',OTHER:'M2 7l10-5 10 5-10 5zM2 7v10l10 5 10-5V7M12 12v10'})[k]"/></svg></template>
<style scoped>
svg{width:17px;height:17px;margin-right:4px;vertical-align:middle;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linejoin:round;stroke-linecap:round}
</style>
