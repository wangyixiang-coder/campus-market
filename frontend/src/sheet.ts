import type {Directive} from 'vue'

import {quiet} from './motion'
export function followGesture(dialog:HTMLDialogElement,x:number,y:number){
  if(quiet())return
  if(!dialog.classList.contains('pulling-sheet')){
    for(const a of dialog.getAnimations())if(a.id==='expand-preview'||a.id==='bubble-menu'||a instanceof CSSAnimation)a.cancel()
  }
  dialog.classList.add('pulling-sheet')
  dialog.style.setProperty('--veil',String(1-Math.min(.85,Math.abs(x)/dialog.offsetWidth+Math.abs(y)/240)))
  dialog.style.translate=x+'px '+y+'px'
}
export function releaseGesture(dialog?:HTMLDialogElement){
  if(!dialog)return
  dialog.classList.remove('pulling-sheet')
  dialog.style.removeProperty('--veil')
  dialog.style.removeProperty('translate')
}
// A separate handle leaves photos, maps and native scrolling free to handle their own gestures.
const dispose=new WeakMap<HTMLDialogElement,()=>void>()
export const vSheet:Directive<HTMLDialogElement>={
  mounted(dialog){
    const controller=new AbortController()
    const {signal}=controller
    const handle=document.createElement('div')
    handle.className='sheet-grip'
    handle.setAttribute('aria-hidden','true')
    dialog.prepend(handle)
    let pointer:number|undefined,origin=0,startX=0,offset=0,dirty=false,timer=0
    let lastAt=0,lastY=0,velocity=0
    let hint:HTMLElement|undefined
    const reset=()=>{
      pointer=undefined
      offset=0
      releaseGesture(dialog)
    }
    const clearHint=()=>{clearTimeout(timer);hint?.remove();hint=undefined}
    const mark=(e:Event)=>{
      if(e.target instanceof Element && e.target.closest('dialog')===dialog)dirty=true
    }
    dialog.addEventListener('input',mark,{signal})
    dialog.addEventListener('change',mark,{signal})
    dialog.addEventListener('close',()=>{reset();dirty=false;clearHint()},{signal})
    handle.addEventListener('pointerdown',e=>{
      if(!e.isPrimary||e.button!==0)return
      e.stopPropagation()
      clearHint()
      pointer=e.pointerId
      startX=e.clientX
      origin=lastY=e.clientY
      lastAt=e.timeStamp;velocity=0
      handle.setPointerCapture(e.pointerId)
    },{signal})
    handle.addEventListener('pointermove',e=>{
      if(pointer!==e.pointerId)return
      offset=Math.max(0,e.clientY-origin)
      if(Math.abs(e.clientX-startX)>offset+14){reset();return}
      const elapsed=e.timeStamp-lastAt
      if(elapsed>0)velocity=(e.clientY-lastY)/elapsed
      lastY=e.clientY;lastAt=e.timeStamp
      followGesture(dialog,0,offset<=74?offset*.8:59.2+176*(1-Math.exp(-(offset-74)/225)))
    },{signal})
    handle.addEventListener('pointerup',e=>{
      if(pointer!==e.pointerId)return
      const flick=offset>=32&&velocity>.72&&e.timeStamp-lastAt<90
      const dismiss=(offset>=74||flick) && e.clientY-origin>Math.abs(e.clientX-startX)
      reset()
      if(!dismiss||!dialog.open||dialog.querySelector('[aria-busy=true],dialog[open]'))return
      if(dirty||dialog.querySelector(':scope>.item-editor .draft')){
        hint=document.createElement('div')
        hint.className='sheet-hint'
        hint.setAttribute('role','status')
        hint.textContent='正在编辑，请用关闭或取消按钮退出'
        dialog.prepend(hint)
        timer=window.setTimeout(clearHint,2300)
        return
      }
      if(dialog.dispatchEvent(new Event('cancel',{cancelable:true})))dialog.close()
    },{signal})
    handle.addEventListener('lostpointercapture',reset,{signal})
    handle.addEventListener('pointercancel',reset,{signal})
    dispose.set(dialog,()=>{controller.abort();clearHint();handle.remove()})
  },
  unmounted(dialog){dispose.get(dialog)?.();dispose.delete(dialog)}
}
