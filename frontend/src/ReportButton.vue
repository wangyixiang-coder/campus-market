<script setup lang="ts">
import { api, ApiError } from './api'
import { ref } from 'vue'
const props = defineProps<{ name: string; listingId?: string; targetUserId?: string }>()
const emit = defineEmits<{ expired: [] }>()
const modal = ref<HTMLDialogElement>()
const reason = ref('')
const details = ref('')
const message = ref('')
const busy = ref(false)
const done = ref(false)
function open() {
  done.value = false
  reason.value = details.value = message.value = ''
  modal.value?.showModal()
}
async function send() {
  if (busy.value) return
  busy.value = true
  message.value = ''
  try {
    await api('reports', 'POST', {
      listingId: props.listingId, targetUserId: props.targetUserId,
      reason: reason.value, details: details.value.trim() || undefined,
    })
    done.value = true
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      modal.value?.close()
      emit('expired')
    } else message.value = (e as Error).message
  }
  finally { busy.value = false }
}
</script>
<template>
  <button class="report-link" type="button" @click="open"><slot/></button>
  <Teleport to="body">
    <div class="market report-layer">
      <dialog v-sheet ref="modal" aria-label="提交举报" @cancel="busy && $event.preventDefault()">
        <template v-if="done">
          <h2>举报已提交</h2>
          <p>点击右上角昵称，在「我的举报」中查看处理进度。</p>
          <button class="primary" @click="modal?.close()">知道了</button>
        </template>
        <form v-else class="listing-form" @submit.prevent="send">
          <h2>{{ listingId ? '举报商品' : '举报用户' }}</h2>
          <p>{{ name }}</p>
          <label>举报原因
            <select v-model="reason" required>
              <option disabled value="">请选择原因</option>
              <option v-for="r in ['虚假信息','疑似诈骗','违规物品','骚扰或辱骂','垃圾广告','其他']" :key="r">{{ r }}</option>
            </select>
          </label>
          <label>情况说明（选填）<textarea v-model="details" maxlength="1000" rows="4" placeholder="请描述发生的事情，避免填写个人隐私信息"></textarea></label>
          <p v-if="message" role="alert">{{ message }}</p>
          <div class="pair">
            <button type="button" :disabled="busy" @click="modal?.close()">取消</button>
            <button class="publish" :disabled="busy" :aria-busy="busy"><span class="submit-text">提交举报</span></button>
          </div>
        </form>
      </dialog>
    </div>
  </Teleport>
</template>
<style scoped>
.report-link{font-size:13px;color:var(--ink);margin-top:14px;padding:6px}
.market.report-layer{padding:0}
.report-layer p{margin:16px 0;line-height:1.6}
.pair{margin-top:20px}
</style>
