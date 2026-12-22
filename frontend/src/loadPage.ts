import {defineAsyncComponent,defineComponent,h,type Component} from 'vue'

const pending=defineComponent(()=>()=>h('div',{role:'status',class:'page-wait'},'正在加载…'))
const failed=defineComponent(()=>()=>h('div',{role:'alert',class:'page-wait'},[
  '页面资源加载失败，请检查网络。',h('button',{onClick:()=>location.reload()},'重新加载页面')
]))
export function loadPage<T extends Component>(loader:()=>Promise<{default:T}>){
  return defineAsyncComponent<T>({loader,delay:200,loadingComponent:pending,errorComponent:failed,
    onError(_,retry,fail,n){
      if(n===1&&navigator.onLine)setTimeout(retry,500)
      else fail()
    }
  })
}
