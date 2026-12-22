<script setup lang="ts">
import {ref,watch} from 'vue'
import {api} from './api'
import {amount,type Item} from './listings'
const props=defineProps<{id:string;sold?:boolean;exclude?:string[]}>()
defineEmits<{open:[id:string]}>()
const items=ref<Item[]>([])
watch(()=>props.id,async(id,_,cleanup)=>{
  let active=true
  cleanup(()=>{active=false})
  items.value=[]
  try{
    const data=await api<{items:Item[]}>('listings/similar/'+id)
    if(active)items.value=data.items.filter(i=>!props.exclude?.includes(i.id))
  }catch{}
},{immediate:true})
</script>
<template>
<section v-if="items.length" class="also">
  <b>{{sold?'商品已售出，看看同类在售':'再看看同类在售'}}</b>
  <button v-for="i in items" :key="i.id" @click="$emit('open',i.id)">{{i.title}} · {{amount(i)}} ›</button>
</section>
</template>
<style scoped>
.also{display:grid;gap:6px;background:var(--wash);padding:14px;margin-top:12px;border-radius:16px;font-size:14px}
.also button{text-align:left;overflow-wrap:anywhere;min-height:36px}
</style>
