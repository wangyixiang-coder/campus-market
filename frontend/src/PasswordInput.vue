<script setup lang="ts">
import {ref} from 'vue'
import Strength from './Strength.vue'
const value=defineModel<string>({required:true})
defineProps<{label:string;fresh?:boolean;meter?:boolean;inputAttrs?:Record<string,string|undefined>}>()
const show=ref(false)
</script>
<template>
  <div class="pw"><label>{{label}}<input v-bind="inputAttrs" :type="show?'text':'password'" v-model="value" required minlength="8" maxlength="128" :autocomplete="fresh?'new-password':'current-password'"></label>
    <button type="button" :aria-label="(show?'隐藏':'显示')+label" :aria-pressed="show" @click="show=!show">{{show?'隐藏':'显示'}}</button>
  </div>
  <Strength v-if="meter" :value="value"/>
</template>
<style scoped>
.pw{position:relative}.pw input{padding-right:65px}.pw button{position:absolute;bottom:3px;right:4px;padding:0 10px;min-height:40px;margin:0!important;color:var(--mute);font-size:13px}
</style>
