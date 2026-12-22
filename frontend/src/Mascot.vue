<script setup lang="ts">
import {ref,onMounted,onUnmounted} from 'vue'
import {play,quiet} from './motion'
const props=defineProps<{catching?:boolean;peek?:boolean;reading?:boolean;thinking?:boolean;waiting?:boolean;mode?:'loading'|'chat'|'love'|'done'|'search'|'welcome'|'confused'|'logo'|'hug'|'offline'|'highfive'}>()
const mark=ref<SVGElement>()
const occasion=ref('')
onMounted(()=>{
  if(props.mode!=='logo')return
  const logo=mark.value!,button=logo.closest('button')
  const events=new AbortController(),{signal}=events
  const eyes=logo.querySelector<SVGElement>('.eyes')!
  const arm=logo.querySelector('.catch-arm')!
  let away=0
  const today=new Date(Date.now()+8*3600000)
  const month=today.getUTCMonth()+1,day=today.getUTCDate()
  const special=month===1&&day===1?'元旦':month===6&&day>=15?'毕业季':month===9&&day<=10?'开学季':month===12||month<=2?'冬日':month>=6&&month<=8?'夏日':''
  function greet(){
    if(quiet()||props.reading||props.waiting)return
    play(eyes,'blink',[{scale:'1 1'},{scale:'1.28 .1'},{scale:'1 1'}],185)
    if(!special||occasion.value)return
    const key='xyj:season:'+today.toISOString().slice(0,10)
    try{if(!sessionStorage.getItem(key)){occasion.value=special;sessionStorage.setItem(key,'1')}}catch{}
  }
  function sway(){
    if(quiet())return
    for(const [i,part] of ['.handle','.catch-arm','.spark'].entries()){
      const el=logo.querySelector(part)
      if(el)play(el,'sway',[{rotate:'0deg'},{rotate:(i===1?-25:18)+'deg'},{rotate:'-7deg'},{rotate:'0deg'}],520,65+i*52)
    }
  }
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){away=Date.now();return}
    if(away&&Date.now()-away>60000&&!quiet())play(arm,'greet',[0,-46,-19,-48,0].map(d=>({rotate:d+'deg'})),750)
    away=0
  },{signal})
  window.addEventListener('xyj:message',()=>{
    if(quiet())return
    play(logo.querySelector('.mail')!,'mail',[{opacity:0,scale:.3},{opacity:1,scale:1.08,offset:.18},{opacity:1,scale:1,offset:.78},{opacity:0,scale:.6}],960)
    play(logo.querySelector('.spark')!,'star-hide',[{opacity:1},{opacity:0,offset:.1},{opacity:0,offset:.8},{opacity:1}],960)
  },{signal})
  let clicks:number[]=[],frame=0,px=0,py=0
  button?.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse')greet()},{signal})
  button?.addEventListener('focus',()=>{if(button.matches(':focus-visible'))greet()},{signal})
  button?.addEventListener('pointerdown',e=>{if(e.pointerType!=='mouse')greet()},{signal})
  button?.addEventListener('pointermove',e=>{
    if(e.pointerType!=='mouse'||quiet()||props.reading)return
    px=e.clientX;py=e.clientY
    if(frame)return
    frame=requestAnimationFrame(()=>{
      frame=0
      const box=logo.getBoundingClientRect()
      const x=px-box.left-box.width/2,y=py-box.top-box.height/2
      const k=3.5/Math.max(18,Math.hypot(x,y))
      eyes.style.translate=x*k+'px '+y*k+'px'
    })
  },{signal,passive:true})
  function centerEyes(){cancelAnimationFrame(frame);frame=0;eyes.style.removeProperty('translate')}
  window.addEventListener('blur',centerEyes,{signal})
  button?.addEventListener('pointerleave',centerEyes,{signal})
  window.addEventListener('xyj:welcome-end',()=>{
    sway()
    if(!quiet())play(logo,'landing',[{scale:'1'},{scale:'1.13 .82',translate:'0 3px'},{scale:'.96 1.07'},{scale:'1'}],430)
  },{signal})
  window.addEventListener('xyj:catch',()=>{
    if(quiet())return
    play(logo.querySelector('.bag')!,'bag-fill',[{scale:1},{scale:'1.14 1.08'},{scale:'.97 1.03'},{scale:1}],435,400)
    play(arm,'reach',[{rotate:'0deg'},{rotate:'-48deg'},{rotate:'-27deg'},{rotate:'0deg'}],560,160)
    play(logo.querySelector('.caught')!,'caught',[{opacity:0,scale:0},{opacity:1,scale:1.15},{opacity:1,scale:1},{opacity:0,scale:.5}],610,310)
  },{signal})
  button?.addEventListener('click',()=>{
    if(quiet())return
    const now=performance.now()
    clicks=clicks.filter(t=>now-t<1100)
    clicks.push(now)
    const spin=clicks.length===3
    if(spin)clicks=[]
    if(spin&&Math.random()<.66){
      const sign=Math.random()<.5?1:-1
      play(logo,'hop',[{scale:1},{scale:'1.15 .78'},{translate:sign*6+'px -11px',rotate:sign*24+'deg',scale:1.1},{translate:'0 0',scale:1,rotate:'0deg'}],590)
      return
    }
    play(logo,'hop',spin?[{rotate:'0deg'},{translate:'0 -7px',rotate:'190deg'},{rotate:'366deg'},{rotate:'360deg'}]:
      [{translate:'0 0'},{translate:'0 -6px',rotate:'-6deg'},{translate:'0 1px',scale:'1.06 .93'},{translate:'0 0'}],spin?720:385)
    sway()
  },{signal})
  detach=()=>{events.abort();cancelAnimationFrame(frame)}
})
let detach=()=>{}
onUnmounted(()=>detach())
</script>
<template>
<svg ref="mark" :class="mode==='logo'?'brand-mark':'buddy'" :data-mood="mode" :data-peek="peek||undefined" :data-read="reading||undefined" :data-season="occasion||undefined" :data-waiting="waiting||undefined" :data-thinking="thinking||undefined"  :viewBox="mode==='logo'?'4 -14 148 148':'0 0 156 120'" aria-hidden="true">
  <title>集宝</title>
  <rect v-if="mode==='logo'" x="4" y="-14" width="148" height="148" rx="43" fill="#fff1a2"/>
  <ellipse cx="77" cy="108" rx="50" ry="6" fill="#b47c17" opacity=".15"/>
  <g class="bag" stroke="#463416" :stroke-width="mode==='logo'?5.5:4" stroke-linecap="round" stroke-linejoin="round">
    <path class="open-arms" v-if="mode!=='hug'&&mode!=='logo'" :d="mode==='highfive'?'M44 66Q16 82 14 65M109 66Q142 60 146 31':'M44 66Q16 64 16 43M109 66Q132 82 140 59'" fill="none"/>
    <g v-if="mode==='logo'">
      <path d="M44 66Q16 64 16 43" fill="none"/>
      <path class="catch-arm" d="M109 66Q132 82 140 59" fill="none"/>
      <path class="caught" d="M130 46C98 25 123 14 130 25C140 12 160 27 130 46Z" fill="#ff6360"/>
    </g>
    <path class="leg" d="M60 93l-5 12h-8" fill="none"/><path class="leg other" d="M92 93l6 12h8" fill="none"/>
    <path class="handle" d="M54 42V30a21 21 0 0 1 42 0v12" fill="none"/>
    <path d="M40 35Q40 30 49 30h54q8 0 9 9l6 47Q119 97 108 97H42q-10 0-9-11Z" fill="#ffda32"/>
    <path d="M43 37h66" stroke="#fff1a2" stroke-width="5"/>
    <g v-if="mode==='welcome'" class="bag-mouth" :class="{catching}">
      <ellipse cx="76" cy="36" rx="33" ry="7" fill="#88531f"/>
      <g class="schoolbook" stroke-width="3">
        <path d="M57 31V10q10-4 19 2 11-6 19-2v21q-10-4-19 2-9-5-19-2Z" fill="#fffde7"/>
        <path d="M76 12v21M62 16l8 1m12 0 8-1" stroke="#488b84"/>
      </g>
    </g>
    <path d="M48 83q26 15 57 0" fill="none" stroke="#efb023"/>
    <g fill="none">
      <path v-if="mode==='love'" d="M51 57q6-10 13 0m22 0q6-10 13 0M64 67q11 21 22 0Z" fill="#fff9da"/>
      <g v-else-if="mode==='search'">
        <circle cx="60" cy="56" r="7" fill="#fff9da"/><circle cx="90" cy="56" r="7" fill="#fff9da"/>
        <path d="M63 55v2m30-2v2M72 73h7"/>
      </g>
      <path v-else-if="mode==='chat'" d="M52 55q5 10 12 0m27-2v6M66 69q10 14 20 0"/>
      <g v-else-if="mode==='confused'">
        <path d="M50 54l10-6m26 0 11 4M60 57v3m28-4v4M68 75q7-8 14-2"/>
        <path d="M117 17a10 10 0 1 1 16 9q-6 4-6 9m0 8v1" stroke="var(--accent)"/>
      </g>
      <path v-else-if="mode==='offline'" d="M51 50l11-6m27 0 10 6M58 54v4m35-4v4M65 74q10-14 21 0"/>
      <g v-else><path class="eyes" d="M58 53v5m35-5v5"/><path d="M65 68q10 14 21 0"/></g>
    </g>
    <g v-if="mode==='logo'&&reading" class="search-lens"><circle cx="101" cy="56" r="18" fill="#fff8"/><path d="m114 69 15 16" stroke-width="8"/></g>
    <path v-if="mode==='logo'" class="spark" d="m122 14 3 9 10 3-10 3-3 9-3-9-9-3 9-3Z" fill="#fff3b1"/>
    <g v-if="mode==='logo'" class="nightcap" stroke-width="4">
      <path d="M44 25Q63 -17 111 6L126 18L101 13L104 24Z" fill="#8176d3"/>
      <rect x="41" y="21" width="68" height="11" rx="5" fill="#fff6cf"/>
      <circle cx="127" cy="19" r="8" fill="#fff6cf"/>
    </g>
    <g v-if="mode==='logo'" class="mail"><path d="M105 8h38v25h-17l-10 8v-8h-11Z" fill="#fff"/><path d="M116 20h16"/></g>
    <g v-if="occasion" class="season">
      <path v-if="occasion==='毕业季'" d="M49 8 78-5 106 8 78 22Z M103 9v18" fill="#604725"/>
      <path v-else-if="occasion==='开学季'" d="M51 10Q65 6 77 14Q90 6 104 10V33Q89 27 77 35Q63 27 51 33ZM77 14V35" fill="#fff"/>
      <g v-else-if="occasion==='冬日'"><path d="M45 23Q54-6 76 2q23-6 30 21Z" fill="#ed6748"/><rect x="44" y="19" width="64" height="12" rx="6" fill="#fff"/><circle cx="76" cy="-1" r="8" fill="white"/></g>
      <path v-else-if="occasion==='夏日'" d="M47 24Q55-5 78 4q21 0 26 20l24 7H39Z" fill="#60ceed"/>
      <path v-else d="M76 -7V8M51 0l9 12M101 0l-9 12" stroke="#ed733a"/>
    </g>
    <path v-if="mode==='chat'" d="M105 10h38v24h-18l-9 7v-7h-11Z" fill="#fff"/>
    <path v-if="mode==='chat'" d="M115 22h18"/>
    <path v-else-if="mode==='love'" d="M126 38c-37-24-8-40 0-23 12-17 35 2 0 23Z" fill="#fa8051"/>
    <g v-else-if="mode==='hug'" fill="none"><path d="M76 110C20 79 65 66 76 84C87 66 132 79 76 110Z" stroke="#cd4729" stroke-width="5"/><path d="M34 67Q22 89 54 89M116 67Q130 89 98 89"/></g>
    <g class="lens" v-else-if="mode==='search'"><circle cx="119" cy="65" r="16" fill="#fff8dd"/><path d="m131 77 14 14"/></g>
    <path v-else-if="mode==='offline'" d="M117 17a10 10 0 1 1 16 9q-6 4-6 9m0 9v1" fill="none"/>
    <path v-else-if="mode==='done'" d="m112 20 7 7 18-18" fill="none"/>
    <path v-else-if="!['logo','confused','offline','highfive'].includes(mode||'')" d="m122 14 3 9 10 3-10 3-3 9-3-9-9-3 9-3Z" fill="#fff3b1"/>
  </g>
  <path d="M46 66h8m43 0h8" stroke="#ef9065" stroke-width="6" stroke-linecap="round"/>
  <g v-if="mode==='welcome'" class="cover-eyes" fill="#ffda32" stroke="#463416" stroke-width="4" stroke-linecap="round">
    <path d="M34 71Q27 57 49 49Q64 41 68 55Q69 64 56 64L42 76Z"/>
    <path class="peek-hand" d="M118 71Q125 57 103 49Q88 41 84 55Q83 64 96 64L110 76Z"/>
  </g>
