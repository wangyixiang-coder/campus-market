// Keep the composer and dialog controls in the visible part of the phone screen.
export function followKeyboard(){
  const root=document.documentElement
  const view=window.visualViewport
  let frame=0
  function measure(){
    cancelAnimationFrame(frame)
    frame=requestAnimationFrame(()=>{
      const el=document.activeElement
      const editing=el instanceof HTMLElement&&el.matches('input:not([type="checkbox"],[type="file"]),textarea,[contenteditable="true"]')
      root.classList.toggle('typing',editing)
      const lift=Math.max(0,innerHeight-(view?.height??innerHeight)-(view?.offsetTop??0))
      root.style.setProperty('--keyboard-height',(editing?lift:0)+'px')
      root.style.setProperty('--visible-height',(view?.height??innerHeight)+'px')
      root.style.setProperty('--visible-top',(view?.offsetTop??0)+'px')
      if(editing&&(view?.scale??1)===1&&!el.closest('.billboard.searching')&&matchMedia('(max-width: 760px)').matches){
        const box=el.getBoundingClientRect()
        const top=view?.offsetTop??0
        if(box.bottom>top+(view?.height??innerHeight)-18||box.top<top+12)el.scrollIntoView({block:'center',behavior:'instant'})
      }
    })
  }
  view?.addEventListener('resize',measure)
  view?.addEventListener('scroll',measure)
  window.addEventListener('resize',measure)
  window.addEventListener('pageshow',measure)
  window.addEventListener('orientationchange',measure)
  document.addEventListener('focusin',measure)
  document.addEventListener('focusout',measure)
  measure()
}
