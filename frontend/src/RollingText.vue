<script setup lang="ts">
import {ref,watch} from 'vue'
import {play,quiet} from './motion'
const props=defineProps<{text:string}>()
const line=ref<HTMLElement>()
watch(()=>props.text,(value,old)=>{
  if(!line.value||quiet())return
  const offset=old.length-value.length
  Array.from(line.value.children).forEach((el,n)=>{
    if(value[n]!==old[n+offset]&&/[0-9]/.test(value[n]))play(el,'digit',[{translate:'0 52%',opacity:.2},{translate:'0 0',opacity:1}],215)
  })
},{flush:'post'})
</script>
<template><span ref="line" class="rolling-text"><span v-for="(char,n) in text" :key="text.length-n">{{char}}</span></span></template>
<style scoped>
.rolling-text{white-space:nowrap;font-variant-numeric:tabular-nums}
.rolling-text>span{display:inline-block}
</style>
