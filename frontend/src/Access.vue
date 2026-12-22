<script setup lang="ts">
import {ref,onUnmounted} from 'vue'
import {address,local} from './access'
const modal=ref<HTMLDialogElement>(),url=ref(''),fixed=ref(''),image=ref(''),hint=ref('')
const isSecure=window.isSecureContext
const prompt=ref<Event & {prompt?:()=>Promise<void>}>()
function remember(e:Event){e.preventDefault();prompt.value=e}
window.addEventListener('beforeinstallprompt',remember)
onUnmounted(()=>window.removeEventListener('beforeinstallprompt',remember))
async function open(){
  modal.value?.showModal()
  image.value=url.value=fixed.value=''
  hint.value='正在检查连接…'
  try{
    const info=await address()
    hint.value=info.url?'':'请在电脑项目目录双击「启动手机访问.cmd」，再刷新二维码。'
    if(!info.url)return
    url.value=info.url
    fixed.value=info.fixed||''
    const {default:QR}=await import('qrcode-generator')
    const qr=QR(0,'M')
    qr.addData(url.value)
    qr.make()
    image.value=qr.createDataURL(7,28)
  }catch{hint.value='连接中断，请重试。'}
}
</script>
<template>
<button class="phone-link" @click="open" aria-label="手机访问" title="手机访问">
  <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="3"/><path d="M10 18h4"/></svg><span>手机访问</span>
</button>
<dialog v-sheet ref="modal" class="phone-info">
  <button class="close" aria-label="关闭手机访问" @click="modal?.close()">×</button>
  <h2>{{local?'扫码逛校易集':'随时打开校易集'}}</h2>
  <p v-if="hint" role="status">{{hint}}</p>
  <template v-if="image">
    <img :src="image" alt="校易集手机访问二维码">
    <a :href="url">{{url}}</a>
    <p v-if="url.startsWith('http:')">手机和电脑请连接同一可信 Wi-Fi 或个人热点。</p>
    <p v-if="fixed">同网固定入口 <a :href="fixed">{{fixed}}</a>。若打不开，请使用上方二维码。</p>
  </template>
  <button v-if="local" class="clean" @click="open">刷新二维码</button>
  <button class="primary" v-if="prompt" @click="prompt.prompt?.();prompt=undefined">安装到桌面</button>
  <p v-else>在手机浏览器的分享或菜单中选择「添加到主屏幕」。{{!isSecure?'完整安装和离线启动需要 HTTPS。':''}}</p>
</dialog>
</template>
<style scoped>
.phone-link{display:flex;align-items:center;gap:5px;white-space:nowrap;font-size:14px;font-weight:650}
.phone-link svg{width:21px;fill:none;stroke:currentColor;stroke-width:1.8}
.phone-info{text-align:center;max-width:min(390px,92vw);line-height:1.7;overflow-wrap:anywhere}
.phone-info img{width:min(230px,92%);display:block;margin:12px auto;border-radius:18px}
.phone-info a{color:var(--ink);font-weight:700}
.phone-info p{font-size:14px;margin:14px 0;color:var(--mute)}
@media(max-width:1024px){.phone-link span{display:none}}
</style>
