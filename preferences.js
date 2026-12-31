import {ref,computed} from 'vue'
import {address} from './organize.js'
export const aliases=ref(localStorage.getItem('nm-aliases')||'')
let saved={}
try{const data=JSON.parse(localStorage.getItem('nm-actions')||'{}');if(data&&typeof data==='object')saved=data}catch{}
const preferences=ref(saved)
export const actionRuleCount=computed(()=>Object.keys(preferences.value).length)
export function resetActions(){
  if(!confirm('清除本机记住的动作归属，恢复自动判断？'))return
  preferences.value={}
  localStorage.removeItem('nm-actions')
}
export const ruleKey=m=>JSON.stringify([m.box||m.mailbox,address(m.from),m.title.replace(/^(?:re|回复)[:：]\s*/i,'').trim()])
export const preference=m=>m.session?'':preferences.value[ruleKey(m)]||''
export function remember(m,kind){
  if(m.session)return
  const key=ruleKey(m)
  if(kind)preferences.value[key]=kind
  else delete preferences.value[key]
  localStorage.setItem('nm-actions',JSON.stringify(preferences.value))
}
export function corrected(m,notes){
  const kind=preference(m)
  notes=notes.automatic||notes
  if(!kind)return notes
  const convert=f=>['动作','团队动作'].includes(f.kind)?{...f,kind,manual:true}:f
  return {...notes,automatic:notes,events:notes.events.map(convert),facts:notes.facts.filter(f=>kind==='动作'||f.kind!=='时限').map(convert)}
}
