import {ref} from 'vue'
export const live=ref(false)
export function connectLive(expired:()=>void){
  let socket:WebSocket|undefined,timer=0,stopped=false,delay=1000
  let refresh=0
  function requestRefresh(){
    if(refresh||document.hidden||!navigator.onLine)return
    refresh=window.setTimeout(()=>{
      refresh=0
      if(!document.hidden&&navigator.onLine)window.dispatchEvent(new Event('market-refresh'))
    },100)
  }
  function connect(){
    clearTimeout(timer)
    if(stopped||!navigator.onLine||socket&&socket.readyState<WebSocket.CLOSING)return
    socket=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/api/live')
    socket.onmessage=event=>{
      if(stopped)return
      if(event.data.startsWith('{')){
        const detail=JSON.parse(event.data)
        if(detail.type==='typing')window.dispatchEvent(new CustomEvent('market-typing',{detail}))
        return
      }
      delay=1000
      live.value=true
      requestRefresh()
    }
    socket.onclose=e=>{
      if(stopped||e.target!==socket)return
      live.value=false
      if(e.code===4001)return expired()
      timer=window.setTimeout(connect,delay)
      delay=Math.min(30000,delay*2)
    }
  }
  function focus(){if(!document.hidden){connect();requestRefresh()}}
  function offline(){clearTimeout(timer);live.value=false;socket?.close()}
  window.addEventListener('online',focus)
  window.addEventListener('offline',offline)
  document.addEventListener('visibilitychange',focus)
  connect()
  return ()=>{
    stopped=true;clearTimeout(refresh);offline()
    window.removeEventListener('online',focus)
    window.removeEventListener('offline',offline)
    document.removeEventListener('visibilitychange',focus)
  }
}
