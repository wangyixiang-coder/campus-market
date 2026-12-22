const button=document.querySelector('button')
const statusText=document.querySelector('[role=status]')
async function reconnect(){
  if(button.disabled)return
  button.disabled=true
  statusText.textContent='正在检查连接…'
  try{
    const response=await fetch('/api/ready',{cache:'no-store',signal:AbortSignal.timeout(4000)})
    if(!response.ok||!(await response.json()).status)throw Error()
    statusText.textContent='网络已恢复，即将返回'
    setTimeout(()=>location.pathname==='/offline.html'?location.replace('/'):location.reload(),550)
  }catch{
    button.disabled=false
    statusText.textContent='暂时仍无法连接，请稍后重试。'
  }
}
button.addEventListener('click',reconnect)
window.addEventListener('online',reconnect)
setInterval(()=>{if(!document.hidden&&navigator.onLine)void reconnect()},8000)
