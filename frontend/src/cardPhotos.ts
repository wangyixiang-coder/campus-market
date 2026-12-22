import {ref,onUnmounted,nextTick} from 'vue'
import {api} from './api'
import type {Item} from './listings'
import {play,quiet,timing} from './motion'

// Fetch the gallery only on intent. Previewing an image never records a visit.
export function useCardPhotos(){
  const cache=new WeakMap<Item,string[]>()
  const previewPhoto=ref<{id:string;url:string;index:number;touch:boolean}>()
  let hoverTimer=0,version=0
  const pending=new WeakMap<Item,Promise<string[]>>()
  type Detail={index:number;select:(index:number)=>void}
  type Gesture={detail?:Detail;id:number;x:number;y:number;item:Item;card:HTMLElement;offset:number;side:number;under:HTMLElement;edge:HTMLImageElement;photo?:Promise<string>}
  let swipe:Gesture|undefined
  let blocked:HTMLElement|undefined
  function clear(g?:Gesture){
    if(!g)return
    g.edge.remove()
    g.under.style.removeProperty('translate')
    g.card.classList.remove('sliding-photo')
  }
  function stopPreview(){clearTimeout(hoverTimer);version++;previewPhoto.value=undefined;clear(swipe);swipe=undefined}
  async function source(item:Item,n:number){
    let src=item.image
    if(n){
      let gallery=cache.get(item)??(item.gallery?.length?item.gallery:undefined)
      if(!gallery){
        const request=pending.get(item)??api<{item:Item}>('listings/'+encodeURIComponent(item.id)).then(r=>r.item.gallery??[]).finally(()=>pending.delete(item))
        pending.set(item,request)
        gallery=await request
      }
      cache.set(item,gallery)
      src=gallery[n-1]
    }
    if(!src)return ''
    const pic=new Image()
    pic.src=src.startsWith('/api/media/')?src+'?size=small':src
    await pic.decode()
    return pic.src
  }
  async function preview(item:Item){
    const request=++version
    const url=await source(item,1).catch(()=>'')
    if(request===version&&url)previewPhoto.value={id:item.id,url,index:1,touch:false}
  }
  function hoverPhoto(e:PointerEvent,item:Item){
    if(e.pointerType!=='mouse'||!matchMedia('(hover:hover)').matches)return
    stopPreview()
    if((item.imageCount??0)>1)hoverTimer=window.setTimeout(()=>preview(item),520)
  }
  function leavePhoto(e:PointerEvent){if(e.pointerType==='mouse')stopPreview()}
  function pressCard(e:PointerEvent,item:Item){
    const card=e.currentTarget as HTMLElement
    if(swipe){clear(swipe);swipe=undefined;version++}
    if(!e.isPrimary||e.button!==0)return
    blocked=undefined
    if(!previewPhoto.value?.touch||previewPhoto.value.id!==item.id)stopPreview()
    if(!quiet()){
      const box=card.getBoundingClientRect()
      const angle=((e.clientX-box.left)/box.width-.5)*5
      const pitch=(.5-(e.clientY-box.top)/box.height)*3
      play(card,'press-card',[{transform:'none'},{transform:'perspective(600px) rotateX('+pitch+'deg) rotateY('+angle+'deg)',offset:.38},{transform:'none'}],timing.press)
    }
    if((e.target as Element).closest('.cover,.picture-count'))beginPhoto(e,item)
  }
  function beginPhoto(e:PointerEvent,item:Item,detail?:Detail){
    if(detail){clear(swipe);swipe=undefined;blocked=undefined}
    if(!e.isPrimary||e.pointerType!=='touch'||(detail?item.gallery.length+1:(item.imageCount??0))<2)return
    const card=e.currentTarget as HTMLElement,cover=detail?card:card.querySelector<HTMLElement>('.cover')
    const under=cover?.querySelector<HTMLElement>('.second-shot')??cover?.querySelector<HTMLElement>('.art:not(.low-res)')
    if(!under)return
    for(const a of under.getAnimations())if(a.id==='swipe-settle')a.cancel()
    const edge=new Image()
    edge.className='edge-shot';edge.alt=''
    swipe={id:e.pointerId,x:e.clientX,y:e.clientY,item,card,under,edge,detail,offset:0,side:0}
  }
  function adjacent(g:Gesture,side:number){
    const n=g.detail?.index??(previewPhoto.value?.id===g.item.id?previewPhoto.value.index:0)
    const size=g.detail?g.item.gallery.length+1:g.item.imageCount!
    return (n-side+size)%size
  }
  function draw(g:Gesture){
    const w=g.under.parentElement?.clientWidth
    if(!w)return
    g.under.style.translate=g.offset+'px 0'
    g.edge.style.translate=g.offset-g.side*w+'px 0'
  }
  function load(g:Gesture,n:number){
    if(!g.detail)return source(g.item,n)
    const pic=new Image()
    pic.src=n?g.item.gallery[n-1]:g.item.image!
    return pic.decode().then(()=>pic.src)
  }
  function moveCard(e:PointerEvent){
    const g=swipe
    if(!g||g.id!==e.pointerId||quiet())return
    const dx=e.clientX-g.x,side=Math.sign(dx)
    if(!g.side&&(Math.abs(dx)<7||Math.abs(dx)<Math.abs(e.clientY-g.y)*1.3))return
    if(side&&side!==g.side){
      g.side=side
      g.edge.remove()
      g.card.classList.add('sliding-photo')
      const n=adjacent(g,side)
      g.under.style.removeProperty('translate')
      const photo=g.photo=load(g,n).catch(()=>'')
      void photo.then(url=>{
        if(!url||g!==swipe||photo!==g.photo)return
        g.edge.src=url
        g.edge.style.objectPosition=g.detail||n?'center':(g.item.coverX??50)+'% '+(g.item.coverY??50)+'%'
        g.under.parentElement?.append(g.edge)
        draw(g)
      })
    }
    const w=g.under.parentElement?.clientWidth
    if(!w)return stopPreview()
    g.offset=Math.max(-w,Math.min(w,dx))
    if(g.edge.isConnected)draw(g)
  }
  async function releaseCard(e:PointerEvent){
    const g=swipe
    if(!g||g.id!==e.pointerId)return
    const {item,x,y,card}=g,dx=e.clientX-x,side=Math.sign(dx)
    const commit=e.type==='pointerup'&&Math.abs(dx)>=26&&Math.abs(dx)>=Math.abs(e.clientY-y)*1.3
    if(g.side||commit)blocked=card
    const n=adjacent(g,side)
    const url=commit?await (side===g.side&&g.photo?g.photo:load(g,n).catch(()=>'')):''
    if(swipe!==g)return
    const start=g.edge.isConnected?g.offset-(url?side*(g.under.parentElement?.clientWidth??0):0):0
    if(url&&g.detail)g.detail.select(n)
    else if(url)previewPhoto.value=n?{id:item.id,url,index:n,touch:true}:undefined
    await nextTick()
    if(swipe!==g)return
    swipe=undefined
    clear(g)
    const dest=g.detail?g.under:card.querySelector('.second-shot')??card.querySelector('.cover .art:not(.low-res)')
    if(dest&&start&&!quiet())play(dest,'swipe-settle',[{translate:start+'px 0'},{translate:'0 0'}],185)
  }
  function guardSwipe(e:MouseEvent){
    if((e.detail||('pointerType' in e&&e.pointerType==='touch'))&&e.currentTarget===blocked){e.stopImmediatePropagation();e.preventDefault()}
    blocked=undefined
  }
  onUnmounted(stopPreview)
  return {previewPhoto,beginPhoto,stopPreview,hoverPhoto,leavePhoto,pressCard,moveCard,releaseCard,guardSwipe}
}
