// Process one decoded cover at a time. Discard work if Vue reused or removed the image.
const artworkJobs:Array<()=>void>=[]
function scheduleArtwork(){
  const run=()=>{
    try{artworkJobs.shift()?.()}
    finally{if(artworkJobs.length)scheduleArtwork()}
  }
  if(typeof requestIdleCallback==='function')requestIdleCallback(run,{timeout:250})
  else window.setTimeout(run,24)
}
export function queueArtwork(image:HTMLImageElement,process:()=>void,priority=false){
  const src=image.currentSrc
  const job=()=>{
    if(image.isConnected&&image.currentSrc===src&&image.naturalWidth)process()
  }
  if(priority)artworkJobs.unshift(job)
  else artworkJobs.push(job)
  // Bound retained image references during a rapid scroll.
  if(artworkJobs.length>24)artworkJobs.splice(priority?1:0,1)
  if(artworkJobs.length===1)scheduleArtwork()
}

// Only lift a continuous pale backdrop when the border is nearly uniform.
// The source file and enclosed light areas (e.g. pages) stay untouched.
export function liftIllustration(image:HTMLImageElement){
  if(!image.naturalWidth||new URL(image.src,location.href).origin!==location.origin)return
  const canvas=document.createElement('canvas')
  const ratio=Math.min(1,420/Math.max(image.naturalWidth,image.naturalHeight))
  const w=canvas.width=Math.round(image.naturalWidth*ratio),h=canvas.height=Math.round(image.naturalHeight*ratio)
  if(w<30||h<30)return
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  if(!ctx)return
  ctx.drawImage(image,0,0,w,h)
  const frame=ctx.getImageData(0,0,w,h),pixels=frame.data
  const [r,g,b]=pixels
  if(Math.min(r,g,b)<165||Math.max(r,g,b)<225)return
  const diff=(i:number)=>Math.max(Math.abs(pixels[i]-r),Math.abs(pixels[i+1]-g),Math.abs(pixels[i+2]-b))
  let noisy=0
  for(let x=0;x<w;x++)if(diff(x*4)>18||diff((w*(h-1)+x)*4)>18)noisy++
  for(let y=0;y<h;y++)if(diff(y*w*4)>18||diff(((y+1)*w-1)*4)>18)noisy++
  if(noisy>(w+h)*.035)return
  const queue=new Uint32Array(w*h)
  let count=0
  function add(p:number){
    const i=p*4
    if(!pixels[i+3]||diff(i)>27)return
    pixels[i+3]=0
    queue[count++]=p
  }
  add(0)
  for(let n=0;n<count;n++){
    const p=queue[n]
    if(p%w)add(p-1)
    if(p%w!==w-1)add(p+1)
    if(p>=w)add(p-w)
    if(p<w*(h-1))add(p+w)
  }
  if(count<w*h*.28||count>w*h*.97)return
  ctx.putImageData(frame,0,0)
  return canvas
}

// Sample tiny, same-origin previews once. Prefer distinct colours to white margins.
const samples=new Map<string,string>()
export function coverTone(img:HTMLImageElement){
  const key=img.currentSrc||img.src
  if(!img.naturalWidth||!key)return
  if(samples.has(key))return samples.get(key)
  try{
    if(new URL(key,location.href).origin!==location.origin&&!key.startsWith('data:'))return
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=12
    const ctx=canvas.getContext('2d',{willReadFrequently:true})!
    ctx.drawImage(img,0,0,12,12)
    const data=ctx.getImageData(0,0,12,12).data
    const bins=new Map<number,{score:number;rgb:number[];count:number}>()
    for(let i=0;i<data.length;i+=4){
      if(data[i+3]<128)continue
      const rgb=[data[i],data[i+1],data[i+2]]
      const bin=rgb.reduce((n,x)=>n*4+(x>>6),0)
      const v=bins.get(bin)??{score:0,rgb:[0,0,0],count:0}
      v.score+=1+(Math.max(...rgb)-Math.min(...rgb))/22
      v.count++
      rgb.forEach((n,j)=>v.rgb[j]+=n)
      bins.set(bin,v)
    }
    const best=[...bins.values()].sort((a,b)=>b.score-a.score)[0]
    if(!best)return
    const grey=best.rgb.reduce((sum,v)=>sum+v,0)/3
    const tone='rgb('+best.rgb.map(x=>Math.round((x*.53+grey*.47)/best.count)).join(' ')+')'
    if(samples.size>=120)samples.delete(samples.keys().next().value!)
    if(key.length<512)samples.set(key,tone)
    return tone
  }catch{return}
}
