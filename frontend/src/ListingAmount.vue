<script setup lang="ts">
import RollingText from './RollingText.vue'
import {computed} from 'vue'
import {amount,type Draft} from './listings'

const props=defineProps<{item:Pick<Draft,'zone'|'price'>}>()
const parts=computed(()=>amount(props.item).split('¥'))
const cost=computed(()=>parts.value[1]?.match(/^(\d+)(\.\d+)?(.*)$/))
</script>

<template>
  {{parts[0]}}<template v-if="parts.length>1"><span class="currency">¥</span><template v-if="cost"><RollingText :text="cost[1]"/><span v-if="cost[2]" class="fraction"><RollingText :text="cost[2]"/></span>{{cost[3]}}</template><template v-else>{{parts[1]}}</template></template>
</template>

<style scoped>
.fraction{font-size:.76em;font-variant-numeric:tabular-nums}
.currency{font-size:.72em;margin-right:.12em;font-weight:700}
</style>
