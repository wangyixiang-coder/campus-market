import {ref,watchEffect} from 'vue'
function preference(key:string,choices:string[]){
  let initial=choices[0]
  try{
    const saved=localStorage.getItem('campus-'+key)??(key==='density'?localStorage.getItem('xyj:card-mode'):null)
    if(saved&&choices.includes(saved))initial=saved
  }catch{/* storage is optional */}
  const value=ref(initial)
  watchEffect(()=>{
    document.documentElement.setAttribute('data-'+key,value.value)
    try{localStorage.setItem('campus-'+key,value.value)}catch{/* keep the in-memory choice */}
  })
  return value
}
export const density=preference('density',['comfortable','compact','list'])
export const fontSize=preference('font-size',['normal','large','xlarge'])
export const contrast=preference('contrast',['normal','high'])
