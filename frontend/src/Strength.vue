<script setup lang="ts">
import {computed} from 'vue'
const props=defineProps<{value:string}>()
const score=computed(()=>{
 const s=props.value
 if(s.length<8)return 0
 if(new Set(s).size<5||/^(password|123456|qwerty)/i.test(s))return 1
 const kinds=[/[0-9]/,/[a-z]/,/[A-Z]/,/[^a-z0-9]/i].filter(r=>r.test(s)).length
 return Math.min(3,1+Number(s.length>=12||kinds>=3)+Number(s.length>=16||kinds>=3&&s.length>=12))
})
</script>
<template>
  <div v-if="value" class="strength" role="status">
    <span v-for="n in 3" :key="n" :class="{on:n<=score}"></span>
    <small>{{['还需 '+(8-value.length)+' 位','较弱 · 建议使用更长的独立密码','中等','较强'][score]}}</small>
  </div>
</template>
<style scoped>
.strength{display:flex;align-items:center;gap:5px;margin:9px 0;color:var(--mute)}
.strength span{width:10%;height:5px;background:var(--line);border-radius:5px}
.strength .on{background:var(--action)}.strength:has(.on:nth-child(3)) .on{background:#2a9e75}
</style>
