import {onMounted,onUnmounted,type Directive} from 'vue'

const reduced=matchMedia('(prefers-reduced-motion: reduce)')
const device=navigator as Navigator & {deviceMemory?:number;connection?:EventTarget & {saveData?:boolean}}
const lightweight=()=>navigator.hardwareConcurrency<=2||(device.deviceMemory??8)<=2||!!device.connection?.saveData
export const quiet=()=>reduced.matches||lightweight()
export const timing={press:220,move:280,open:350,close:300} as const
const ease='cubic-bezier(.22,.72,.21,1)'
export function play(el:Element,id:string,frames:Keyframe[],duration:number,delay=0){
  if(quiet()||!el.animate)return
  for(const a of el.getAnimations())if(a.id===id){
    // Continue from the rendered pose on repeated input, even during a delay.
    const style=getComputedStyle(el),start={...frames[0]}
    for(const key of ['scale','rotate','transform','translate','opacity','width','clipPath','borderRadius']){
      if(frames.some(frame=>key in frame))start[key]=style.getPropertyValue(key.replace(/[A-Z]/g,c=>'-'+c.toLowerCase()))
    }
    frames=[start,...frames.slice(1)]
    delay=0
    a.cancel()
  }
  return el.animate(frames,{duration,delay,easing:ease,id,fill:'backwards'})
}
export function shake(control:Element){
  play(control,'invalid',[0,-4,4,-2,2,0].map(x=>({translate:x+'px 0'})),260)
}

