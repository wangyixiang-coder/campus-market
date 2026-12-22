<script setup lang="ts">
import {ref,watch} from 'vue'
import {api} from './api'
import {amount,type Item,type Results} from './listings'
import {metres} from './geo'
import ItemArt from './ItemArt.vue'

const props=defineProps<{neighbors:{place:string;meters:number}[];query:string;exclude:string[]}>()
const emit=defineEmits<{view:[id:string]}>()
const goods=ref<{item:Item;meters:number}[]>([])
// Nearby previews keep all active filters. They never enter the selected point's results.
watch(()=>[props.query,JSON.stringify(props.neighbors)],(_,__,cleanup)=>{
  goods.value=[]
  const params=new URLSearchParams(props.query)
  if(!props.neighbors.length||params.has('feed'))return
  let active=true
  const delay=window.setTimeout(async()=>{
    const groups=await Promise.all(props.neighbors.map(async({place,meters})=>{
      const query=new URLSearchParams(params)
      query.set('place',place)
      query.set('exact','1')
      try{
        const data=await api<Results>('listings?'+query)
        return data.items.filter(i=>i.location.startsWith(place)).slice(0,2).map(item=>({item,meters}))
      }catch{return []}
    }))
    if(!active)return
    const shown=new Set(props.exclude)
    goods.value=groups.flat().filter(({item})=>{
      if(shown.has(item.id))return false
      shown.add(item.id)
      return true
    })
  },220)
  cleanup(()=>{active=false;clearTimeout(delay)})
},{immediate:true})
</script>
<template>
  <button v-for="{item,meters} in goods" :key="item.id" type="button" :title="item.location" @click="emit('view',item.id)">
    <ItemArt :item="item"/><span><small>距选点约 {{metres(meters)}}</small>{{item.title}}<b>{{amount(item)}}</b></span>
  </button>
</template>
<style scoped>
small{display:block;color:var(--mute);font-weight:400;font-size:11px}
</style>