</svg>
</template>
<style scoped>
.brand-mark[data-read] .eyes{translate:0 0!important}
.brand-mark[data-read] .catch-arm{opacity:0}
.search-lens{transform-box:fill-box;transform-origin:80% 80%}
@media(prefers-reduced-motion:no-preference){
 html:not([data-light-motion]) .search-lens{animation:lift-glass .26s ease-out}
 html:not([data-light-motion]) [data-mood=hug] .bag>g:last-child{transform-origin:76px 93px;animation:embrace .62s ease-out}
 @keyframes lift-glass{from{rotate:-36deg;scale:.2;opacity:0}}
 @keyframes embrace{0%{scale:.25}45%{scale:1.12}72%{scale:.94}}
}
.mail,.spark,.season{transform-box:fill-box;transform-origin:center}
.mail,.cover-eyes,.season{opacity:0}
.cover-eyes{translate:0 14px}
:global(.auth-form:has(.password-field:focus-within) .hello .cover-eyes){opacity:1;translate:0 0}
:global(.auth-form:has(.password-field:focus-within) .hello .open-arms){opacity:0}
.hello[data-peek] .peek-hand{translate:5px 13px}
@media(prefers-reduced-motion:no-preference){
 .cover-eyes,.open-arms,.peek-hand{transition:opacity .16s,translate .24s}
 .brand-mark .bag{transition:transform .24s}
 .brand-mark[data-read] .bag{transform:rotate(9deg) translate(4px,4px)}
 .brand-mark[data-read] .eyes{transform:translate(2px,3px)}
 .season{animation:festive 1.15s .06s both}
 [data-season=元旦] .spark{animation:sparkle .45s .08s 2 alternate}
 @keyframes festive{0%,100%{opacity:0;translate:0 -12px}22%,75%{opacity:1;translate:0 0}46%{rotate:-8deg}}
 @keyframes sparkle{to{rotate:85deg;scale:1.24}}
}
.nightcap{display:none}
html[data-skin=dark] .nightcap{display:block}
html[data-skin=dark] .spark{display:none}
.caught{opacity:0;transform-box:fill-box;transform-origin:center}
.catch-arm{transform-box:fill-box;transform-origin:left center}
.brand-mark .bag{transform-origin:76px 93px}
@media(prefers-reduced-motion:no-preference){
 .brand-mark .eyes{transition:translate .12s}
 .brand-mark[data-thinking] .bag{animation:think .5s .14s both}
 .brand-mark[data-waiting] .catch-arm{animation:wave .32s 1.6s 4 alternate}
 [data-mood=loading] .bag>path:first-child{animation:wave .32s 1.6s 4 alternate;transform-origin:75px 65px}
 .nightcap{animation:cap .42s ease-out}
 @keyframes think{to{rotate:-12deg}}
 @keyframes wave{to{rotate:-26deg}}
 @keyframes cap{from{translate:0 -26px;opacity:0}}
}
.buddy{display:block;width:118px;max-width:100%;margin:0 auto 12px}
.eyes,.handle,.leg,.lens{transform-box:fill-box;transform-origin:center}
.handle{transform-origin:center bottom}
.leg{transform-origin:center top}
@media(prefers-reduced-motion:no-preference){
 [data-mood=loading] .bag{animation:stride .34s ease-in-out infinite alternate}
 [data-mood=loading] .leg{animation:step .34s ease-in-out infinite alternate}
 [data-mood=loading] .other{animation-direction:alternate-reverse}
 .lens{animation:seek 1.25s ease-in-out 2 alternate}
 @keyframes seek{50%{transform:translate(-25px,-8px) rotate(13deg)}}
 @keyframes stride{to{translate:0 -4px}}
 @keyframes step{from{rotate:-37deg}to{rotate:37deg}}
}
.bag-mouth{opacity:0;transform-origin:76px 36px}
@media(prefers-reduced-motion:no-preference){
 .bag-mouth{animation:unfold .8s both}.schoolbook{transform-origin:76px 32px;animation:pop-book .78s ease-out both}
 .catching .schoolbook{animation:catch-book .5s ease-in both}.bag-mouth.catching{animation:unfold .54s both}
 @keyframes unfold{0%,100%{opacity:0;scale:1 .1}22%,76%{opacity:1;scale:1 1}}
 @keyframes pop-book{0%,10%,100%{scale:.2;opacity:0}50%{translate:0 -10px;rotate:-13deg;scale:1.2;opacity:1}}
 @keyframes catch-book{from{translate:0 -26px;rotate:20deg}to{translate:0 5px;scale:.12}}
}
</style>