// Popovers keep a flight above a modal without changing its scroll area or focus.
export function float(el:Element,host:Element,rect:DOMRect,kind:string){
  const box=document.createElement('div')
  box.setAttribute('aria-hidden','true')
  box.className='motion-layer '+kind
  Object.assign(box.style,{top:rect.top+'px',left:rect.left+'px',width:rect.width+'px',height:rect.height+'px'})
  box.append(el)
  if(typeof box.showPopover==='function')box.popover='manual'
  host.append(box)
  if(box.popover&&box.isConnected){
    try{box.showPopover()}catch{box.removeAttribute('popover')}
  }
  return box
}
export function ephemeral(el:HTMLElement,frames:Keyframe[],duration:number,id:string){
  const a=play(el,id,frames,duration)
  if(!a)return el.remove()
  a.onfinish=a.oncancel=()=>el.remove()
}
const onScreen=(b:DOMRect)=>b.width&&b.height&&b.bottom>0&&b.top<innerHeight
export function coverFlight(card:Element|undefined,detail:HTMLDialogElement,back=false,scrollDelta=0){
  const art=card?.querySelector('.cover .second-shot')??card?.querySelector('.cover .art:not(.low-res),.visual .art:not(.low-res)')
  const hero=detail.querySelector('.detail>.art:not(.low-res),.detail>.enlarge .art')
  if(quiet()||!art||!hero)return
  const previousFlight=document.querySelector<HTMLElement>('.cover-flight')
  const ongoing=previousFlight?.dataset.listing===(card?.getAttribute('data-listing')||card?.getAttribute('data-id'))?previousFlight:null
  const currentRadius=ongoing&&getComputedStyle(ongoing).borderTopLeftRadius
  const from=(ongoing||(back?hero:art)).getBoundingClientRect(),to=(back?art:hero).getBoundingClientRect()
  if(back)to.y-=scrollDelta
  if(!onScreen(from)||!onScreen(to))return
  document.querySelectorAll('.cover-flight').forEach(el=>el.remove())
  if(card?.matches('.product')){
    const pairs=[
      [card.querySelector('.info>strong'),detail.querySelector('.detail-title')],
      [card.querySelector('.cost .price'),detail.querySelector('.detail-price .price')],
      [card.parentElement?.querySelector('.heart svg'),detail.querySelector('.sticky-actions button[aria-pressed] svg')]
    ]
    for(const [i,[small,large]] of pairs.entries()){
      if(!small||!large)continue
      const dest=back?small:large,begin=small.getBoundingClientRect(),end=large.getBoundingClientRect()
      if(!onScreen(begin)||!onScreen(end))continue
      const dir=back?-1:1
      const factor=i===2?begin.width/end.width:parseFloat(getComputedStyle(small).fontSize)/parseFloat(getComputedStyle(large).fontSize)
      const initial='translate('+(begin.x-end.x)*dir+'px,'+(begin.y-end.y-(back?scrollDelta:0))*dir+'px) scale('+Math.pow(factor,dir)+')'
      play(dest,'shared-info',[{transformOrigin:'top left',transform:initial,opacity:.35},{transformOrigin:'top left',transform:'none',opacity:1}],back?260:330,i*18)
    }
  }
  const copy=art.cloneNode(true) as HTMLElement
  if(copy instanceof HTMLImageElement){
    copy.classList.remove('second-shot')
    copy.classList.add('art')
    copy.removeAttribute('srcset')
    copy.loading='eager'
    copy.src=(art as HTMLImageElement).currentSrc||(art as HTMLImageElement).src
  }
  copy.style.backgroundColor=getComputedStyle(art).backgroundColor
  const smallRadius=getComputedStyle(art.closest('.cover,.visual')||art).borderTopLeftRadius
  const largeRadius=getComputedStyle(hero.closest('.enlarge')||hero).borderTopLeftRadius
  const duration=back?timing.close:timing.open
  const layer=float(copy,back?document.body:detail,to,'cover-flight')
  layer.dataset.listing=card?.getAttribute('data-listing')||card?.getAttribute('data-id')||''
  const transform='translate('+(from.left-to.left)+'px,'+(from.top-to.top)+'px) scale('+from.width/to.width+','+from.height/to.height+')'
  ephemeral(layer,[{transform,borderRadius:currentRadius||(back?largeRadius:smallRadius)},{transform:'none',borderRadius:back?smallRadius:largeRadius,opacity:1,offset:.86},{transform:'none',opacity:0}],duration,'cover')
  play(back?art:hero,'reveal-cover',[{opacity:0},{opacity:0,offset:.65},{opacity:1}],duration-15)
}
// Submitting may immediately unmount the button. Finish the check in its old bounds.
export function checkSubmit(form?:Element|null){
  const button=form?.querySelector('button.primary[aria-busy]')
  if(!button||quiet())return
  const rect=button.getBoundingClientRect()
  if(!onScreen(rect))return
  const box=float(document.createElement('i'),document.body,rect,'submit-done')
  const end=Math.max(0,(rect.width-rect.height)/2)
  ephemeral(box,[{clipPath:'inset(0 '+end+'px round 50px)'},{clipPath:'inset(0 '+end+'px round 50px)',opacity:1,offset:.53},{clipPath:'inset(0 0 round 14px)',opacity:0}],420,'submit-check')
}
export function flyHeart(origin?:HTMLElement){
  if(!origin?.isConnected||quiet())return
  const logo=document.querySelector('.brand-mark')
  const target=logo&&onScreen(logo.getBoundingClientRect())?logo:[...document.querySelectorAll('.mobile-saved svg,nav [aria-label="我的收藏"] svg,nav [data-saved]')].find(el=>onScreen(el.getBoundingClientRect()))
  if(!target)return
  const from=origin.getBoundingClientRect(),to=target.getBoundingClientRect()
  if(!onScreen(from))return
  const glyph=document.createElement('span')
  const art=origin.closest('.product-wrap,.detail,.viewer')?.querySelector('.art:not(.low-res)')
  if(art){
    glyph.className='flying-mini'
    glyph.append(art.cloneNode(true))
  }else glyph.textContent='♥'
  const layer=float(glyph,origin.closest('dialog')??document.body,new DOMRect(from.left+from.width/2-14,from.top+from.height/2-14,28,28),'heart-flight')
  const x=to.left+to.width/2-from.left-from.width/2,y=to.top+to.height/2-from.top-from.height/2
  const path=Array.from({length:19},(_,i)=>{
    const t=i/18,h=Math.sin(t*Math.PI)
    return {transform:'translate('+(t*x+Math.sign(innerWidth/2-from.x)*42*h)+'px,'+(t*y-Math.min(94,from.y*.48)*h)+'px) scale('+(1+.36*h-.6*t)+')',opacity:Math.min(1,5*(1-t))}
  })
  ephemeral(layer,path,450,'heart-arc')
  window.dispatchEvent(new Event('xyj:catch'))
  play(target,'catch-heart',[{scale:'1'},{scale:'1.14'},{scale:'1'}],220,365)
}

