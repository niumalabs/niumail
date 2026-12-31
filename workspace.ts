import type {MailSource,Draft} from './core/records'
import {reactive,ref} from 'vue'
import {address} from './organize'
localStorage.removeItem('niumail-theme')
const pref=(k:string)=>localStorage.getItem('nm-'+k)==='1'
export const settings=reactive({compact:pref('compact'),excerpts:localStorage.getItem('nm-excerpts')!=='0',summaries:localStorage.getItem('nm-summaries')!=='0',dark:pref('dark'),pane:pref('pane'),alerts:pref('alerts'),morning:localStorage.getItem('nm-morning')!=='0',privateAI:pref('privateAI')})
export function setPreference(k:keyof typeof settings,v:boolean){
  settings[k]=v
  localStorage.setItem('nm-'+k,v?'1':'0')
  document.documentElement.classList.toggle('compact',settings.compact)
  document.documentElement.classList.toggle('dark',settings.dark)
}
document.documentElement.classList.toggle('compact',settings.compact)
document.documentElement.classList.toggle('dark',settings.dark)
export const composer=reactive<{data:Draft|null}>({data:null})
export function compose(m:Partial<MailSource>&{body?:string;response?:string;recipients?:string[]}={},forward=false,all=false){
  const target=m.folder==='sent'||address(m.from)===address(m.mailbox)?m.recipients?.[0]||m.to?.split(',')[0]:m.response||m.from
  const extras=[...new Set((m.recipients||[]).map(address))].filter(s=>s&&s!==address(target)&&s!==address(m.mailbox))
  composer.data={mailbox:m.mailbox||'',originalMailbox:m.mailbox||'',box:m.box||'',cc:all?extras.join(', '):'',to:forward?'':address(target),reply:forward?'':m.messageId||'',
    title:m.title?(forward?'Fwd: ':'Re: ')+m.title:'',
    body:m.body?'\n\n'+[m.date,m.from].join(' ')+'\n'+m.body.split('\n').map(x=>'> '+x).join('\n'):''}
}
export const webmail={exmail:'https://exmail.qq.com/',aliyun:'https://qiye.aliyun.com/',microsoft:'https://outlook.office.com/mail/',google:'https://mail.google.com/',gmailImap:'https://mail.google.com/',qq:'https://mail.qq.com/',netease:'https://mail.163.com/',netease126:'https://mail.126.com/',neteaseWork:'https://qiye.163.com/'}
export function download(blob:Blob,name:string){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(blob)
  a.download=name
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}

export const defaultSender=ref(localStorage.getItem('nm-default-sender')||'')
export function setDefaultSender(box:string){
  if(box)localStorage.setItem('nm-default-sender',box)
  else localStorage.removeItem('nm-default-sender')
  defaultSender.value=box
}

const defaults=['领导速览','重点摘录','来信类型','本周订阅']
function homeOrder(){
  try{
    const order=JSON.parse(localStorage.getItem('nm-home-order')||'[]')
    if(Array.isArray(order)&&order.length===3&&defaults.slice(1).every(k=>order.includes(k)))order.unshift('领导速览')
    if(Array.isArray(order)&&defaults.every(k=>order.includes(k))&&order.length===defaults.length)return order as string[]
  }catch{}
  return [...defaults]
}
export const homeOrderSettings=reactive(homeOrder().map(name=>({name,visible:name==='重点摘录'?settings.morning:!pref('hide-'+name)})))
export function changeSection(i:number,by:number){
  const entry=homeOrderSettings[i]
  if(by===0){
    entry.visible=!entry.visible
    if(entry.name==='重点摘录')setPreference('morning',entry.visible)
    localStorage.setItem('nm-hide-'+entry.name,entry.visible?'0':'1')
  }else if(homeOrderSettings[i+by]){
    homeOrderSettings.splice(i,1)
    homeOrderSettings.splice(i+by,0,entry)
    localStorage.setItem('nm-home-order',JSON.stringify(homeOrderSettings.map(e=>e.name)))
  }
}

export const digestAt=ref(localStorage.getItem('nm-digest-time')||'08:30')
export function setDigestAt(v:string){
  if(!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v))return
  digestAt.value=v
  localStorage.setItem('nm-digest-time',v)
}
