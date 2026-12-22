import {createHash,randomBytes} from 'node:crypto'
const hash=code=>createHash('sha256').update(code).digest('hex')
const day=86400000
export const cookie='__Host-xyj_trial'
export function invitations(prisma){
  const sessions=new Map()
  const valid=()=>({revoked:false,expiresAt:{gt:new Date()}})
  function prune(){
    for(const [token,row] of sessions)if(row.until<=Date.now())sessions.delete(token)
  }
  async function issue(){
    const code=randomBytes(10).toString('hex').toUpperCase()
    const {id}=await prisma.trialInvite.create({data:{digest:hash(code),label:'入口启动时生成 · 24 小时',expiresAt:new Date(Date.now()+day)}})
    return {id,code}
  }
  async function redeem(input){
    const code=String(input||'').trim().toUpperCase()
    if(!/^[A-F0-9]{20}$/.test(code))return
    const row=await prisma.trialInvite.updateManyAndReturn({
      where:{digest:hash(code),...valid()},data:{uses:{increment:1}},select:{id:true,expiresAt:true}
    })
    if(!row.length)return
    prune()
    const token=randomBytes(32).toString('hex'),until=Math.min(Date.now()+day,+row[0].expiresAt)
    sessions.set(token,{id:row[0].id,until})
    return {token,maxAge:until-Date.now()}
  }
  async function check(req){
    const token=req.headers.cookie?.split(';').map(s=>s.trim()).find(s=>s.startsWith(cookie+'='))?.slice(cookie.length+1)
    const session=sessions.get(token)
    if(!session)return false
    if(session.until>Date.now()&&await prisma.trialInvite.findFirst({where:{id:session.id,...valid()},select:{id:true}}))return true
    sessions.delete(token)
    return false
  }
  return {issue,redeem,check}
}
