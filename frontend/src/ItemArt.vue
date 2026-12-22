<script setup lang="ts">
import {ref,watch,onUnmounted} from 'vue'
import {quiet} from './motion'
import {coverTone,queueArtwork} from './color'
import type { Draft } from './listings'
const loaded=ref(false),failed=ref(false)
const blended=ref(false)
let fade=0
const tint=ref('')
const real=ref<HTMLImageElement>()
function sample(e:Event){
  if(!props.skeleton||!props.item.image||props.showcase)return
  const img=e.target as HTMLImageElement
  queueArtwork(img,()=>{
    if(tint.value&&img.classList.contains('low-res'))return
    const tone=coverTone(img)
    if(!tone)return
    tint.value=tone
    img.closest<HTMLElement>('.product,.detail')?.style.setProperty('--tone',tone)
  })
}
function reveal(e:Event){
  sample(e)
  loaded.value=true
  clearTimeout(fade)
  if(!preview||!props.item.image?.startsWith('/api/media/')||matchMedia('(prefers-reduced-motion:reduce)').matches)blended.value=true
  else fade=window.setTimeout(()=>blended.value=true,300)
}
let retryTimer=0
function failedPhoto(){
  failed.value=true
  if(!props.retryable&&retryCount.value===0&&props.item.image?.startsWith('/api/media/')){
    retryTimer=window.setTimeout(()=>{if(navigator.onLine)retry()},900)
    window.addEventListener('online',retry,{once:true})
  }
}
function clearPhoto(){
  clearTimeout(fade)
  clearTimeout(retryTimer)
  window.removeEventListener('online',retry)
}
onUnmounted(clearPhoto)
const retryCount=ref(0)
const props=withDefaults(defineProps<{ priority?:boolean;showcase?:boolean;skeleton?:boolean;retryable?:boolean; item: Pick<Draft,"image"|"category"|"title"|"coverX"|"coverY"> & {id:string} }>(),{retryable:false})
// Behind the opaque splash, skip fetching and blurring a second copy of each cover.
let preview=true
watch(()=>props.item.image,image=>{
  preview=!quiet()&&(!image||!document.querySelector('.welcome:not(.leaving)'))
  real.value?.closest<HTMLElement>('.product,.detail')?.style.removeProperty('--tone')
  tint.value=''
  clearPhoto()
  blended.value=loaded.value=failed.value=false
  retryCount.value=0
},{immediate:true})
function source(size:'blur'|'small'){
  const image=props.item.image??''
  return image.startsWith('/api/media/')?image+'?size='+size+(retryCount.value?'&retry='+retryCount.value:''):image
}
function retry(){clearPhoto();blended.value=loaded.value=false;failed.value=false;retryCount.value++}
</script>
<template>
  <span v-if="skeleton&&item.image&&!blended&&!failed" aria-hidden="true" class="art-placeholder" :class="{tinted:tint,loaded}" :style="tint?{background:tint}:undefined"/>
  <img v-if="preview&&!blended&&!failed&&item.image?.startsWith('/api/media/')" :key="item.image+'-blur-'+retryCount" class="art low-res" @load="sample" :style="{objectPosition:(item.coverX??50)+'% '+(item.coverY??50)+'%'}" :src="source('blur')" loading="lazy" decoding="async" alt="" aria-hidden="true">
  <img ref="real" v-if="item.image&&!failed" :key="item.image+'-'+retryCount" class="art real" :class="{shimmer:!loaded}" :style="{backgroundColor:tint||undefined,objectPosition:(item.coverX??50)+'% '+(item.coverY??50)+'%'}" @load="reveal" @error="failedPhoto" :src="source('small')"
    :srcset="item.image.startsWith('/api/media/') ? source('small')+' 460w, '+item.image+(retryCount?'?retry='+retryCount:'')+' 1100w':undefined"
    :sizes="showcase?'(max-width: 660px) 65vw, 400px':'(max-width: 660px) 46vw, (max-width: 960px) 30vw, 228px'"
    :loading="priority?'eager':'lazy'" :fetchpriority="priority?'high':'auto'" decoding="async" alt="商品照片" />
  <svg v-else class="art" :class="item.category" viewBox="0 0 300 190" :aria-label="failed?'图片加载失败，显示分类插画':'分类插画'" role="img">
    <ellipse cx="150" cy="162" rx="82" ry="9" fill="#344236" opacity=".11"/>
    <g stroke-linejoin="round" stroke-linecap="round" stroke-width="4" stroke="#234a43" fill="#fff9e6">
      <g v-if="item.id === 'demo-listing-chair'">
        <path d="M96 58l99 104M213 86 99 163M72 98l66 49m58-94-75 84" fill="none" stroke-width="7"/>
        <path d="M73 86l70 17 72-16-56-12Z" fill="#ffb75f"/>
        <path d="M73 86l23-54 83 11-20 52Z" fill="#598f75"/>
        <path d="M76 80l84 11m-63-52 78 10" stroke="#fff0b2" stroke-width="3"/>
        <path d="M159 95l-53-9 37 21 70-18-30-9Z" fill="#97ba86"/>
      </g>
      <g v-else-if="item.category==='ELECTRONICS'&&/耳机|耳麦|蓝牙/.test(item.title)">
        <path d="M85 122V91a65 65 0 0 1 130 0v31" fill="none" stroke-width="15"/>
        <path d="M86 80a65 65 0 0 1 128 0" stroke="#ffd340" stroke-width="9" fill="none"/>
        <g v-for="side in [1,-1]" :key="side" :transform="'translate(150 0) scale('+side+' 1)'">
          <rect x="43" y="91" width="39" height="57" rx="18" fill="#73bdb7"/><rect x="36" y="85" width="21" height="70" rx="9" fill="#ffe172"/>
        </g>
        <path d="M143 108V77l23-6v28" fill="none"/><ellipse cx="136" cy="109" rx="7" ry="5" fill="#ff9965"/><ellipse cx="159" cy="100" rx="7" ry="5" fill="#ff9965"/>
      </g>
      <g v-else-if="item.category==='LIVING'&&/杯|水壶|保温/.test(item.title)">
        <path d="M177 77h18a23 23 0 0 1 0 46h-18" fill="none" stroke-width="11"/>
        <rect x="102" y="42" width="88" height="116" rx="21" fill="#ffd440"/>
        <rect x="99" y="32" width="94" height="27" rx="12" fill="#f9fff8"/>
        <path d="M126 91v5m39-5v5m-37 16q18 21 36 0" fill="none" stroke-width="6"/>
      </g>
      <g v-else-if="item.category==='CREATIVE'&&/画|笔|美术/.test(item.title)">
        <path d="M80 67h139l-17 88H96Z" fill="#ffda32"/>
        <g v-for="(tone,n) in ['#6fb6a4','#fd9767','#92c3ed']" :key="tone" :transform="'rotate('+(n-1)*20+' 149 132)'">
          <path d="M139 135V42l10-23 10 23v93Z" :fill="tone"/><path d="M139 42h20l-10-23Z" fill="#fff1cb"/>
        </g>
        <path d="M88 96h122l-8 59H96Z" fill="#ffda32"/><path d="M133 121q16 24 32 0" fill="none"/>
      </g>
      <g v-else-if="item.category === 'LIVING'">
        <path d="M142 98h16l8 48h-32Z" fill="#56a396"/>
        <rect x="103" y="143" width="94" height="18" rx="9" fill="#ffbe55"/>
        <circle cx="150" cy="78" r="60" fill="#79c1af"/><circle cx="150" cy="78" r="52"/>
        <path v-for="n in 3" :key="n" :transform="'rotate('+n*120+' 150 78)'" d="M150 78Q115 56 142 40C170 26 194 55 150 78Z" fill="#84cfbf" stroke-width="3"/>
        <circle cx="150" cy="78" r="12" fill="#ffbc5f"/>
      </g>
      <g v-else-if="item.category==='TEXTBOOK'">
        <g v-for="n in 3" :key="n" :transform="'translate('+(n===2?12:0)+' '+(163-n*40)+')'">
          <path d="M218 0H85a18 18 0 0 0 0 36h133Z" :fill="['','#ff9660','#64ad96','#f3bf57'][n]"/>
          <path d="M218 7H98a11 11 0 0 0 0 22h120q-7-11 0-22Z"/>
        </g>
        <path d="M113 96h16v36l-8-7-8 7Z" fill="#fd8351"/>
      </g>
      <g v-else-if="item.category==='ELECTRONICS'">
        <path d="M117 151 83 83l76-45" fill="none" stroke-width="10"/>
        <circle cx="83" cy="83" r="10" fill="#f3be57"/>
        <circle cx="158" cy="38" r="9" fill="#f3be57"/>
        <path d="M77 162a46 21 0 0 1 92 0Z" fill="#47897a"/>
        <g transform="rotate(-29 175 62)">
          <circle cx="173" cy="92" r="18" fill="#ffe587"/>
          <path d="M126 91h95l-15-42q-33-36-65 0Z" fill="#ffa65e"/>
          <path d="M141 89l11-29" stroke="#ffe9a5"/>
        </g>
        <path d="M186 125l-2 11m23-21 10 11m2-31 14 3" stroke="#e49a44"/>
      </g>
      <g v-else-if="item.category==='SPORTS'" transform="rotate(40 150 87)">
        <path d="M150 97v78" stroke-width="6"/><path d="M150 146v36" stroke-width="14"/>
        <ellipse cx="150" cy="58" rx="45" ry="53" fill="#ff9965"/>
        <ellipse cx="150" cy="58" rx="37" ry="45"/>
        <path d="M120 35h60m-66 15h72m-72 15h72m-66 15h60m-52-57v70m15-79v87m15-87v87m14-78v70" stroke="#75a896" stroke-width="2"/>
        <path d="M196 129l-4-39 34 8-15 36Z"/><circle cx="203" cy="133" r="10" fill="#fbb454"/>
      </g>
      <g v-else-if="item.category==='CREATIVE'">
        <g v-for="(color,n) in ['#ec8153','#64b4a7','#f9c553']" :key="color" :transform="'translate('+[65,151,109][n]+' '+(n===2?37:98)+')'">
          <path d="M12 20V4h18v16m17 0V4h18v16" :fill="color"/>
          <rect y="16" width="80" height="47" rx="5" :fill="color"/>
          <path d="M8 25h63" stroke="#fff" opacity=".45"/>
          <path d="M63 32v23" opacity=".15" stroke-width="16"/>
        </g>
      </g>
      <g v-else><path d="M61 64h15m-7-8v16m155 33h14m-7-7v14" stroke="#db9415"/><path fill="#ffda32" d="M85 62h130l8 95H77Z"/><path d="M119 76V58a31 31 0 0 1 62 0v18m-52 30q20 26 42 0m-44-20v4m46-4v4" fill="none"/></g>
    </g>
  </svg>
  <button v-if="retryable&&failed" type="button" class="art-retry" @click.stop="retry">重新加载照片</button>
