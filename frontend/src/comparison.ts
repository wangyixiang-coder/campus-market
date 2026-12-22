import {nextTick,ref,type Ref} from 'vue'
import {ephemeral,float,play,quiet} from './motion'
import type {Item} from './listings'

export function useComparison(previewDialog:Ref<HTMLDialogElement|undefined>){
  const compared=ref<Item[]>([]),compareDialog=ref<HTMLDialogElement>()
  function openComparison(){
    const box=compareDialog.value
    box?.showModal()
    if(!box||quiet()||compared.value.length<2)return
    let delay=0
    for(const selector of ['b.price','span:first-of-type','span:nth-of-type(2)','small']){
      const cells=[...box.querySelectorAll('.comparison>div>'+selector)]
      if(new Set(cells.map(el=>el.textContent?.trim())).size<2)continue
      for(const cell of cells)play(cell,'compare-difference',[{backgroundColor:'#ffcf3300'},{backgroundColor:'#ffcf3370',offset:.28},{backgroundColor:'#ffcf3300'}],810,delay)
      delay+=105
    }
  }
  const included=(id:string)=>compared.value.some(i=>i.id===id)
  function compare(i:Item){
   if(included(i.id))compared.value=compared.value.filter(r=>r.id!==i.id)
   else if(compared.value.length<4){
     const art=previewDialog.value?.querySelector('.art:not(.low-res)')
     const from=art?.getBoundingClientRect()
     compared.value.push(i)
     void nextTick(()=>{
       const to=document.querySelector('.compare-btn')?.getBoundingClientRect()
       if(!art||!from?.width||!to||quiet())return
       const layer=float(art.cloneNode(true) as HTMLElement,document.body,from,'cover-flight compare-flight')
       const dx=to.x+to.width/2-from.x-12,dy=to.y+to.height/2-from.y-12
       ephemeral(layer,[{transform:'none'},{transform:'translate('+dx+'px,'+dy+'px) scale('+24/from.width+')',opacity:.35}],360,'compare-flight')
     })
    }
   if(!compared.value.length)compareDialog.value?.close()
   previewDialog.value?.close()
  }
  return {compared,compareDialog,openComparison,included,compare}
}
