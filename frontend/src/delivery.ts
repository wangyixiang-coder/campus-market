export type RiderStats={score:number|null;count:number;positive:number|null;punctual:number|null}
export type TradeRequest = <T>(path:string,method?:string,data?:object)=>Promise<T>
export const riderStates = {PENDING:'审核中',APPROVED:'已通过',REJECTED:'未通过',PAUSED:'已暂停接单'}
export const tripStates = {
  REQUESTED:'待卖家同意', OPEN:'等待接单', CLAIMED:'前往取件', PICKUP:'待卖家交件',
  TRANSIT:'配送中', ARRIVED:'待买家签收', DONE:'已签收',
}
export type Rider = {
  userId:string
  status:keyof typeof riderStates
  campus:string
  statement:string
  note:string
  updatedAt:string
}
export type Trip = {
  transitAt?:string|null;finishedAt?:string|null
  stats?:RiderStats;size:string;handoff?:{code:string}|null;rating?:number|null;comment?:string|null
  id:string
  version:number
  status:keyof typeof tripStates
  campus:string
  destination:string
  instructions?:string
  fee:string
  updatedAt:string
  courier?:{user:{displayName:string}}|null
}
export type Job = Trip & {
  paused?:boolean
  appointment:{
    meetingPlace?:string|null
    scheduledAt:string
    listing:{title:string;location:string}
    buyer?:{displayName:string}
    seller?:{displayName:string}
  }
}
export const dateText = (time:string)=>new Date(time).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})
export const feeText = (fee:string|number)=>Number(fee) ? '¥'+Number(fee).toFixed(2) : '免费'
