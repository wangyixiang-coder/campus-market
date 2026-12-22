import {ref,watch,onUnmounted} from 'vue'

import {play,quiet,timing} from './motion'
import type {Draft} from './listings'
export const publishedCover=ref<Pick<Draft,'title'|'image'|'category'|'coverX'|'coverY'> & {id:string}>()
export const repeats=ref(1)
export const successText=ref('')
export const celebration=ref<'publish'|'deal'|'online'|'saved'|'auth'|''>('')
export function dismissSuccess(){clearTimeout(timer);successText.value='';publishedCover.value=undefined}
let timer=0,notifiedAt=0
export function notifySuccess(message:string,scene:typeof celebration.value=''){
  const now=performance.now()
  if(!scene&&!celebration.value&&successText.value&&now-notifiedAt<620&&successText.value!==message){
    const recent=[...new Set([...successText.value.split(' · '),message])].slice(-2).join(' · ')
    if(recent.length<=26)message=recent
  }
  notifiedAt=now
  repeats.value=successText.value===message&&celebration.value===scene?repeats.value+1:1
  celebration.value=scene
  clearTimeout(timer)
  successText.value=message
  if(scene!=='publish')publishedCover.value=undefined
  timer=window.setTimeout(dismissSuccess,2400)
}

// The accessible button name and the button dimensions stay unchanged during feedback.
export function useConfirmation(){
  const checked=ref(false)
  let reset=0
  function confirmAction(message:string){
    clearTimeout(reset)
    notifySuccess(message)
    checked.value=true
    reset=window.setTimeout(()=>checked.value=false,950)
  }
  onUnmounted(()=>clearTimeout(reset))
  return {checked,confirmAction}
}

export function usePageMotion(depth:()=>number,selector:string){
  watch(depth,(to,from)=>{
    const direction=Math.sign(to-from)
    if(quiet())return
    for(const el of document.querySelectorAll<HTMLElement>(selector)){
      if(el.classList.contains('hero-area')&&el.querySelector('.pinned'))continue
      const bounds=el.getBoundingClientRect()
      if(!bounds.width||bounds.top>innerHeight||bounds.bottom<0)continue
      const shift=Math.min(14,Math.max(0,bounds.left-1),Math.max(0,innerWidth-bounds.right-1))
      play(el,'page-motion',[{opacity:.62,translate:direction*shift+'px 0'},{opacity:1,translate:'0 0'}],timing.press)
    }
  },{flush:'post'})
}
