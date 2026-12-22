<script setup lang="ts">
import {ref,watch,onUnmounted} from 'vue'
const props=defineProps<{value:number;compact?:boolean}>()
import {play,quiet} from './motion'
const meter=ref<HTMLElement>()
const displayed=ref(props.value)
let frame=0
watch(()=>props.value,(end,old)=>{
  if(!quiet()&&end-old>=Math.max(10,old*.2)){
    const icon=meter.value?.closest('.tile')?.querySelector('.rank svg')??meter.value?.parentElement?.querySelector('svg')
    if(icon)play(icon,'heat-jump',[{scale:1},{scale:'1.1 1.35',translate:'0 -3px',rotate:'-9deg'},{scale:1,translate:'0 0',rotate:'0deg'}],415)
  }
  cancelAnimationFrame(frame)
  if(quiet()){displayed.value=end;return}
  const start=displayed.value,at=performance.now()
  function tick(now:number){
    const t=Math.min(1,(now-at)/360)
    displayed.value=t===1?end:Math.round(start+(end-start)*(1-(1-t)**3))
    if(t<1)frame=requestAnimationFrame(tick)
  }
  frame=requestAnimationFrame(tick)
})
onUnmounted(()=>cancelAnimationFrame(frame))
</script>
<template><span ref="meter" class="heat-window"><span>{{compact&&displayed>=10000?(displayed/10000).toFixed(1)+'万':displayed}}</span></span></template>
<style scoped>
.heat-window{display:inline-block;overflow:hidden;vertical-align:bottom;font-variant-numeric:tabular-nums}
.heat-window>span{display:block}
</style>
