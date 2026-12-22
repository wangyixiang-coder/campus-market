<script setup lang="ts">
import {ref} from 'vue'
import {api} from './api'
import {useConfirmation} from './feedback'
const {checked,confirmAction}=useConfirmation()
import {moneyPattern,useFormErrors} from './formErrors'
const props=defineProps<{id:string;price:string;target?:string|null;rent:boolean}>()
const emit=defineEmits<{saved:[price:string|null]}>()
const value=ref(props.target??''),busy=ref(false),error=ref('')
const validation=useFormErrors()
async function save(remove=false){
  if(busy.value)return
  const v=value.value.trim()
  if(!remove&&!validation.check({target:(!moneyPattern.test(v)||+v<=0||+v>=+props.price)&&'请输入低于现价的正金额，最多两位小数'}))return
  busy.value=true
  error.value=''
  try{
    const {targetPrice}=await api<{targetPrice:string|null}>('trade/favorites/'+props.id+'/target','PUT',{targetPrice:remove?null:v})
    value.value=targetPrice??''
    validation.clear()
    emit('saved',targetPrice)
    confirmAction(remove?'已恢复所有降价提醒':'到价提醒已设置')
  }catch(e){error.value=(e as Error).message}
  finally{busy.value=false}
}
</script>
<template>
 <details class="xy-callout target-price">
  <summary>到价提醒{{target?' · ¥'+target+(rent?'/天':'')+(+price<=+target?' · 已到价':''):' · 设置期望价'}}</summary>
  <form class="listing-form" @submit.prevent="save()">
   <label>期望价（元{{rent?'/天':''}}）<input v-model="value" inputmode="decimal" maxlength="11" :disabled="busy" v-bind="validation.field('target')" @input="validation.clear()" placeholder="低于当前标价"></label>
   <small :id="validation.id('target')" role="alert">{{validation.messages.target||error}}</small>
   <small>设置后仅在价格从上方降至期望价或更低时提醒。可在消息的「降价」中查看。</small>
   <div class="xy-line"><button class="publish" :class="{confirmed:checked}" :aria-busy="busy" :disabled="busy"><span class="submit-text">保存期望价</span></button><button v-if="target" type="button" :disabled="busy" @click="save(true)">取消到价提醒</button></div>
  </form>
 </details>
</template>
<style scoped>summary{cursor:pointer;font-weight:650}form{padding-top:10px}small:empty{display:none}</style>
