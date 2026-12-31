import {isReply,isWeekly,family} from './insights.js'
// Build components only from provider thread identifiers or explicit reply links.
export function conversations(messages){
  const parent=new Map()
  function root(k){
    let current=k
    while(parent.has(current))current=parent.get(current)
    if(current!==k)parent.set(k,current)
    return current
  }
  const byId=new Map(messages.filter(m=>m.messageId).map(m=>[JSON.stringify([m.accountId,m.messageId]),m]))
  const threadRoots=new Map()
  for(const m of messages){
    if(!m.thread||/^(?:已发\s*·\s*)?(?:re|回复|答复|fw|fwd)\s*[:：·｜|]/i.test(m.title))continue
    const key=JSON.stringify([m.accountId,m.thread])
    threadRoots.set(key,(threadRoots.get(key)||0)+1)
  }
  const keyed=messages.map(m=>{
    const key=(kind,id)=>JSON.stringify([m.accountId,kind,id])
    const previous=byId.get(JSON.stringify([m.accountId,m.replyTo]))
    const series=!!(m.date||previous?.date)&&(isWeekly(m.title)||isWeekly(previous?.title))
    const separate=series&&!isReply(m.title)||previous&&previous.title!==m.title&&!isReply(m.title)&&!/^回复[｜|]/.test(m.title)
    if(m.thread&&(!series||threadRoots.get(JSON.stringify([m.accountId,m.thread]))===1)&&(!previous||!separate))return [key('thread',m.thread),m]
    const id=m.messageId?key('message',m.messageId):key('single',m.key)
    if(m.replyTo&&!separate&&(!series||!previous||family(previous.title)===family(m.title))){
      const from=root(id),to=root(key('message',m.replyTo))
      if(from!==to)parent.set(from,to)
    }
    return [id,m]
  })
  const groups=new Map()
  for(const [k,m] of keyed){
    const id=root(k)
    if(!groups.has(id))groups.set(id,{id,items:[]})
    groups.get(id).items.push(m)
  }
  return [...groups.values()]
}
