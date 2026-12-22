import sharp from 'sharp'
import {thumbnail,stored} from './media.js'

// Compare coarse colour layout and edge contrast. Query images stay in memory.
const cache=new Map<string,Buffer>()
async function features(input:Buffer|string){
  const rgb=await sharp(input,{limitInputPixels:20000000}).rotate().resize(12,12,{fit:'fill'}).removeAlpha().toColourspace('srgb').raw().toBuffer()
  const edges=rgb.map((v,i)=>Math.abs(v-rgb[i%36<33?i+3:i]))
  return Buffer.concat([rgb,edges])
}
export async function visualOrder(query:string,rows:{id:string;image:string|null}[]){
  const target=await features(Buffer.from(query.slice(23),'base64')).catch(()=>null)
  if(!target)return null
  const results:{id:string;diff:number}[]=[]
  const items=[...rows]
  await Promise.all(Array.from({length:4},async()=>{
    while(items.length){
      const {id,image}=items.pop()!
      if(!image)continue
      try{
        let vector=cache.get(image)
        if(!vector){
          const input=stored.test(image)?await thumbnail(image):Buffer.from(image.slice(23),'base64')
          if(!input)continue
          vector=await features(input)
          if(stored.test(image)){
            if(cache.size>=2000)cache.delete(cache.keys().next().value!)
            cache.set(image,vector)
          }
        }
        const diff=target.reduce((sum,v,i)=>sum+Math.abs(v-vector![i]),0)
        results.push({id,diff})
      }catch{/* An older listing may have lost its attachment. */}
    }
  }))
  return results.sort((a,b)=>a.diff-b.diff).slice(0,12).map(r=>r.id)
}
export function correction(q:string,titles:string[]){
  const n=q.length,counts=new Map<string,number>()
  if(n<3||n>24||!/[\u4e00-\u9fff]/.test(q))return
  for(const title of titles){
    for(let i=0;i<=title.length-n;i++){
      const word=title.slice(i,i+n)
      let diff=0
      for(let j=0;j<n&&diff<2;j++)if(word[j].toLowerCase()!==q[j].toLowerCase())diff++
      if(diff===2){
        const a=word.toLowerCase(),b=q.toLowerCase()
        const pos=Array.from(a).findIndex((c,k)=>c!==b[k])
        if(pos>=0&&a.slice(0,pos)+a[pos+1]+a[pos]+a.slice(pos+2)===b)diff=1
      }
      if(diff===1)counts.set(word,(counts.get(word)??0)+1)
    }
  }
  return [...counts].sort((a,b)=>b[1]-a[1])[0]?.[0]
}
