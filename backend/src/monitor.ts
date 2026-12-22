import type {RequestHandler} from 'express'
const counters={requests:0,failed:0,slow:0,lastFailure:null as string|null,recovered:null as string|null}
export function snapshot(){return {...counters,uptime:Math.floor(process.uptime())}}
let unavailable=false
export const measure:RequestHandler=(req,res,next)=>{
  const start=performance.now()
  const ready=req.path==='/ready'
  res.once('finish',()=>{
    const ms=Math.round(performance.now()-start)
    counters.requests++
    if(ms>=1500)counters.slow++
    if(res.statusCode>=500){
      counters.lastFailure=new Date().toISOString()
      counters.failed++
      if(ready)unavailable=true
      console.error(JSON.stringify({event:ready?'ready_failed':'api_failed',at:counters.lastFailure,status:res.statusCode,ms}))
    }else if(ready&&res.statusCode===200&&unavailable){
      counters.recovered=new Date().toISOString()
      unavailable=false
      console.info(JSON.stringify({event:'ready_recovered',at:counters.recovered,ms}))
    }
  })
  next()
}

// All jobs settle before scheduling a retry. One failed job must not overlap its own next run.
export function schedule(name:string,interval:number,jobs:Array<()=>Promise<unknown>>){
  let stopped=false,failures=0,timer:NodeJS.Timeout|undefined
  async function run(){
    const results=await Promise.allSettled(jobs.map(job=>Promise.resolve().then(job)))
    if(stopped)return
    const failed=results.some(r=>r.status==='rejected')
    if(failed||failures)console.info(JSON.stringify({event:failed?'job_failed':'job_recovered',name,at:new Date()}))
    failures=failed?failures+1:0
    timer=setTimeout(run,interval*2**Math.min(failures,2))
    timer.unref()
  }
  void run()
  return ()=>{stopped=true;clearTimeout(timer)}
}