</template>
<style scoped>
.art-placeholder{position:absolute;inset:0;border-radius:inherit;pointer-events:none;background:linear-gradient(105deg,var(--dim) 36%,var(--paper) 50%,var(--dim) 64%);background-size:300% 100%;z-index:0}
.art-placeholder.tinted{z-index:1;opacity:.35;animation:none}
.art-placeholder.loaded{opacity:0}
@media(prefers-reduced-motion:no-preference){.art-placeholder{transition:opacity .26s;animation:shine 1.15s linear 2}@keyframes shine{from{background-position:100% 0}to{background-position:0 0}}}
.art{width:100%;display:block;aspect-ratio:1.68;background:#fae7cb;object-fit:cover}
.LIVING{background:#e1f0e9}
.CREATIVE{background:#ffefd1}
.SPORTS{background:#e2ecf7}
.TEXTBOOK{background:#eae7fb}
.ELECTRONICS{background:#f9e5df}
.real{background:#f6f7f2}
@media(prefers-reduced-motion:no-preference){.real:not(.shimmer){animation:photo-in .27s ease-out}@keyframes photo-in{from{opacity:0}}
  html:not([data-light-motion]) .cover .real:not(.shimmer){animation-name:focus-photo}
  @keyframes focus-photo{from{opacity:.35;filter:blur(4px)}to{opacity:1;filter:none}}}
.art-retry{display:block;margin:8px auto 12px;min-height:40px;padding:8px 14px;border:1px solid var(--line);border-radius:12px;background:var(--dim);color:var(--ink);font-weight:650}
</style>
