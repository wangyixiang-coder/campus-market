import {ref,computed,type Ref} from 'vue'
import {ephemeral,float,quiet} from './motion'

export function usePhotoZoom(photos:Ref<string[]>,previewPic:Ref<string>,dialog:Ref<HTMLDialogElement|undefined>){
  const zoom=ref<HTMLDialogElement>()
  const movingPhoto=ref(false)
  const scale=ref(1),panX=ref(0),panY=ref(0)
  const zoomed=computed({get:()=>scale.value>1,set:(v:boolean)=>{scale.value=v?2:1;panX.value=panY.value=0}})
  let originX=0,originY=0,baseX=0,baseY=0,gap=0,baseScale=1,pinched=false
  const span=(t:TouchList)=>Math.hypot(t[0].clientX-t[1].clientX,t[0].clientY-t[1].clientY)
  function touchPhoto(e:TouchEvent){
    movingPhoto.value=true
    const t=e.touches
    originX=t[0].clientX;originY=t[0].clientY;baseX=panX.value;baseY=panY.value
    pinched=t.length>1
    if(pinched){gap=span(t);baseScale=scale.value;lastTap=0}
  }
  function movePhoto(e:TouchEvent){
    const t=e.touches
    if(t.length>1&&gap)scale.value=Math.min(5,Math.max(1,baseScale*span(t)/gap))
    const clamp=(d:number,size:number)=>Math.sign(d)*Math.min(Math.abs(d),size*(scale.value-1)/2)
    const box=e.currentTarget as HTMLElement
    if(zoomed.value||pinched){
      panX.value=clamp(baseX+t[0].clientX-originX,box.clientWidth)
      panY.value=clamp(baseY+t[0].clientY-originY,box.clientHeight)
    }else panY.value=Math.max(0,t[0].clientY-originY)
  }
  function endPhoto(e:TouchEvent){
    if(e.touches.length)return
    movingPhoto.value=false
    if(pinched||zoomed.value)return
    const dx=e.changedTouches[0].clientX-originX,dy=e.changedTouches[0].clientY-originY
    panY.value=0
    if(dy>85&&dy>Math.abs(dx))zoom.value?.close()
    else if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy))stepPhoto(dx>0?-1:1)
  }
  function stepPhoto(delta:number){
    const pics=photos.value
    if(!pics.length)return
    zoomed.value=false
    previewPic.value=pics[(pics.indexOf(previewPic.value)+delta+pics.length)%pics.length]
  }
  let lastTap=0
  function tapPhoto(){
    const time=Date.now()
    if(time-lastTap<320){zoomed.value=!zoomed.value;lastTap=0}
    else lastTap=time
  }
  function closePhoto(event:Event){
    if((event as ToggleEvent).newState!=='closed'||quiet()||!dialog.value?.open)return
    const img=zoom.value?.querySelector<HTMLImageElement>('.zoom-area img')
    const target=dialog.value.querySelector<HTMLImageElement>('.enlarge img')
    if(!img||!target||!img.naturalWidth)return
    const from=img.getBoundingClientRect(),to=target.getBoundingClientRect()
    if(!from.width||!to.width||to.bottom<0||to.top>innerHeight)return
    const copy=img.cloneNode() as HTMLImageElement
    copy.removeAttribute('style');copy.className='art';copy.style.objectFit='contain'
    const box=float(copy,dialog.value,to,'cover-flight photo-return')
    const start='translate('+(from.x-to.x)+'px,'+(from.y-to.y)+'px) scale('+from.width/to.width+','+from.height/to.height+')'
    ephemeral(box,[{transform:start},{transform:'none',offset:.87,opacity:1},{opacity:0}],290,'photo-return')
  }
  function showPhoto(){zoom.value?.showModal();lastTap=Date.now()}
  function resetZoom(){movingPhoto.value=zoomed.value=false;lastTap=0}
  return {zoom,scale,panX,panY,zoomed,movingPhoto,touchPhoto,movePhoto,endPhoto,tapPhoto,stepPhoto,closePhoto,resetZoom,showPhoto}
}
