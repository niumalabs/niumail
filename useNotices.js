import {computed,ref,onUnmounted} from 'vue'
import {mayFold} from './overview.js'

// Recheck eligibility every time the classification, body or task changes.
// IDs already include the account, folder and message validity.
const key='nm-overview-dismissed-v1'
function readIds(){
  try{
    const list=JSON.parse(localStorage.getItem(key)||'[]')
    return new Set(list.slice(-3000).filter(id=>/^[0-9a-f]{64}$/.test(id)))
  }catch{return new Set()}
}
export function useNotices(scope){
  const ids=ref(readIds()),warning=ref('')
  const reload=e=>{if(!e.key||e.key===key)ids.value=readIds()}
  window.addEventListener('storage',reload)
  onUnmounted(()=>window.removeEventListener('storage',reload))
  const eligible=computed(()=>scope.value.filter(mayFold))
  const folded=m=>ids.value.has(m.id)&&mayFold(m)
  const hidden=computed(()=>eligible.value.filter(folded).length)
  const available=computed(()=>eligible.value.length-hidden.value)
  function toggle(hide){
    const next=readIds()
    for(const m of eligible.value)hide?next.add(m.id):next.delete(m.id)
    try{
      localStorage.setItem(key,JSON.stringify([...next].slice(-3000)))
      ids.value=readIds()
      warning.value=''
    }catch{warning.value='本机存储不可用，未更改速览'}
  }
  return {available,hidden,folded,toggle,warning}
}
