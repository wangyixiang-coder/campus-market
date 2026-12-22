export function availableTimes(slots?:string[],now=Date.now()){
  const dates:{value:string;label:string}[]=[]
  const start=new Date(now+28800000)
  start.setUTCHours(0,0,0,0)
  const minutes=(s:string)=>Number(s.slice(0,2))*60+Number(s.slice(3))
  for(let i=0;i<14;i++){
    const day=new Date(+start+i*86400000)
    for(const slot of slots??[]){
      if(+slot[0]!==day.getUTCDay())continue
      for(let m=minutes(slot.slice(2,7));m<minutes(slot.slice(8));m+=30){
        const at=+day+m*60000-28800000
        if(at<=now)continue
        const value=new Date(at).toISOString()
        if(!dates.some(d=>d.value===value))dates.push({value,label:new Date(at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'numeric',day:'numeric',weekday:'short',hour:'2-digit',minute:'2-digit',hour12:false})})
      }
    }
  }
  return dates.sort((a,b)=>a.value.localeCompare(b.value))
}
