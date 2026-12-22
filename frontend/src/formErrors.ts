import {shake} from './motion'
import {nextTick, reactive, useId} from 'vue'

export const moneyPattern = /^(?:0|[1-9]\d{0,7})(?:\.\d{1,2})?$/

// Keep the hint in the layout and associate it with its control only while invalid.
export function useFormErrors() {
  const prefix = useId()
  const messages = reactive<Record<string,string>>({})
  const id = (name:string) => prefix + '-' + name
  function field(name:string) {
    return {
      'aria-invalid': messages[name] ? 'true' as const : undefined,
      'aria-describedby': messages[name] ? id(name) : undefined,
    }
  }
  function clear(...names:string[]) {
    for (const name of names.length ? names : Object.keys(messages)) delete messages[name]
  }
  function check(issues:Record<string, string | false | undefined>) {
    clear()
    for (const [name, message] of Object.entries(issues)) {
      if (message) messages[name] = message
    }
    const fields = new Set(Object.keys(messages).map(id))
    if (!fields.size) return true
    void nextTick(() => {
      const control = Array.from(document.querySelectorAll<HTMLElement>('[aria-invalid="true"][aria-describedby]:not(:disabled)'))
        .find(el=>el.getAttribute('aria-describedby')?.split(' ').some(v=>fields.has(v)))
      if (!control) return
      for(let parent=control.parentElement;parent;parent=parent.parentElement){
        if(parent instanceof HTMLDetailsElement)parent.open=true
      }
      control.focus({preventScroll:true})
      shake(control)
      const modal = control.closest('dialog')?.getBoundingClientRect()
      const rect = control.getBoundingClientRect()
      const top = modal ? modal.top + 68 : 125
      const bottom = modal ? modal.bottom - 108 : window.innerHeight - 92
      if (rect.top < top || rect.bottom > bottom) control.scrollIntoView({block:'center',behavior:'instant'})
    })
    return false
  }
  return {messages, field, id, clear, check}
}
