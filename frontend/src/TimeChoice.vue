<script setup lang="ts">
import {computed} from 'vue'
const props=defineProps<{slots?:string[];inputAttrs?:Record<string,string|undefined>}>()
const model=defineModel<string>({required:true})
import {availableTimes} from './tradeTimes'
const options=computed(()=>availableTimes(props.slots))
</script>
<template>
<label v-if="slots?.length">卖家可约时段 · 未来两周（北京时间）
<select v-bind="inputAttrs" required v-model="model"><option value="">选择时间</option><option v-for="d in options" :key="d.value" :value="d.value">{{d.label}}</option></select></label>
<label v-else>见面时间<input v-bind="inputAttrs" v-model="model" type="datetime-local" required /></label>
</template>