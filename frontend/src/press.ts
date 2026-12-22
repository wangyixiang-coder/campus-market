import {quiet} from './motion'
import type {Directive} from 'vue'
// Cancel when scrolling. Consume the synthetic click following a long press.
type Hold=(target:Element,x:number,y:number)=>void
const dispose=new WeakMap<HTMLElement,()=>void>()
export const vHold:Directive<HTMLElement,Hold>={
  mounted(el,binding){
    let timer=0,x=0,y=0,block=0
    let ring:HTMLElement|undefined
    const stop=()=>{window.clearTimeout(timer);ring?.remove();ring=undefined}
    const down=(e:PointerEvent)=>{
      stop()
      if(!e.isPrimary||e.button!==0||(e.target as Element).closest('a,button')!==null&&(e.target as Element).closest('a,button')!==el)return
      block=0;x=e.clientX;y=e.clientY
      if(!quiet()){
        ring=document.createElement('i')
        ring.className='hold-ring'
        ring.setAttribute('aria-hidden','true')
        ring.style.left=x+'px';ring.style.top=y+'px'
        ;(el.closest('dialog')??document.body).append(ring)
      }
      timer=window.setTimeout(()=>{stop();block=Date.now()+850;callbacks.get(el)?.(e.target as Element,x,y)},480)
    }
    const move=(e:PointerEvent)=>{if(Math.hypot(e.clientX-x,e.clientY-y)>7)stop()}
    const click=(e:MouseEvent)=>{if(Date.now()<block){e.preventDefault();e.stopImmediatePropagation()}}
    const context=(e:MouseEvent)=>{if(Date.now()<block||!matchMedia('(hover:hover)').matches)e.preventDefault()}
    el.addEventListener('pointerdown',down)
    el.addEventListener('pointermove',move)
    el.addEventListener('pointerleave',stop)
    el.addEventListener('pointerup',stop)
    el.addEventListener('pointercancel',stop)
    el.addEventListener('click',click,true)
    el.addEventListener('contextmenu',context)
    dispose.set(el,()=>{
      stop()
      el.removeEventListener('pointerdown',down)
      el.removeEventListener('pointermove',move)
      el.removeEventListener('pointerleave',stop)
      el.removeEventListener('pointerup',stop)
      el.removeEventListener('pointercancel',stop)
      el.removeEventListener('click',click,true)
      el.removeEventListener('contextmenu',context)
    })
    callbacks.set(el,binding.value)
  },
  updated(el,binding){callbacks.set(el,binding.value)},
  unmounted(el){dispose.get(el)?.();dispose.delete(el);callbacks.delete(el)}
}
const callbacks=new WeakMap<HTMLElement,Hold>()