// Keep the selected button in the natural layout, including mobile display:contents grids.
export const vCapsule:Directive<HTMLElement,string>={
  beforeUpdate(el,{value,oldValue}){
    if(value===oldValue||quiet())return
    const button=el.querySelector('[aria-pressed=true]')
    if(!button)return
    const from=button.getBoundingClientRect()
    // Sample the moving capsule, even when a second selection interrupts it.
    if(button.classList.contains('moving-pill')){
      const transform=getComputedStyle(button,el.matches('.sort-group')?'::after':'::before').transform
      if(transform!=='none'){
        const matrix=new DOMMatrixReadOnly(transform)
        from.x+=matrix.e
        from.width*=matrix.a
      }
    }
    previous.set(el,from)
  },
  updated(el){
    const from=previous.get(el)
    previous.delete(el)
    const active=el.querySelector<HTMLElement>('[aria-pressed=true]')
    if(!from||!active)return
    const to=active.getBoundingClientRect()
    if(!to.width||!from.width)return
    // A wrapped tab should settle in its own row without sweeping across other labels.
    if(Math.abs(from.top-to.top)>to.height*.6){
      play(active,'row-change',[{scale:.96,opacity:.7},{scale:1,opacity:1}],175)
      return
    }
    active.style.setProperty('--pill-start','translate('+(from.left-to.left)+'px,'+(from.top-to.top)+'px) scaleX('+from.width/to.width+')')
    active.classList.remove('moving-pill')
    void active.offsetWidth
    active.classList.add('moving-pill')
  }
}
const previous=new WeakMap<HTMLElement,DOMRect|undefined>()
// Measure before Vue changes a short button label, then animate to its natural width.
const widths=new WeakMap<HTMLElement,number>()
export const vFitLabel:Directive<HTMLElement,boolean>={
  beforeUpdate(el,{value,oldValue}){
    if(value===oldValue||quiet())return
    widths.set(el,el.getBoundingClientRect().width)
    for(const a of el.getAnimations())if(a.id==='fit-label')a.cancel()
  },
  updated(el){
    const from=widths.get(el)
    if(!from)return
    widths.delete(el)
    const to=el.getBoundingClientRect().width
    if(to&&Math.abs(to-from)>1)play(el,'fit-label',[{width:from+'px'},{width:to+'px'}],210)
  }
}
export function freezeTag(el:Element){
  if(!(el instanceof HTMLElement)||reduced.matches)return
  Object.assign(el.style,{left:el.offsetLeft+'px',top:el.offsetTop+'px',width:el.offsetWidth+'px'})
}
export function useEntrance(){
  function enter(){
    if(quiet())return
    for(const [i,selector] of ['.billboard:not(.pinned) form','.showcase','.explore-strip','.listing-grid:not(.skeleton)'].entries()){
      const el=document.querySelector('.bazaar '+selector)
      if(el)play(el,'home-entry',[{opacity:.68,translate:'0 6px'},{opacity:1,translate:'0 0'}],260,i*36)
    }
  }
  onMounted(()=>{
    if(document.querySelector('.welcome:not(.leaving)'))window.addEventListener('xyj:welcome-reveal',enter,{once:true})
    else enter()
  })
  onUnmounted(()=>window.removeEventListener('xyj:welcome-reveal',enter))
}

