export const categories = {
  TEXTBOOK: '教材书籍', ELECTRONICS: '数码电子', LIVING: '生活用品',
  SPORTS: '运动户外', CREATIVE: '文创玩具', OTHER: '其他',
}
export const conditions = { NEW: '全新', LIKE_NEW: '几乎全新', GOOD: '成色良好', FAIR: '有使用痕迹' }
export const statuses = { AVAILABLE: '在售', RESERVED: '已预约', SOLD: '已售出', OFFLINE: '已下架' }
export const zones={SALE:'普通闲置',WANTED:'求购专区',GRAD:'毕业季',GIFT:'免费赠送',LOST:'寻物启事',FOUND:'失物招领',SWAP:'以物换物',RENT:'校园租赁'}
export type Zone=keyof typeof zones
export function amount(item:{price:string;zone:Zone}){
  if(['LOST','FOUND','SWAP'].includes(item.zone))return zones[item.zone]
  if(item.zone==='RENT')return '¥'+item.price+' / 天'
  return item.zone==='GIFT'?'免费赠送':(item.zone==='WANTED'?'预算 ':'')+'¥'+item.price
}
export type User={semester?:string;adminScope?:string;studyMajor?:string;studyGrade?:string;studyCourse?:string;emailVerified:boolean;id:string;displayName:string;campus:string;email:string;role:'STUDENT'|'ADMIN'
  bio:string;avatar:string|null;verification:'NONE'|'PENDING'|'VERIFIED'|'REJECTED';school:string|null;checkNote:string|null}
export type Draft = {
  packId?:string;watching?:boolean;semester?:string;parts?:{title:string;price:string}[]
  purpose?:string
  deal?:string; isbn?:string; publisher?:string; expiresAt?:string|null
  title: string; description: string; location: string; price: string
  major?:string;grade?:string;course?:string;exchange?:string;bundle?:string
  zone:Zone;gallery:string[]; image: string | null; coverX:number;coverY:number; category: keyof typeof categories; condition: keyof typeof conditions
}
export type Counts = { viewCount:number;favoriteCount:number;heat:number }
export type Highlight = Pick<Draft,'image'|'title'|'category'|'price'|'zone'|'coverX'|'coverY'> & Counts & {id:string;score?:number;promoted?:boolean}
export type Item = Draft & Counts & {
  contact?:{hidden:boolean;blocked:boolean}|null
  priorityBand?:number;viewed?:boolean;targetPrice?:string|null;seenPrice?:string|null;tradeSlots?:string[];reason?:string;staleNoticeAt?:string|null;confirmedAt?:string
  prices?:{price:string;createdAt:string}[];risk?:string[];previousPrice?:string|null;imageCount?:number;featured?:boolean;moderated?:boolean;following?:boolean;agreedPrice?:string|null; favorite: boolean; rating?: number; reviewCount?: number
  id: string; status: keyof typeof statuses; createdAt: string
  seller: { avatar?:string|null;id: string; displayName: string; campus: string }
}
export type Results = { related?:Pick<Item,'id'|'title'|'price'|'zone'>[]; states?:Partial<Record<Item["status"],number>>; corrected?:string;total: number; items: Item[]; pageSize: number; page: number }

export async function photo(file: File, avatar=false) {
  if (file.size > 12 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
    throw new Error('请选择 12 MB 以内的 JPG、PNG 或 WebP 图片')
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('无法读取这张图片，请换一张') })
  try {
    const canvas = document.createElement('canvas')
    for (const edge of (avatar?[240,160]:[1100, 800, 560, 360])) {
      const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height))
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = 'white'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      const jpeg = canvas.toDataURL('image/jpeg', 0.82)
      if (jpeg.length <= 350000) return jpeg
    }
    throw new Error('图片过大，请换一张')
  } finally {
    bitmap.close()
  }
}
