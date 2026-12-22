import type {Item} from './listings'
export function published(date:string){
  const minutes=Math.floor((Date.now()-Date.parse(date))/60000)
  if(minutes<1)return '刚刚'
  if(minutes<60)return minutes+' 分钟前'
  if(minutes<1440)return Math.floor(minutes/60)+' 小时前'
  if(minutes<10080)return Math.floor(minutes/1440)+' 天前'
  return new Date(date).toLocaleDateString('zh-CN',{month:'numeric',day:'numeric'})
}
export function cardLocation(item:Item){
  const match=/^(.*?校区)\s*[·・]?\s*(.*)$/.exec(item.location.trim())
  if(match)return match.slice(1).filter(Boolean)
  return [item.seller.campus,item.location].filter(Boolean)
}
export function discounted(item:Item){
  return ['SALE','GRAD','RENT'].includes(item.zone) && Number(item.previousPrice)>Number(item.price)
}
export function avatarTone(name:string){
  let hue=0
  for(const char of name)hue=(hue*31+char.codePointAt(0)!)%360
  return {'--avatar-hue':hue}
}
export function difference(i:Item){
 if(i.seenPrice==null||Number(i.price)===Number(i.seenPrice))return ''
 const diff=Number(i.price)-Number(i.seenPrice)
 return '比上次看'+(diff>0?'涨':'降')+' ¥'+Number(Math.abs(diff).toFixed(2))
}