function explainDisabled(event:PointerEvent){
  if(!(event.target instanceof Element)||!event.isPrimary)return
  const button=event.target.closest<HTMLButtonElement>('button:disabled')
  if(!button)return
  const name=button.getAttribute('aria-label')||button.textContent?.trim()||'操作'
  const reason=button.dataset.reason||(button.classList.contains('heart')?'正在更新收藏，请稍候':
    button.closest('.item-editor')?.querySelector('.upload [aria-busy=true]')?'照片正在处理，请稍候':
    button.matches('[aria-busy=true]')?'正在处理「'+name+'」，请勿重复操作':'请等待当前操作完成后再试')
  document.querySelectorAll('.disabled-note').forEach(n=>n.remove())
  const note=document.createElement('div')
  note.className='disabled-note'
  note.setAttribute('role','status')
  note.textContent=reason
  const b=button.getBoundingClientRect()
  note.style.top=Math.max(8,b.top>75?b.top-58:Math.min(innerHeight-70,b.bottom+5))+'px'
  if(typeof note.showPopover==='function')note.popover='manual'
  ;(button.closest('dialog')??document.body).append(note)
  if(note.popover)note.showPopover()
  setTimeout(()=>note.remove(),2100)
}
export function scatterHeart(icon:Element,reverse=false){
  const rect=icon.getBoundingClientRect()
  if(!rect.width||quiet())return
  for(let i=0;i<6;i++){
    const dot=float(document.createElement('i'),icon.closest('dialog')??document.body,new DOMRect(rect.left+rect.width/2-2,rect.top+rect.height/2-2,4,4),'heart-dot')
    const path=[{opacity:1,translate:'0 0',scale:1},{translate:Math.sin(i*1.047)*19+'px '+Math.cos(i*1.047)*17+'px',opacity:0,scale:.45}]
    ephemeral(dot,reverse?path.reverse():path,295,reverse?'restore-dot':'unsave-dot')
  }
}
// Keep stacked dialogs in opening order, including siblings teleported to body.
function watchDialogs(){
  let stack:HTMLDialogElement[]=[]
  function reorder(){
    stack=stack.filter(d=>d.isConnected&&d.open)
    if(stack.length<2)observer.disconnect()
    stack.forEach((d,i)=>d.classList.toggle('under-dialog',i<stack.length-1))
  }
  document.addEventListener('beforetoggle',event=>{
    const dialog=event.target
    if(!(dialog instanceof HTMLDialogElement))return
    stack=stack.filter(d=>d!==dialog)
    dialog.classList.remove('under-dialog')
    if((event as ToggleEvent).newState==='open')stack.push(dialog)
    queueMicrotask(reorder)
  },true)
  const observer=new MutationObserver(reorder)
  document.addEventListener('toggle',e=>{
    if(!(e.target instanceof HTMLDialogElement))return
    observer.disconnect()
    // Only monitor removals while another dialog is underneath.
    if(stack.length>1)observer.observe(document.body,{subtree:true,childList:true})
  },true)
}
export function installMotion(){
  watchDialogs()
  const waves=new WeakMap<Element,HTMLElement>()
  let magnet:HTMLElement|undefined
  function releaseMagnet(){
    magnet?.style.removeProperty('--mag-x');magnet?.style.removeProperty('--mag-y');magnet=undefined
  }
  let card:HTMLElement|undefined,frame=0
  function resetTilt(){
    card?.style.removeProperty('--pitch')
    card?.style.removeProperty('--yaw')
    card=undefined
  }
  function resetHover(){
    cancelAnimationFrame(frame)
    resetTilt()
    releaseMagnet()
  }
  document.addEventListener('pointermove',e=>{
    if(quiet()||e.pointerType!=='mouse'||e.buttons||!(e.target instanceof Element))return resetHover()
    const target=e.target
    cancelAnimationFrame(frame)
    frame=requestAnimationFrame(()=>{
      const product=target.closest<HTMLElement>('button.product[data-listing]')
      if(card!==product)resetTilt()
      if(product&&product.isConnected){
        const box=product.parentElement!.getBoundingClientRect()
        card=product
        const turn=(v:number)=>Math.max(-1.15,Math.min(1.15,(v-.5)*2.3))+'deg'
        product.style.setProperty('--pitch',turn(1-(e.clientY-box.top)/box.height))
        product.style.setProperty('--yaw',turn((e.clientX-box.left)/box.width))
      }
      const button=target.closest<HTMLElement>('button:is(.primary,.publish,.nav-add,.camera,.search-switch,.talk):enabled')
      if(button!==magnet)releaseMagnet()
      if(!button?.isConnected)return
      const b=button.getBoundingClientRect()
      if(!b.width||!b.height)return
      magnet=button
      button.style.setProperty('--mag-x',((e.clientX-b.x)/b.width-.5)*5+'px')
      button.style.setProperty('--mag-y',((e.clientY-b.y)/b.height-.5)*4+'px')
    })
  },{passive:true})
  window.addEventListener('blur',resetHover)
  window.addEventListener('scroll',resetHover,{passive:true})
  document.addEventListener('pointerdown',resetHover,true)
  document.addEventListener('pointerout',e=>{if(!e.relatedTarget)resetHover()})
  document.addEventListener('pointerdown',explainDisabled,true)
  function updateMotion(){
    if(quiet()){document.documentElement.dataset.lightMotion='true';resetHover()}
    else delete document.documentElement.dataset.lightMotion
  }
  reduced.addEventListener('change',updateMotion)
  device.connection?.addEventListener('change',updateMotion)
  updateMotion()
  document.addEventListener('click',event=>{
    if(quiet()||!event.detail||!(event.target instanceof Element))return
    const button=event.target.closest<HTMLElement>('button:is(.primary,.publish,.clean,.talk,.trade-actions button,.pair button,.sections button,.feed-tabs button,.billboard button,.launch-grid button)')
    if(!button||button.matches(':disabled,.showcase button,[aria-pressed]'))return
    const b=button.getBoundingClientRect()
    if(!b.width)return
    const x=Math.max(0,Math.min(b.width,event.clientX-b.left))
    const y=Math.max(0,Math.min(b.height,event.clientY-b.top))
    const radius=Math.hypot(Math.max(x,b.width-x),Math.max(y,b.height-y))
    const layer=float(document.createElement('i'),button.closest('dialog')??document.body,b,'tap-wave')
    waves.get(button)?.remove()
    waves.set(button,layer)
    layer.style.borderRadius=getComputedStyle(button).borderRadius
    ephemeral(layer,[{clipPath:'circle(0 at '+x+'px '+y+'px)',opacity:.36},{clipPath:'circle('+radius+'px at '+x+'px '+y+'px)',opacity:0}],timing.move,'tap')
  },true)
  document.addEventListener('focusin',event=>{
    const el=event.target
    if(!(el instanceof HTMLElement)||quiet()||!el.matches('textarea,input:not([type=checkbox],[type=radio],[type=range],[type=file],[type=color])')||el.matches('[aria-invalid=true]'))return
    const field=el.closest('.field,.billboard form')??el
    const rect=field.getBoundingClientRect()
    const layer=float(document.createElement('i'),field.closest('dialog')??document.body,rect,'field-ring')
    layer.style.borderRadius=getComputedStyle(field).borderRadius
    ephemeral(layer,[{clipPath:'inset(0 50%)'},{clipPath:'inset(0)',offset:.75},{opacity:0}],300,'focus-ring')
  })
}
