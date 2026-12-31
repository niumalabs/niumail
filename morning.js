import {noticeBatch} from './briefing'
import {rank,category,stamp} from './overview'
import {work} from './workflow'
import {productKey} from './timeline'
import {matchesEntry} from './weekly'

export function focusItems(props){
  const rows=[]
  for(const m of props.scope){
    if(!m.user||m.state==='已完成'||m.later>props.now)continue
    if(m.priority==='静音'&&!m.state)continue
    const label=m.reply?'收到回复':m.due&&m.due<=props.today?'到期跟进':m.later?'稍后返回':m.state||(category(m,'需回应')?'需回应':category(m,'风险')?'风险':m.priority)
    if(label&&label!=='静音')rows.push({label,mail:m,text:m.title,id:m.id+label+(m.due||'')+(m.reply?.date||'')})
  }
  for(const item of props.summary){
    const mail=item.mail
    if(!mail.user)continue
    const key=productKey(mail)
    const names=[...work.watches,...work.capabilities].filter(w=>(!w.line||key===w.line)&&w.terms.toLowerCase().split(/\s+/).every(t=>matchesEntry(item,t))).map(w=>w.name)
    const label=names.join('、')||(item.risk?'交付风险':props.subscriptions.includes(key)?'订阅更新':'')
    if(label)rows.push({mail,item,label,text:mail.product+' · '+item.stage+' · '+item.text,id:mail.id+item.start+item.stage+label})
  }
  const score=r=>r.item?.risk?2:rank(r.mail,props.today)
  return rows.sort((a,b)=>score(a)-score(b)||stamp(b.mail)-stamp(a.mail))
}

const native=window.webkit?.messageHandlers?.niu
export async function allowAlerts(){
  try{
    if(native)return await native.postMessage({op:'permission'})
    return 'Notification' in window&&await Notification.requestPermission()==='granted'
  }catch{return false}
}
let posting=false,pending
export async function notify(rows,today){
  if(posting){pending={rows,today};return}
  if(!rows.length)return
  posting=true
  try{
    const key='nm-notified'
    const saved=JSON.parse(localStorage.getItem(key)||'{}')
    const {count,next}=noticeBatch(rows,today,saved)
    if(!count)return
    if(native)await native.postMessage({op:'notify',count})
    else{
      if(!('Notification' in window)||Notification.permission!=='granted')return
      new Notification('NiuMail',{body:count+' 项待办或产品变化需要关注',tag:'nm-focus'})
    }
    localStorage.setItem(key,JSON.stringify(next))
  }catch{}finally{
    posting=false
    if(pending){
      const batch=pending
      pending=undefined
      await notify(batch.rows,batch.today)
    }
  }
}
