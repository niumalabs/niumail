import {classify} from '../organize.js'
import {digest,mailboxKey} from './sync.js'
import {problem} from './reader.js'

// Only remembered accounts retain an opt-in across restarts. Never reuse an
// old subscription after removing an account or changing the saved identity.
export function configureAlerts(session,a,enabled,now=Date.now()){
  if(!session.notify||typeof enabled!=='boolean')throw problem('请使用支持后台通知的桌面客户端')
  const box=mailboxKey(a)
  const next=enabled?{since:now,ids:[],owner:a.savedId||''}:null
  if(a.savedId)session.store.library.save(box,{alerts:next})
  a.alerts=next
  delete a.nextScan
  delete a.checked
  delete a.scanState
}
export function resumeAlerts(session,a){
  if(!session.notify||!a.savedId)return
  const data=session.store.library.prefs(mailboxKey(a)).alerts
  if(data?.owner===a.savedId)a.alerts=data
}
export function collectAlerts(a,scan,result,rules){
  if(!scan.alerts||a.alerts!==scan.alerts)return
  const {since}=scan.alerts
  const seen=scan.ids??=new Map(scan.alerts.ids)
  for(const m of result.messages){
    if(!m.stamp||m.stamp<since||m.stamp>scan.started+300000)continue
    const key=digest([result.validity||'',m.id].join('|'))
    if(seen.has(key))continue
    seen.set(key,m.stamp)
    if(m.unread&&classify(rules,{...m,mailbox:a.user}).priority!=='静音')scan.count=(scan.count||0)+1
  }
}
export function finishAlerts(session,a,scan){
  if(!scan.alerts||a.alerts!==scan.alerts||a.disconnected)return
  // Keep only IDs inside the overlap. A full page of older messages must
  // never evict the newest IDs and trigger duplicate alerts on the next poll.
  const since=Math.max(scan.alerts.since,scan.started-300000)
  const next={owner:scan.alerts.owner,since,ids:[...scan.ids].filter(([,stamp])=>stamp>=since)}
  if(a.savedId)session.store.library.save(mailboxKey(a),{alerts:next})
  a.alerts=next
  if(scan.count)session.notify(scan.count)
}
