export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}

// Only share immutable counters. A write invalidates the current group of readers.
const inflight=new Map<string,Promise<unknown>>()
export async function api<T>(path: string, method = 'GET', data?: object, timeout = 15000): Promise<T> {
  if(method!=='GET')inflight.clear()
  const counter=method==='GET'&&/^(community\/unread|listings\/[^/?]+\/availability)$/.test(path)
  const key=path+':'+timeout
  if(counter&&inflight.has(key))return inflight.get(key) as Promise<T>
  const readOnly=method==='GET'&&!/[?&]track=/.test(path)&&(counter||/^(discover|listings(?:\/(?:mine|favorites))?)(?:\?|$)/.test(path))
  const start=Date.now()
  const task=attempt<T>(path,method,data,timeout).catch(async error=>{
    const remaining=timeout-(Date.now()-start)-400
    if(!readOnly||!navigator.onLine||remaining<1000||!(error instanceof ApiError)||![0,502,503,504].includes(error.status))throw error
    await new Promise(done=>setTimeout(done,400))
    if(!navigator.onLine)throw error
    return attempt<T>(path,method,data,remaining)
  })
  if(counter)inflight.set(key,task)
  try{return await task}
  finally{if(inflight.get(key)===task)inflight.delete(key)}
}
async function attempt<T>(path:string,method:string,data:object|undefined,timeout:number):Promise<T>{
  const controller=new AbortController()
  const timer=window.setTimeout(()=>controller.abort(),timeout)
  const signal=controller.signal
  let result
  let res: Response
  try {
    res = await fetch('/api/' + path, {
      method, signal, headers: data === undefined ? {} : { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    })
    if (res.status === 204) return undefined as T
    result = await res.json().catch(err=>{if(signal.aborted)throw err;return null})
  } catch {
    const hint = method === 'GET' ? '请检查连接后重试。' : '请刷新确认操作结果，再决定是否重试。'
    throw new ApiError((signal.aborted ? '请求超时。' : '连接中断。') + hint, 0)
  } finally {clearTimeout(timer)}
  if (!res.ok || result == null) {
    const fallback = res.status === 413 ? '提交的内容过大，请缩短文字或更换照片。'
      : res.status === 429 ? '操作过于频繁，请稍后重试。'
      : res.status === 502 || res.status === 504 ? '暂时无法连接服务，请稍后重试。'
      : '服务暂时不可用，请稍后重试。'
    throw new ApiError(typeof result?.message === 'string' ? result.message : fallback, res.status)
  }
  return result as T
}
