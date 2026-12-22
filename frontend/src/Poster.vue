<script setup lang="ts">
import CopyIcon from './CopyIcon.vue'
import {useConfirmation} from './feedback'
import {address} from './access'
import {api} from './api'
import {ref} from 'vue'
import {amount,type Item} from './listings'
const props=defineProps<{item:Item}>()
const dialog=ref<HTMLDialogElement>(),poster=ref(''),notice=ref('')
const emit=defineEmits<{shared:[stats:Item]}>()
const url=ref('')
async function record(){
  try{emit('shared',await api<Item>('listings/'+props.item.id+'/share','POST',{}))}catch{}
}
async function build(){
  notice.value=''
  poster.value=''
  dialog.value?.showModal()
  url.value=''
  try{
    const info=await address()
    if(!info.url){notice.value='请先双击「启动手机访问.cmd」，再生成可在手机打开的海报。';return}
    url.value=new URL('/?item='+encodeURIComponent(props.item.id),info.url).href
  }catch{notice.value='暂时未能获取手机网址，请重试。';return}
  const QR=await import('qrcode-generator').then(mod=>mod.default).catch(()=>null)
  if(!QR){notice.value='二维码组件加载失败，可复制商品链接';return}
  const canvas=document.createElement('canvas')
  canvas.width=720;canvas.height=920
  const ctx=canvas.getContext('2d')!
  ctx.fillStyle='#ffda32';ctx.fillRect(0,0,720,920)
  ctx.fillStyle='#fffdf4';ctx.beginPath();ctx.roundRect(32,108,656,778,32);ctx.fill()
  ctx.fillStyle='#2b230e';ctx.font='bold 40px sans-serif';ctx.fillText('校易集',48,72)
  if(props.item.image){
    const image=new Image();image.src=props.item.image
    try{await image.decode();const r=Math.min(595/image.width,365/image.height)
      ctx.drawImage(image,360-image.width*r/2,320-image.height*r/2,image.width*r,image.height*r)
    }catch{notice.value='图片加载失败，可复制链接'}
  }else{
    ctx.font='bold 168px sans-serif';ctx.fillStyle='#ffc600';ctx.fillText('☺',275,370)
  }
  ctx.fillStyle='#211c10';ctx.font='bold 42px sans-serif';ctx.fillText(props.item.title,68,574,570)
  ctx.fillStyle='#be4613';ctx.fillText(amount(props.item),68,665,340)
  ctx.font='26px sans-serif';ctx.fillStyle='#5c4926';ctx.fillText(props.item.location,68,735,340)
  ctx.fillText('扫码查看详情',68,817)
  const qr=QR(0,'M');qr.addData(url.value);qr.make()
  const n=qr.getModuleCount(),k=Math.floor(232/(n+8))
  ctx.fillStyle='#fff';ctx.fillRect(416,612,240,240)
  ctx.fillStyle='#12110d'
  for(let i=0;i<n;i++)for(let j=0;j<n;j++)if(qr.isDark(i,j))ctx.fillRect(536-Math.floor(n*k/2)+j*k,732-Math.floor(n*k/2)+i*k,k,k)
  poster.value=canvas.toDataURL('image/png')
}
const {checked,confirmAction}=useConfirmation()
async function copy(){try{await navigator.clipboard.writeText(url.value);notice.value='';confirmAction('链接已复制');void record()}catch{notice.value=url.value}}
</script>
<template>
<button class="share-link" @click="build"><svg class="action-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14 21 3m-8 0h8v8M9 5H6a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-3"/></svg>分享商品</button>
<dialog v-sheet ref="dialog" class="poster">
  <button class="close" @click="dialog?.close()" aria-label="关闭分享">×</button>
  <div class="preview-poster" v-if="poster">
    <img :src="poster" alt="商品分享海报">
    <img v-for="n in 2" :key="n" aria-hidden="true" alt="" :src="poster">
  </div>
  <p v-if="url.startsWith('http:')">请在同一 Wi-Fi 或热点下打开</p>
  <p role="status">{{notice}}</p>
  <div class="pair" v-if="url"><button class="copy-action" :class="{copied:checked}" @click="copy"><CopyIcon :done="checked"/>复制链接</button><a v-if="poster" @click="record" download="校易集-商品海报.png" :href="poster">保存海报</a></div>
</dialog>
</template>
<style scoped>
.preview-poster{position:relative;width:fit-content;max-width:100%;margin:auto}
.poster .preview-poster img[aria-hidden]{display:none}
@media(prefers-reduced-motion:no-preference){
 .preview-poster img:first-child{animation:assemble-top .5s both}
 .poster .preview-poster img[aria-hidden]{position:absolute;inset:0;pointer-events:none;display:block;clip-path:polygon(0 56%,100% 56%,100% 100%,0 100%,0 94%,92% 94%,92% 65%,56% 65%,56% 94%,0 94%);animation:assemble-bottom .32s .08s both}
 .poster .preview-poster img:last-child{clip-path:inset(65% 8% 6% 56%);animation:assemble-code .28s .2s both;transform-origin:75% 80%}
 @keyframes assemble-top{0%{opacity:0;translate:0 -12px}0%,98%{clip-path:inset(0 0 44%)}52%,100%{opacity:1;translate:0 0}100%{clip-path:inset(0)}}
 @keyframes assemble-bottom{from{opacity:0;translate:-16px 0}to{opacity:1;translate:0 0}}
 @keyframes assemble-code{from{opacity:0;scale:.65}to{opacity:1;scale:1}}
}
.poster img{max-height:57dvh;max-width:100%;display:block;margin:0 auto 12px}.poster a{text-align:center;color:inherit}.poster p{line-height:1.6}.share-link{font-size:14px;min-height:36px}</style>
